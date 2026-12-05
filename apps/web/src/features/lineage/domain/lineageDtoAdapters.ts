import type { PersonNameKind, ApiRelationKind } from '@yunpu/shared';
import type { TreeItem } from '../../../components/common/Tree/types';
import {
  type FolderDto,
  type LineageDto,
  type LineageGraphPayload,
  type PersonDto,
  type PersonNameDto,
  type ProjectionDto,
  projectMediaUrl,
  type SubgraphPayload,
} from '../api';
import {
  type LineageGraphIndex,
  resolveAttachedSpouseAnchorId,
} from './lineageGraphIndex';
import type {
  PersonAliasRecord,
  PersonAliasType,
  PersonLifeEvent,
  PersonRecord,
} from '../types';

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

function extractGivenName(dto: PersonDto): string {
  const surname = dto.surname?.trim() ?? '';
  const display = dto.displayName.trim();
  if (surname && display.startsWith(surname) && display.length > surname.length) {
    return display.slice(surname.length);
  }
  if (dto.givenName?.trim()) {
    return dto.givenName.trim();
  }
  return display;
}

function personNameKindToChinese(
  kind: PersonNameKind,
  label?: string | null,
): PersonAliasType | string {
  if (label?.trim()) return label.trim();
  switch (kind) {
    case 'courtesy':
      return '字';
    case 'art':
      return '号';
    case 'milk':
      return '乳名';
    case 'genealogy':
      return '谱名';
    case 'posthumous':
      return '谥号';
    case 'formal':
      return '曾用名';
    case 'other':
    default:
      return '其他';
  }
}

function dtoNamesToAliasItems(
  names: PersonNameDto[] | undefined,
): PersonAliasRecord[] | undefined {
  if (!names) return undefined;
  const secondary = names.filter((n) => !n.isPrimary);
  if (secondary.length === 0) return [];
  return secondary.map((n) => ({
    id: n.id,
    type: personNameKindToChinese(n.kind, n.label),
    ...(n.surname ? { surname: n.surname } : {}),
    name: n.value,
    ...(n.romanizedSurname || n.romanizedName
      ? {
          romanizedName: {
            ...(n.romanizedSurname ? { surname: n.romanizedSurname } : {}),
            ...(n.romanizedName ? { name: n.romanizedName } : {}),
          },
        }
      : {}),
  }));
}

function dtoToGender(sex: PersonDto['sex']): PersonRecord['gender'] {
  return sex === 'female' ? 'female' : sex === 'male' ? 'male' : 'unknown';
}

/**
 * Convert DTO persons into display records. Structural relationships live only in
 * `LineageGraphIndex`; this adapter never derives father/mother/spouse fields.
 */
export function personDtosToRecords(
  projectId: string,
  persons: readonly PersonDto[],
  projections: readonly ProjectionDto[] = [],
  graphIndex?: LineageGraphIndex,
): PersonRecord[] {
  const projectionByPersonId = new Map(
    projections.map((proj) => [proj.personId, proj]),
  );
  const records = persons.map((dto, index): PersonRecord => {
    const proj = projectionByPersonId.get(dto.id);
    const aliasItems = dtoNamesToAliasItems(dto.names);
    const romanizedName =
      dto.romanizedSurname || dto.romanizedName || dto.romanizedSuffix
        ? {
            ...(dto.romanizedSurname ? { surname: dto.romanizedSurname } : {}),
            ...(dto.romanizedName ? { name: dto.romanizedName } : {}),
            ...(dto.romanizedSuffix ? { suffix: dto.romanizedSuffix } : {}),
          }
        : undefined;
    const events: PersonLifeEvent[] | undefined = dto.events?.map((ev) => ({
      id: ev.id,
      type: ev.type,
      ...(ev.subType ? { subType: ev.subType } : {}),
      ...(ev.relationId ? { relationId: ev.relationId } : {}),
      structuredDate: ev.structuredDate,
      structuredPlace: ev.structuredPlace,
      description: ev.description ?? undefined,
      ...(ev.metadata ? { metadata: ev.metadata } : {}),
      ...(ev.visibility ? { visibility: ev.visibility } : {}),
      sortOrder: ev.sortOrder,
    }));
    const avatarUrl = dto.avatarKey
      ? projectMediaUrl(projectId, dto.avatarKey)
      : undefined;

    return {
      id: dto.id,
      branchId: dto.lineageId,
      version: dto.version,
      avatarKey: dto.avatarKey,
      avatarUrl,
      avatarOriginalUrl: avatarUrl,
      avatarPhotos: avatarUrl ? [avatarUrl] : undefined,
      surname: dto.surname ?? undefined,
      name: extractGivenName(dto),
      ...(romanizedName ? { romanizedName } : {}),
      gender: dtoToGender(dto.sex),
      status: dto.isLiving ? 'living' : 'deceased',
      generation: (proj?.generation ?? 0) + 1,
      generationWord: dto.generationWord ?? undefined,
      siblingOrder: dto.siblingOrder ?? undefined,
      relationTitle: dto.relationTitle ?? undefined,
      birthYear: dto.birthYear ?? null,
      deathYear: dto.deathYear ?? null,
      birth: dto.birthInfo ?? undefined,
      death: dto.deathInfo ?? undefined,
      events,
      biography: dto.biography ?? undefined,
      biographyOrder: index + 1,
      notes: dto.notes ?? undefined,
      aliasItems,
      aliases: aliasItems?.map((a) => `${a.surname ?? ''}${a.name}`),
    };
  });

  if (!graphIndex) return records;
  const generationById = new Map(records.map((p) => [p.id, p.generation]));
  return records.map((record) => {
    const anchorId = resolveAttachedSpouseAnchorId(graphIndex, record.id);
    if (!anchorId) return record;
    const anchorGeneration = generationById.get(anchorId);
    return anchorGeneration && anchorGeneration !== record.generation
      ? { ...record, generation: anchorGeneration }
      : record;
  });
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

  const projections: ProjectionDto[] = subgraph.persons.map((p) => ({
    personId: p.id,
    primaryPath: p.id,
    generation: generationById.get(p.id) ?? 0,
  }));

  return {
    lineage,
    persons: subgraph.persons,
    relations: subgraph.relations,
    projections,
  };
}

/** Merges an on-demand GET /persons/:personId payload into the loaded graph DTOs. */
export function mergePersonDetailIntoGraph(
  graph: LineageGraphPayload,
  detail: PersonDto | null | undefined,
): LineageGraphPayload {
  if (!detail) return graph;
  let replaced = false;
  const persons = graph.persons.map((item) => {
    if (item.id !== detail.id) return item;
    replaced = true;
    return detail;
  });
  return replaced ? { ...graph, persons } : graph;
}
