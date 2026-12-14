import type { ApiRelationKind } from '@yunpu/shared';
import type { TreeItem } from '../../../components/common/Tree/types';
import type {
  DerivedPersonAvatarDto,
  FolderDto,
  LineageDto,
  LineageGraphPayload,
  PersonDto,
  ProjectionDto,
  SubgraphPayload,
} from '../api';

const PARENT_RELATION_KINDS: ReadonlySet<ApiRelationKind> = new Set([
  'biological_parent',
  'adoptive_parent',
  'ritual_heir',
  'step_parent',
  'foster_parent',
]);

function lineageToTreeItem(item: LineageDto): TreeItem {
  return {
    id: item.id,
    type: 'chart',
    data: {
      name: item.name,
      ...(item.surname ? { surname: item.surname } : {}),
      ...(item.hallName ? { hallName: item.hallName } : {}),
      ...(item.progenitor ? { progenitor: item.progenitor } : {}),
      startGeneration: item.startGeneration ?? 1,
      ...(item.region ? { region: item.region } : {}),
      folderId: item.folderId,
      seq: item.seq,
      version: item.version,
    },
    children: [],
  };
}

export function directoryToTreeItems(
  folders: FolderDto[],
  lineages: LineageDto[],
  collapsedFolderIds: Record<string, boolean> = {},
): TreeItem[] {
  const sortedFolders = [...folders].sort(
    (a, b) => a.seq - b.seq || a.createdAt.localeCompare(b.createdAt),
  );
  const sortedLineages = [...lineages].sort(
    (a, b) => a.seq - b.seq || a.createdAt.localeCompare(b.createdAt),
  );

  const folderIdSet = new Set(sortedFolders.map((f) => f.id));
  const childrenByFolder = new Map<string, TreeItem[]>();
  const rootLineages: { seq: number; createdAt: string; item: TreeItem }[] = [];

  for (const item of sortedLineages) {
    const node = lineageToTreeItem(item);
    if (item.folderId && folderIdSet.has(item.folderId)) {
      const list = childrenByFolder.get(item.folderId) ?? [];
      list.push(node);
      childrenByFolder.set(item.folderId, list);
    } else {
      rootLineages.push({ seq: item.seq, createdAt: item.createdAt, item: node });
    }
  }

  const topLevel: { seq: number; createdAt: string; kindOrder: number; item: TreeItem }[] = [];
  for (const folder of sortedFolders) {
    topLevel.push({
      seq: folder.seq,
      createdAt: folder.createdAt,
      kindOrder: 0,
      item: {
        id: folder.id,
        type: 'folder',
        collapsed: Boolean(collapsedFolderIds[folder.id]),
        data: {
          name: folder.name,
          seq: folder.seq,
        },
        children: childrenByFolder.get(folder.id) ?? [],
      },
    });
  }
  for (const entry of rootLineages) {
    topLevel.push({
      seq: entry.seq,
      createdAt: entry.createdAt,
      kindOrder: 1,
      item: entry.item,
    });
  }

  topLevel.sort(
    (a, b) =>
      a.seq - b.seq ||
      a.kindOrder - b.kindOrder ||
      a.createdAt.localeCompare(b.createdAt),
  );
  return topLevel.map((entry) => entry.item);
}

/** Patches a person's derived portrait fields locally without mutating `version` or calling PUT /aggregate. */
export function patchPersonAvatarInGraph(
  graph: LineageGraphPayload,
  personId: string,
  avatar: DerivedPersonAvatarDto,
): LineageGraphPayload {
  let changed = false;
  const persons = graph.persons.map((item) => {
    if (item.id !== personId) return item;
    if (
      item.avatarKey === avatar.avatarKey &&
      item.avatarAssetId === avatar.avatarAssetId
    ) {
      return item;
    }
    changed = true;
    return {
      ...item,
      avatarKey: avatar.avatarKey,
      avatarAssetId: avatar.avatarAssetId,
    };
  });
  return changed ? { ...graph, persons } : graph;
}

/**
 * Adapts a windowed /subgraph response into a LineageGraphPayload by computing
 * relative 0-indexed generations across the visible parent-child DAG.
 */
