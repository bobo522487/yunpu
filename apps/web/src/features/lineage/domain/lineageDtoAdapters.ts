import { resolveSubgraphProjections } from '@yunpu/genealogy-core';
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
 * Adapts a windowed /subgraph response into a LineageGraphPayload by delegating
 * generation projection to `@yunpu/genealogy-core` (ADR-0085).
 */
export function subgraphToLineageGraphPayload(
  lineage: LineageDto,
  subgraph: SubgraphPayload,
): LineageGraphPayload {
  const projections: ProjectionDto[] = resolveSubgraphProjections({
    persons: subgraph.persons,
    relations: subgraph.relations,
    startGeneration: lineage.startGeneration ?? 1,
    serverGenerations: subgraph.generations,
  }).map((item) => ({
    personId: item.personId,
    primaryPath: item.personId,
    generation: item.generation,
  }));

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