export function subgraphToLineageGraphPayload(
  lineage: LineageDto,
  subgraph: SubgraphPayload,
): LineageGraphPayload {
  const personIds = new Set(subgraph.persons.map((p) => p.id));
  const childrenByParent = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const p of subgraph.persons) {
    inDegree.set(p.id, 0);
  }

  for (const rel of subgraph.relations) {
    if (!PARENT_RELATION_KINDS.has(rel.kind)) continue;
    if (!personIds.has(rel.fromPersonId) || !personIds.has(rel.toPersonId)) {
      continue;
    }
    const children = childrenByParent.get(rel.fromPersonId) ?? [];
    children.push(rel.toPersonId);
    childrenByParent.set(rel.fromPersonId, children);
    inDegree.set(rel.toPersonId, (inDegree.get(rel.toPersonId) ?? 0) + 1);
  }

  const generationById = new Map<string, number>();
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      generationById.set(id, 0);
      queue.push(id);
    }
  }

  for (let head = 0; head < queue.length; head += 1) {
    const currentId = queue[head]!;
    const currentGen = generationById.get(currentId) ?? 0;
    for (const childId of childrenByParent.get(currentId) ?? []) {
      const prevGen = generationById.get(childId) ?? 0;
      if (currentGen + 1 > prevGen) {
        generationById.set(childId, currentGen + 1);
      }
      const nextDeg = (inDegree.get(childId) ?? 1) - 1;
      inDegree.set(childId, nextDeg);
      if (nextDeg === 0) {
        queue.push(childId);
      }
    }
  }

  // 对齐无本支父母的入嫁/入赘配偶相对世次，避免兜底 anchorOffset 被配偶偏移
  for (const rel of subgraph.relations) {
    if (rel.kind !== 'spouse' && rel.kind !== 'partner') continue;
    if (!personIds.has(rel.fromPersonId) || !personIds.has(rel.toPersonId)) {
      continue;
    }
    const gFrom = generationById.get(rel.fromPersonId) ?? 0;
    const gTo = generationById.get(rel.toPersonId) ?? 0;
    if (gFrom === 0 && gTo > 0) {
      generationById.set(rel.fromPersonId, gTo);
    } else if (gTo === 0 && gFrom > 0) {
      generationById.set(rel.toPersonId, gFrom);
    }
  }

  const baseStartGen = Math.max(1, lineage.startGeneration ?? 1);
  const serverGenerations = subgraph.generations;
  let anchorOffset: number | null = null;
  if (serverGenerations) {
    // 优先选择有亲子边（主干）的节点计算偏移，其次回退到首个有权威世次的节点
    const orderedCandidates = [
      ...subgraph.persons.filter((p) => (generationById.get(p.id) ?? 0) > 0),
      ...subgraph.persons.filter((p) => (generationById.get(p.id) ?? 0) === 0),
    ];
    for (const p of orderedCandidates) {
      const absGen = serverGenerations[p.id];
      if (typeof absGen === 'number' && Number.isInteger(absGen) && absGen > 0) {
        anchorOffset = absGen - baseStartGen - (generationById.get(p.id) ?? 0);
        break;
      }
    }
  }

  const projections: ProjectionDto[] = subgraph.persons.map((p) => {
    const absGen = serverGenerations?.[p.id];
    let generation: number;
    if (typeof absGen === 'number' && Number.isInteger(absGen) && absGen > 0) {
      generation = Math.max(0, absGen - baseStartGen);
    } else if (anchorOffset !== null) {
      generation = Math.max(0, (generationById.get(p.id) ?? 0) + anchorOffset);
    } else {
      generation = generationById.get(p.id) ?? 0;
    }
    return {
      personId: p.id,
      primaryPath: p.id,
      generation,
    };
  });

  return {
    lineage,
    persons: subgraph.persons,
    relations: subgraph.relations,
    projections,
    ...(subgraph.parentCounts ? { parentCounts: subgraph.parentCounts } : {}),
  };
}

/** Merges an on-demand GET /persons/:personId or PUT /aggregate payload into the loaded graph DTOs. */
export function mergePersonDetailIntoGraph(
  graph: LineageGraphPayload,
  detail: PersonDto | null | undefined,
): LineageGraphPayload {
  if (!detail) return graph;

  // Build lookup of spouse/partner relations touching `detail.id` so hydrated spouses
  // stay in sync when shared couple events (marriage/divorce/engagement/annulment) change.
  const sharedRelIdsBySpouse = new Map<string, Set<string>>();
  if (detail.events !== undefined) {
    for (const rel of graph.relations) {
      if (rel.kind !== 'spouse' && rel.kind !== 'partner') continue;
      let spouseId: string | null = null;
      if (rel.fromPersonId === detail.id) {
        spouseId = rel.toPersonId;
      } else if (rel.toPersonId === detail.id) {
        spouseId = rel.fromPersonId;
      }
      if (!spouseId) continue;
      const set = sharedRelIdsBySpouse.get(spouseId) ?? new Set<string>();
      set.add(rel.id);
      sharedRelIdsBySpouse.set(spouseId, set);
    }
  }

  let changed = false;
  const persons = graph.persons.map((item) => {
    if (item.id === detail.id) {
      changed = true;
      return detail;
    }
    if (item.events === undefined) return item;
    const sharedRelIds = sharedRelIdsBySpouse.get(item.id);
    if (!sharedRelIds || sharedRelIds.size === 0) return item;

    const latestSharedEvents = (detail.events ?? []).filter(
      (ev) => ev.relationId !== null && sharedRelIds.has(ev.relationId),
    );
    const preservedEvents = item.events.filter(
      (ev) => ev.relationId === null || !sharedRelIds.has(ev.relationId),
    );
    changed = true;
    return {
      ...item,
      events: [...preservedEvents, ...latestSharedEvents],
    };
  });
  return changed ? { ...graph, persons } : graph;
}

/**
 * Merges an incremental /subgraph slice into an existing windowed LineageGraphPayload,
 * preserving already-hydrated person details and recomputing projections.
 */
export function mergeSubgraphIntoPayload(
  currentGraph: LineageGraphPayload,
  incomingSubgraph: SubgraphPayload,
): LineageGraphPayload {
  const personById = new Map<string, PersonDto>();
  for (const p of currentGraph.persons) {
    personById.set(p.id, p);
  }
  for (const p of incomingSubgraph.persons) {
    const existing = personById.get(p.id);
    if (!existing) {
      personById.set(p.id, p);
    } else if (!existing.events?.length && p.events?.length) {
      personById.set(p.id, p);
    }
  }

  const relationById = new Map<string, LineageGraphPayload['relations'][number]>();
  for (const r of currentGraph.relations) {
    relationById.set(r.id, r);
  }
  for (const r of incomingSubgraph.relations) {
    if (!relationById.has(r.id)) {
      relationById.set(r.id, r);
    }
  }

  return subgraphToLineageGraphPayload(currentGraph.lineage, {
    rootPersonId: incomingSubgraph.rootPersonId,
    persons: [...personById.values()],
    relations: [...relationById.values()],
    hasMoreAncestors: incomingSubgraph.hasMoreAncestors,
    hasMoreDescendants: incomingSubgraph.hasMoreDescendants,
    generations: incomingSubgraph.generations,
  });
}
