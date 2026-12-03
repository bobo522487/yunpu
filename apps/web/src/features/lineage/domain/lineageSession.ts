import {
  LINEAGE_PARENT_RELATION_KINDS,
  type ApiRelationKind,
  type CreatePersonInput,
  type CreateRelationInput,
  type CreateRelativeInput,
  type CreateRelativeRelationInput,
  type PersonAggregateRelationUpdateInput,
  type PersonBirthInfoInput,
  type PersonDeathInfoInput,
  type PersonNameKind,
  type UpdatePersonAggregateInput,
  type UpdatePersonInput,
} from '@yunpu/shared';
import { ApiError, errorMessage } from '../../../lib/api';
import {
  createPersonRequest,
  createRelativeRequest,
  deletePersonRequest,
  fetchLineageGraph,
  fetchLineagePersonsPage,
  fetchPersonDetail,
  fetchSubgraph,
  updatePersonAggregateRequest,
  type CreateRelativePayload,
  type LineageDto,
  type LineageGraphPayload,
  type PersonAggregatePayload,
  type PersonDto,
  type PersonPagePayload,
  type SubgraphPayload,
  type SubgraphQueryOptions,
} from '../api';
import type { PersonRecord } from '../types';
import { composeDisplayName } from '../utils/nameUtils';
import { normalizeAliasItems } from '../utils/personAliases';
import { nonEmptyOrNull, nonEmptyOrUndefined } from '../utils/personNormalization';
import type {
  AddRelativeContext,
  AddRelativeSubmitPayload,
} from './addRelativeForm';
import {
  mergePersonDetailIntoGraph,
  personDtosToRecords,
  subgraphToLineageGraphPayload,
} from './lineageDtoAdapters';
import {
  buildLineageGraphIndex,
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
  type ParentEdge,
} from './lineageGraphIndex';

export const LINEAGE_WINDOW_THRESHOLD = 200;
export const DEFAULT_SUBGRAPH_UP_DEPTH = 2;
export const DEFAULT_SUBGRAPH_DOWN_DEPTH = 4;
export const DEFAULT_SUBGRAPH_LIMIT = 300;
export const MAX_SUBGRAPH_UP_DEPTH = 10;
export const MAX_SUBGRAPH_DOWN_DEPTH = 20;
export const MAX_SUBGRAPH_LIMIT = 1000;

export interface LineageTransportPort {
  fetchPersonsPage: (
    projectId: string,
    options?: { lineageId?: string; cursor?: string; limit?: number },
  ) => Promise<PersonPagePayload>;
  fetchGraph: (
    projectId: string,
    lineageId: string,
  ) => Promise<LineageGraphPayload>;
  fetchSubgraph: (
    projectId: string,
    options: SubgraphQueryOptions,
  ) => Promise<SubgraphPayload>;
  fetchPersonDetail: (
    projectId: string,
    personId: string,
  ) => Promise<{ person: PersonDto }>;
  createPerson: (
    projectId: string,
    payload: CreatePersonInput,
  ) => Promise<{ person: PersonDto }>;
  updatePersonAggregate: (
    projectId: string,
    personId: string,
    payload: UpdatePersonAggregateInput,
  ) => Promise<PersonAggregatePayload>;
  createRelative: (
    projectId: string,
    payload: CreateRelativeInput,
  ) => Promise<CreateRelativePayload>;
  deletePerson: (projectId: string, personId: string) => Promise<unknown>;
}

export const httpLineageTransport: LineageTransportPort = {
  fetchPersonsPage: fetchLineagePersonsPage,
  fetchGraph: fetchLineageGraph,
  fetchSubgraph,
  fetchPersonDetail,
  createPerson: createPersonRequest,
  updatePersonAggregate: updatePersonAggregateRequest,
  createRelative: createRelativeRequest,
  deletePerson: deletePersonRequest,
};

export type SubgraphMeta = Omit<SubgraphPayload, 'persons' | 'relations'>;

export interface WindowedCanvasLoadResult {
  mode: 'graph' | 'subgraph';
  graph: LineageGraphPayload;
  subgraphMeta: SubgraphMeta | null;
}

export interface LineageWindowState {
  anchorPersonId: string | null;
  upDepth: number;
  downDepth: number;
  limit: number;
}

export interface LineageSessionSnapshot {
  mode: 'graph' | 'subgraph';
  graph: LineageGraphPayload | null;
  graphIndex: LineageGraphIndex;
  persons: PersonRecord[];
  subgraphMeta: SubgraphMeta | null;
  window: LineageWindowState;
  isPending: boolean;
  isDetailFetching: boolean;
  mutationError: string | null;
  isVersionConflict: boolean;
}

export interface CreateLineageSessionOptions {
  projectId: string;
  lineage: LineageDto;
  clanSurname: string;
  transport?: LineageTransportPort;
  threshold?: number;
  selectedPersonId?: string | null;
  onMutated?: () => Promise<void> | void;
}

export type LineageSession = ReturnType<typeof createLineageSession>;

export const EMPTY_LINEAGE_GRAPH_INDEX = buildLineageGraphIndex({
  persons: [],
  relations: [],
});

export const EMPTY_LINEAGE_SESSION_SNAPSHOT: LineageSessionSnapshot = {
  mode: 'graph',
  graph: null,
  graphIndex: EMPTY_LINEAGE_GRAPH_INDEX,
  persons: [],
  subgraphMeta: null,
  window: {
    anchorPersonId: null,
    upDepth: DEFAULT_SUBGRAPH_UP_DEPTH,
    downDepth: DEFAULT_SUBGRAPH_DOWN_DEPTH,
    limit: DEFAULT_SUBGRAPH_LIMIT,
  },
  isPending: false,
  isDetailFetching: false,
  mutationError: null,
  isVersionConflict: false,
};

const isUuid = (v: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const nonEmptyOps = <C, U>(create: C[], update: U[], deleteIds: string[]) =>
  create.length || update.length || deleteIds.length
    ? {
        ...(create.length ? { create } : {}),
        ...(update.length ? { update } : {}),
        ...(deleteIds.length ? { deleteIds } : {}),
      }
    : undefined;

function diffCollection<E extends { id: string }, N extends { id: string }, C, U>(
  existing: E[],
  nextItems: N[],
  buildUpdate: (oldItem: E, nextItem: N, index: number) => U | null,
  buildCreate: (nextItem: N, index: number) => C,
) {
  const nextById = new Map(
    nextItems.map((item, index) => [item.id, { item, index }]),
  );
  const existingIds = new Set(existing.map((item) => item.id));
  const deleteIds: string[] = [];
  const update: U[] = [];
  for (const oldItem of existing) {
    const matched = nextById.get(oldItem.id);
    if (!matched) {
      deleteIds.push(oldItem.id);
      continue;
    }
    const patch = buildUpdate(oldItem, matched.item, matched.index);
    if (patch) update.push(patch);
  }
  const create = nextItems
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !(isUuid(item.id) && existingIds.has(item.id)))
    .map(({ item, index }) => buildCreate(item, index));
  return nonEmptyOps(create, update, deleteIds);
}

function aliasTypeToPersonNameKind(type?: string): PersonNameKind {
  switch (type?.trim()) {
    case '字':
      return 'courtesy';
    case '号':
      return 'art';
    case '乳名':
      return 'milk';
    case '谱名':
      return 'genealogy';
    case '谥':
    case '谥号':
      return 'posthumous';
    case '曾用名':
      return 'formal';
    default:
      return 'other';
  }
}

function chineseRelationToApiKind(label?: string): ApiRelationKind {
  const clean = label?.trim() ?? '';
  if (!clean) return 'biological_parent';
  if (clean === '养子' || clean === '养女' || clean === '义子') {
    return 'adoptive_parent';
  }
  if (
    clean === '过继' ||
    clean === '承嗣' ||
    clean === '出嗣' ||
    clean === '出继' ||
    clean === '承继' ||
    clean === '出祧' ||
    clean === '兼祧' ||
    clean === '出绍' ||
    clean === '奉祀'
  ) {
    return 'ritual_heir';
  }
  if (clean === '继子' || clean === '继女') return 'step_parent';
  if (clean === '抚子') return 'foster_parent';
  if (clean === '妻子' || clean === '丈夫' || clean === '配偶') return 'spouse';
  return 'biological_parent';
}

function cleanBirthInfo(
  birth?: PersonRecord['birth'],
): PersonBirthInfoInput | null {
  if (!birth) return null;
  const payload: PersonBirthInfoInput = {
    ...(birth.structuredDate !== undefined
      ? { structuredDate: birth.structuredDate }
      : {}),
    ...(birth.structuredPlace !== undefined
      ? { structuredPlace: birth.structuredPlace }
      : {}),
    ...(birth.summary?.trim() ? { summary: birth.summary.trim() } : {}),
  };
  return Object.keys(payload).length > 0 ? payload : null;
}

function cleanDeathInfo(
  death?: PersonRecord['death'],
): PersonDeathInfoInput | null {
  if (!death) return null;
  const payload: PersonDeathInfoInput = {
    ...(death.structuredDate !== undefined
      ? { structuredDate: death.structuredDate }
      : {}),
    ...(death.structuredPlace !== undefined
      ? { structuredPlace: death.structuredPlace }
      : {}),
    ...(death.structuredBurialDate !== undefined
      ? { structuredBurialDate: death.structuredBurialDate }
      : {}),
    ...(death.structuredBurialPlace !== undefined
      ? { structuredBurialPlace: death.structuredBurialPlace }
      : {}),
    ...(death.cause?.trim() ? { cause: death.cause.trim() } : {}),
    ...(death.summary?.trim() ? { summary: death.summary.trim() } : {}),
    ...(typeof death.manualAge === 'number'
      ? { manualAge: death.manualAge }
      : {}),
  };
  return Object.keys(payload).length > 0 ? payload : null;
}

function buildUpdatePersonInput(
  current: PersonRecord,
  updates: Partial<PersonRecord>,
  isAttachedSpouse = false,
): UpdatePersonInput | null {
  const payload: Record<string, unknown> = { version: current.version ?? 1 };
  let hasField = false;

  if (updates.surname !== undefined || updates.name !== undefined) {
    const nextSurname =
      updates.surname !== undefined ? updates.surname : current.surname;
    const nextName = updates.name !== undefined ? updates.name : current.name;
    payload.displayName = composeDisplayName(nextSurname, nextName);
    if (updates.surname !== undefined) {
      payload.surname = nonEmptyOrNull(updates.surname);
    }
    if (updates.name !== undefined) {
      payload.givenName = nonEmptyOrNull(updates.name);
    }
    hasField = true;
  }
  if (updates.romanizedName !== undefined) {
    payload.romanizedSurname = nonEmptyOrNull(updates.romanizedName?.surname);
    payload.romanizedName = nonEmptyOrNull(updates.romanizedName?.name);
    payload.romanizedSuffix = nonEmptyOrNull(updates.romanizedName?.suffix);
    hasField = true;
  }
  if (updates.gender !== undefined) {
    payload.sex = updates.gender;
    hasField = true;
  }
  if (updates.status !== undefined) {
    const nextLiving = updates.status === 'living';
    payload.isLiving = nextLiving;
    if (nextLiving) {
      payload.deathInfo = null;
      payload.deathYear = null;
    }
    hasField = true;
  }
  if (updates.birth !== undefined) {
    payload.birthInfo = cleanBirthInfo(updates.birth);
    hasField = true;
  }
  if (updates.death !== undefined && updates.status !== 'living') {
    payload.deathInfo = cleanDeathInfo(updates.death);
    hasField = true;
  }
  if (updates.generationWord !== undefined) {
    payload.generationWord = nonEmptyOrNull(updates.generationWord);
    hasField = true;
  }
  if (updates.relationTitle !== undefined) {
    payload.relationTitle = nonEmptyOrNull(updates.relationTitle);
    hasField = true;
  }
  if (updates.siblingOrder !== undefined && !isAttachedSpouse) {
    payload.siblingOrder =
      updates.siblingOrder === null || updates.siblingOrder === undefined
        ? null
        : Math.max(0, updates.siblingOrder);
    hasField = true;
  }
  if (updates.biography !== undefined) {
    payload.biography = updates.biography?.trim() ? updates.biography : null;
    hasField = true;
  }
  if (updates.notes !== undefined) {
    payload.notes = updates.notes?.trim() ? updates.notes : null;
    hasField = true;
  }
  if (updates.avatarKey !== undefined) {
    payload.avatarKey = nonEmptyOrNull(updates.avatarKey);
    hasField = true;
  }
  return hasField ? (payload as UpdatePersonInput) : null;
}

const diffNames = (
  dto: PersonDto,
  nextRecord: PersonRecord,
): UpdatePersonAggregateInput['names'] =>
  diffCollection(
    (dto.names ?? []).filter((n) => !n.isPrimary),
    normalizeAliasItems(nextRecord.aliasItems),
    (old, next) => {
      const [kind, label, surname, romanizedSurname, romanizedName] = [
        aliasTypeToPersonNameKind(next.type),
        nonEmptyOrNull(next.type),
        nonEmptyOrNull(next.surname),
        nonEmptyOrNull(next.romanizedName?.surname),
        nonEmptyOrNull(next.romanizedName?.name),
      ];
      return old.kind !== kind ||
        old.value !== next.name ||
        old.label !== label ||
        old.surname !== surname ||
        old.romanizedSurname !== romanizedSurname ||
        old.romanizedName !== romanizedName
        ? {
            id: old.id,
            kind,
            value: next.name,
            label,
            surname,
            romanizedSurname,
            romanizedName,
          }
        : null;
    },
    (item) => ({
      kind: aliasTypeToPersonNameKind(item.type),
      value: item.name,
      ...(nonEmptyOrUndefined(item.type) ? { label: item.type!.trim() } : {}),
      ...(nonEmptyOrUndefined(item.surname)
        ? { surname: item.surname!.trim() }
        : {}),
      ...(nonEmptyOrUndefined(item.romanizedName?.surname)
        ? { romanizedSurname: item.romanizedName!.surname!.trim() }
        : {}),
      ...(nonEmptyOrUndefined(item.romanizedName?.name)
        ? { romanizedName: item.romanizedName!.name!.trim() }
        : {}),
    }),
  );

const diffEvents = (
  dto: PersonDto,
  nextEventsInput: PersonRecord['events'],
): UpdatePersonAggregateInput['events'] =>
  diffCollection(
    dto.events ?? [],
    nextEventsInput ?? [],
    (old, next, idx) => {
      const description = nonEmptyOrNull(next.description);
      const subType = nonEmptyOrNull(next.subType);
      const relationId = nonEmptyOrNull(next.relationId);
      return old.type !== next.type ||
        (old.subType ?? null) !== subType ||
        old.description !== description ||
        (old.relationId ?? null) !== relationId ||
        old.sortOrder !== idx ||
        JSON.stringify(old.structuredDate) !==
          JSON.stringify(next.structuredDate ?? null) ||
        JSON.stringify(old.structuredPlace) !==
          JSON.stringify(next.structuredPlace ?? null)
        ? {
            id: old.id,
            type: next.type,
            ...((old.subType ?? null) !== subType ? { subType } : {}),
            structuredDate: next.structuredDate ?? null,
            structuredPlace: next.structuredPlace ?? null,
            description,
            sortOrder: idx,
            ...(relationId ? { relationId } : {}),
          }
        : null;
    },
    (item, idx) => ({
      type: item.type,
      ...(nonEmptyOrUndefined(item.subType)
        ? { subType: item.subType!.trim() }
        : {}),
      structuredDate: item.structuredDate ?? null,
      structuredPlace: item.structuredPlace ?? null,
      ...(nonEmptyOrUndefined(item.description)
        ? { description: item.description!.trim() }
        : {}),
      ...(nonEmptyOrUndefined(item.relationId)
        ? { relationId: item.relationId!.trim() }
        : {}),
      sortOrder: idx,
    }),
  );

function diffRelations(
  graphIndex: LineageGraphIndex,
  current: PersonRecord,
  updates: Partial<PersonRecord>,
): UpdatePersonAggregateInput['relations'] {
  const create: CreateRelationInput[] = [];
  const update: PersonAggregateRelationUpdateInput[] = [];
  const deleteIds: string[] = [];
  const attachedAnchorId = resolveAttachedSpouseAnchorId(
    graphIndex,
    current.id,
  );
  if (attachedAnchorId && updates.siblingOrder !== undefined) {
    const spouseEdge = getSpouses(graphIndex, current.id).find(
      (e) => e.spouseId === attachedAnchorId,
    );
    if (spouseEdge) {
      update.push({
        id: spouseEdge.relation.id,
        sortOrder: Math.max(0, Number(updates.siblingOrder) - 1),
      });
    }
  }
  return nonEmptyOps(create, update, Array.from(new Set(deleteIds)));
}

function collectParentEdgeDiff(
  childId: string,
  previousParentId: string | null,
  nextParentId: string | null,
  roleLabel: string | undefined,
  parentEdges: readonly ParentEdge[],
  create: CreateRelationInput[],
  update: PersonAggregateRelationUpdateInput[],
  deleteIds: string[],
) {
  const findEdge = (parentId: string | null) =>
    parentId
      ? parentEdges.find((edge) => edge.parentId === parentId)
      : undefined;
  const previousEdge = findEdge(previousParentId);
  if (!nextParentId) {
    if (previousEdge) deleteIds.push(previousEdge.relation.id);
    return;
  }
  if (previousEdge && previousEdge.parentId !== nextParentId) {
    deleteIds.push(previousEdge.relation.id);
  }
  const kind = chineseRelationToApiKind(roleLabel);
  const toRoleLabel = nonEmptyOrNull(roleLabel);
  const targetEdge = findEdge(nextParentId);
  if (targetEdge) {
    if (
      targetEdge.relation.kind !== kind ||
      targetEdge.relation.toRoleLabel !== toRoleLabel
    ) {
      update.push({ id: targetEdge.relation.id, kind, toRoleLabel });
    }
    return;
  }
  create.push({
    fromPersonId: nextParentId,
    toPersonId: childId,
    kind,
    ...(toRoleLabel ? { toRoleLabel } : {}),
  });
}

const spouseEdge = (
  direction: 'new_to_other' | 'other_to_new',
  toRoleLabel: string,
  sortOrder = 0,
  otherPersonId?: string,
  fromRoleLabel = '夫',
): CreateRelativeRelationInput => ({
  ...(otherPersonId ? { otherPersonId } : {}),
  direction,
  kind: 'spouse',
  fromRoleLabel,
  toRoleLabel,
  sortOrder,
});

export function selectWindowAnchorPersonId(
  probePersons: PersonDto[],
  explicitAnchorId?: string | null,
  selectedPersonId?: string | null,
): string | null {
  if (explicitAnchorId) return explicitAnchorId;
  if (
    selectedPersonId &&
    probePersons.some((person) => person.id === selectedPersonId)
  ) {
    return selectedPersonId;
  }
  const progenitor = probePersons.find((person) =>
    person.relationTitle?.includes('始'),
  );
  return progenitor?.id ?? probePersons[0]?.id ?? null;
}

export async function loadWindowedLineageGraph(
  transport: LineageTransportPort,
  params: {
    projectId: string;
    lineage: LineageDto;
    threshold?: number;
    anchorPersonId?: string | null;
    selectedPersonId?: string | null;
    upDepth?: number;
    downDepth?: number;
    limit?: number;
  },
): Promise<WindowedCanvasLoadResult> {
  const threshold = Math.min(
    200,
    Math.max(1, params.threshold ?? LINEAGE_WINDOW_THRESHOLD),
  );
  const probe = await transport.fetchPersonsPage(params.projectId, {
    lineageId: params.lineage.id,
    limit: threshold,
  });

  if (!probe.nextCursor) {
    const graph = await transport.fetchGraph(params.projectId, params.lineage.id);
    if (graph.persons.length <= threshold || graph.persons.length === 0) {
      return { mode: 'graph', graph, subgraphMeta: null };
    }
  }

  const rootPersonId = selectWindowAnchorPersonId(
    probe.persons,
    params.anchorPersonId,
    params.selectedPersonId,
  );
  if (!rootPersonId) {
    const graph = await transport.fetchGraph(params.projectId, params.lineage.id);
    return { mode: 'graph', graph, subgraphMeta: null };
  }

  const subgraph = await transport.fetchSubgraph(params.projectId, {
    rootPersonId,
    upDepth: params.upDepth ?? DEFAULT_SUBGRAPH_UP_DEPTH,
    downDepth: params.downDepth ?? DEFAULT_SUBGRAPH_DOWN_DEPTH,
    limit: params.limit ?? DEFAULT_SUBGRAPH_LIMIT,
  });

  return {
    mode: 'subgraph',
    graph: subgraphToLineageGraphPayload(params.lineage, subgraph),
    subgraphMeta: {
      rootPersonId: subgraph.rootPersonId,
      hasMoreAncestors: subgraph.hasMoreAncestors,
      hasMoreDescendants: subgraph.hasMoreDescendants,
    },
  };
}

export function createLineageSession(options: CreateLineageSessionOptions) {
  const transport = options.transport ?? httpLineageTransport;
  const threshold = options.threshold ?? LINEAGE_WINDOW_THRESHOLD;
  let clanSurname = options.clanSurname;
  let selectedPersonId = options.selectedPersonId ?? null;
  let loadSeq = 0;
  let detailSeq = 0;
  const listeners = new Set<() => void>();

  let snapshot: LineageSessionSnapshot = {
    ...EMPTY_LINEAGE_SESSION_SNAPSHOT,
    window: { ...EMPTY_LINEAGE_SESSION_SNAPSHOT.window },
  };

  function emit(next: LineageSessionSnapshot): LineageSessionSnapshot {
    snapshot = next;
    for (const listener of listeners) {
      listener();
    }
    return snapshot;
  }

  function setGraphState(
    mode: 'graph' | 'subgraph',
    graph: LineageGraphPayload,
    subgraphMeta: SubgraphMeta | null,
    isPending = false,
  ): LineageSessionSnapshot {
    const graphIndex = buildLineageGraphIndex(graph);
    const persons = personDtosToRecords(
      options.projectId,
      graph.persons,
      graph.projections,
      graphIndex,
    );
    return emit({
      ...snapshot,
      mode,
      graph,
      graphIndex,
      persons,
      subgraphMeta,
      isPending,
    });
  }

  function clearError() {
    if (!snapshot.mutationError && !snapshot.isVersionConflict) return;
    emit({
      ...snapshot,
      mutationError: null,
      isVersionConflict: false,
    });
  }

  function recordError(err: unknown) {
    emit({
      ...snapshot,
      mutationError: errorMessage(err),
      isVersionConflict:
        err instanceof ApiError && err.code === 'VERSION_CONFLICT',
    });
  }

  async function runMutation<T>(
    action: () => Promise<T>,
    fallback: T,
  ): Promise<T> {
    clearError();
    try {
      const result = await action();
      await options.onMutated?.();
      return result;
    } catch (err) {
      recordError(err);
      return fallback;
    }
  }

  async function ensureHydrated(
    personIds: string[],
  ): Promise<LineageSessionSnapshot> {
    if (!snapshot.graph) return snapshot;
    const missing = personIds.filter((id) => {
      const dto = snapshot.graph?.persons.find((item) => item.id === id);
      return dto && (dto.events === undefined || dto.names === undefined);
    });
    if (missing.length === 0) return snapshot;
    const details = await Promise.all(
      missing.map((id) => transport.fetchPersonDetail(options.projectId, id)),
    );
    const merged = details.reduce(
      (acc, { person }) => mergePersonDetailIntoGraph(acc, person),
      snapshot.graph,
    );
    return setGraphState(
      snapshot.mode,
      merged,
      snapshot.subgraphMeta,
      snapshot.isPending,
    );
  }

  async function hydrateSelectedPerson(personId: string | null): Promise<void> {
    selectedPersonId = personId;
    if (!personId || !snapshot.graph) return;
    const dto = snapshot.graph.persons.find((p) => p.id === personId);
    if (!dto) return;
    const seq = ++detailSeq;
    emit({ ...snapshot, isDetailFetching: true });
    try {
      const { person } = await transport.fetchPersonDetail(
        options.projectId,
        personId,
      );
      if (seq !== detailSeq || !snapshot.graph) return;
      const merged = mergePersonDetailIntoGraph(snapshot.graph, person);
      const graphIndex = buildLineageGraphIndex(merged);
      const persons = personDtosToRecords(
        options.projectId,
        merged.persons,
        merged.projections,
        graphIndex,
      );
      emit({
        ...snapshot,
        graph: merged,
        graphIndex,
        persons,
        isDetailFetching: false,
      });
    } catch {
      if (seq === detailSeq) {
        emit({ ...snapshot, isDetailFetching: false });
      }
    }
  }

  async function mergeSelectedDetailIfPresent(
    graph: LineageGraphPayload,
  ): Promise<LineageGraphPayload> {
    const targetId = selectedPersonId;
    if (!targetId) return graph;
    if (!graph.persons.some((p) => p.id === targetId)) return graph;
    try {
      const { person } = await transport.fetchPersonDetail(
        options.projectId,
        targetId,
      );
      return mergePersonDetailIntoGraph(graph, person);
    } catch {
      return graph;
    }
  }

  async function loadCanvas(): Promise<LineageSessionSnapshot> {
    const seq = ++loadSeq;
    emit({ ...snapshot, isPending: true });
    try {
      const loaded = await loadWindowedLineageGraph(transport, {
        projectId: options.projectId,
        lineage: options.lineage,
        threshold,
        anchorPersonId: snapshot.window.anchorPersonId,
        selectedPersonId,
        upDepth: snapshot.window.upDepth,
        downDepth: snapshot.window.downDepth,
        limit: snapshot.window.limit,
      });
      if (seq !== loadSeq) return snapshot;
      // 同步回填当前选中人物的完整详情（events/names），避免图重载后个人事件与别名被摘要 DTO 覆盖且不刷新
      const hydratedGraph = await mergeSelectedDetailIfPresent(loaded.graph);
      if (seq !== loadSeq) return snapshot;
      return setGraphState(loaded.mode, hydratedGraph, loaded.subgraphMeta, false);
    } catch (err) {
      if (seq === loadSeq) {
        emit({
          ...snapshot,
          isPending: false,
          mutationError: errorMessage(err),
          isVersionConflict:
            err instanceof ApiError && err.code === 'VERSION_CONFLICT',
        });
      }
      return snapshot;
    }
  }

  async function refresh(): Promise<LineageSessionSnapshot> {
    clearError();
    return loadCanvas();
  }

  async function reloadSubgraphWithWindow(): Promise<LineageSessionSnapshot> {
    const rootPersonId =
      snapshot.window.anchorPersonId ?? snapshot.subgraphMeta?.rootPersonId;
    if (!rootPersonId) {
      return loadCanvas();
    }
    const seq = ++loadSeq;
    emit({ ...snapshot, isPending: true });
    const subgraph = await transport.fetchSubgraph(options.projectId, {
      rootPersonId,
      upDepth: snapshot.window.upDepth,
      downDepth: snapshot.window.downDepth,
      limit: snapshot.window.limit,
    });
    if (seq !== loadSeq) return snapshot;
    const hydratedSubgraph = await mergeSelectedDetailIfPresent(
      subgraphToLineageGraphPayload(options.lineage, subgraph),
    );
    if (seq !== loadSeq) return snapshot;
    return setGraphState(
      'subgraph',
      hydratedSubgraph,
      {
        rootPersonId: subgraph.rootPersonId,
        hasMoreAncestors: subgraph.hasMoreAncestors,
        hasMoreDescendants: subgraph.hasMoreDescendants,
      },
      false,
    );
  }

  function updatePerson(
    personId: string,
    updates: Partial<PersonRecord>,
  ): Promise<boolean> {
    if (!snapshot.graph) return Promise.resolve(false);
    return runMutation(async () => {
      const needsDetail =
        updates.events !== undefined ||
        updates.aliasItems !== undefined ||
        updates.aliases !== undefined;
      const working = needsDetail
        ? await ensureHydrated([personId])
        : snapshot;
      const graph = working.graph;
      if (!graph) return false;
      const current = working.persons.find((p) => p.id === personId);
      const dto = graph.persons.find((p) => p.id === personId);
      if (!current || !dto) return false;

      const nextRecord: PersonRecord = { ...current, ...updates };
      const isAttachedSpouse = Boolean(
        resolveAttachedSpouseAnchorId(working.graphIndex, personId),
      );
      const scalarWithVersion = buildUpdatePersonInput(
        current,
        updates,
        isAttachedSpouse,
      );
      const person = scalarWithVersion
        ? (({ version: _, ...fields }) => fields)(scalarWithVersion)
        : undefined;
      const names =
        updates.aliasItems !== undefined || updates.aliases !== undefined
          ? diffNames(dto, nextRecord)
          : undefined;
      const events =
        updates.events !== undefined
          ? diffEvents(dto, updates.events)
          : undefined;
      const relations = diffRelations(working.graphIndex, current, updates);

      if (!person && !names && !events && !relations) return true;

      await transport.updatePersonAggregate(options.projectId, personId, {
        version: dto.version,
        ...(person ? { person } : {}),
        ...(names ? { names } : {}),
        ...(events ? { events } : {}),
        ...(relations ? { relations } : {}),
      });
      return true;
    }, false);
  }

  function reparentPerson(
    childId: string,
    nextParentId: string | null,
    roleLabel?: string,
    explicitPreviousParentId?: string | null,
  ): Promise<boolean> {
    if (!snapshot.graph) return Promise.resolve(false);
    return runMutation(async () => {
      const dto = snapshot.graph?.persons.find((p) => p.id === childId);
      if (!dto) return false;
      const parentEdges = getParents(snapshot.graphIndex, childId);
      const primaryEdge = parentEdges.find(
        (edge) =>
          edge.isPrimary &&
          (LINEAGE_PARENT_RELATION_KINDS as readonly string[]).includes(
            edge.kind,
          ),
      );
      const previousParentId =
        explicitPreviousParentId !== undefined
          ? explicitPreviousParentId
          : (primaryEdge?.parentId ?? parentEdges[0]?.parentId ?? null);

      const create: CreateRelationInput[] = [];
      const update: PersonAggregateRelationUpdateInput[] = [];
      const deleteIds: string[] = [];
      collectParentEdgeDiff(
        childId,
        previousParentId,
        nextParentId,
        roleLabel,
        parentEdges,
        create,
        update,
        deleteIds,
      );
      const relations = nonEmptyOps(
        create,
        update,
        Array.from(new Set(deleteIds)),
      );
      if (!relations) return true;

      await transport.updatePersonAggregate(options.projectId, childId, {
        version: dto.version,
        relations,
      });
      return true;
    }, false);
  }

  function addRelative(
    context: AddRelativeContext,
    payload: AddRelativeSubmitPayload,
  ): Promise<{ selectId: string } | null> {
    if (!snapshot.graph) return Promise.resolve(null);
    return runMutation(async () => {
      const birthInfo = cleanBirthInfo(
        payload.birthDate || payload.birthPlace
          ? {
              structuredDate: payload.birthDate ?? undefined,
              structuredPlace: payload.birthPlace ?? undefined,
            }
          : undefined,
      );
      const deathInfo =
        payload.status === 'deceased'
          ? cleanDeathInfo(
              payload.deathDate ||
                payload.deathPlace ||
                payload.deathCause ||
                payload.burialPlace
                ? {
                    structuredDate: payload.deathDate ?? undefined,
                    structuredPlace: payload.deathPlace ?? undefined,
                    cause: payload.deathCause,
                    structuredBurialPlace: payload.burialPlace ?? undefined,
                  }
                : undefined,
            )
          : null;
      const surname = nonEmptyOrUndefined(payload.surname);
      const givenName = nonEmptyOrUndefined(payload.name) ?? '未命名';
      const displayName = composeDisplayName(surname, givenName);
      const person: CreatePersonInput = {
        lineageId: options.lineage.id,
        displayName,
        ...(surname ? { surname } : {}),
        givenName,
        sex: payload.gender,
        isLiving: payload.status === 'living',
        siblingOrder: snapshot.persons.length,
        ...(nonEmptyOrUndefined(payload.romanizedName?.surname)
          ? { romanizedSurname: payload.romanizedName!.surname!.trim() }
          : {}),
        ...(nonEmptyOrUndefined(payload.romanizedName?.name)
          ? { romanizedName: payload.romanizedName!.name!.trim() }
          : {}),
        ...(nonEmptyOrUndefined(payload.romanizedName?.suffix)
          ? { romanizedSuffix: payload.romanizedName!.suffix!.trim() }
          : {}),
        ...(birthInfo ? { birthInfo } : {}),
        ...(deathInfo ? { deathInfo } : {}),
      };

      const { graphIndex, persons: currentPersons } = snapshot;
      const anchor = context.targetPerson;
      const anchorAttachedTo = resolveAttachedSpouseAnchorId(
        graphIndex,
        anchor.id,
      );
      const anchorParents = getParents(graphIndex, anchor.id);
      const relations: CreateRelativeRelationInput[] = [];
      let companion: CreateRelativeInput['companion'];
      let events: CreateRelativeInput['events'];
      const defaultRel = payload.gender === 'female' ? '生女' : '生子';

      if (context.relation === 'child') {
        const isAnchorMother = Boolean(
          anchor.gender === 'female' && !anchorAttachedTo,
        );
        const fatherRel =
          payload.fatherRelationType || payload.relationType || defaultRel;
        const motherRel =
          payload.motherRelationType || payload.relationType || defaultRel;
        relations.push({
          direction: 'other_to_new',
          kind: chineseRelationToApiKind(
            isAnchorMother ? motherRel : fatherRel,
          ),
          toRoleLabel: isAnchorMother ? motherRel : fatherRel,
        });
        const motherId = payload.motherId ?? context.motherInfo?.motherId;
        if (!isAnchorMother && payload.shouldAutoCreateMother && !motherId) {
          const motherName = nonEmptyOrUndefined(payload.motherName) ?? '不详';
          companion = {
            person: {
              lineageId: options.lineage.id,
              displayName: motherName,
              givenName: motherName,
              sex: 'female',
              isLiving: anchor.status === 'living',
            },
            spouseRelation: { fromRoleLabel: '夫', toRoleLabel: '妻子' },
            childRelation: {
              kind: chineseRelationToApiKind(motherRel),
              toRoleLabel: motherRel,
            },
          };
        } else if (!isAnchorMother && motherId) {
          relations.push({
            otherPersonId: motherId,
            direction: 'other_to_new',
            kind: chineseRelationToApiKind(motherRel),
            toRoleLabel: motherRel,
          });
        }
      } else if (context.relation === 'sibling') {
        for (const parentEdge of anchorParents) {
          relations.push({
            otherPersonId: parentEdge.parentId,
            direction: 'other_to_new',
            kind: chineseRelationToApiKind(parentEdge.roleLabel ?? defaultRel),
            toRoleLabel: parentEdge.roleLabel ?? defaultRel,
          });
        }
      } else if (context.relation === 'spouse') {
        relations.push(
          spouseEdge(
            'other_to_new',
            payload.gender === 'male'
              ? '丈夫'
              : payload.gender === 'female'
                ? '妻子'
                : '配偶',
            getSpouses(graphIndex, anchor.id).length,
            undefined,
            anchor.gender === 'female' ? '妻' : '夫',
          ),
        );
        // ADR-0035 §3: couple marriage event is a single authoritative record bound to relationId.
        if (payload.marriageDate || payload.marriagePlace) {
          const anchorName = composeDisplayName(
            anchor.surname || clanSurname,
            anchor.name,
          );
          events = [
            {
              type: 'marriage',
              structuredDate: payload.marriageDate ?? null,
              structuredPlace: payload.marriagePlace ?? null,
              description: `与${anchorName}结缡`,
            },
          ];
        }
      } else {
        relations.push({
          direction: 'new_to_other',
          kind: 'biological_parent',
          toRoleLabel: anchor.gender === 'female' ? '生女' : '生子',
        });
        const personById = new Map(currentPersons.map((p) => [p.id, p]));
        const existingFatherId = anchorParents.find(
          (pe) => personById.get(pe.parentId)?.gender !== 'female',
        )?.parentId;
        const existingMotherId = anchorParents.find(
          (pe) => personById.get(pe.parentId)?.gender === 'female',
        )?.parentId;
        if (payload.gender === 'female' && existingFatherId) {
          relations.push(
            spouseEdge(
              'other_to_new',
              '妻子',
              getSpouses(graphIndex, existingFatherId).length,
              existingFatherId,
            ),
          );
        } else if (payload.gender === 'male' && existingMotherId) {
          relations.push(
            spouseEdge('new_to_other', '妻子', 0, existingMotherId),
          );
        }
      }

      if (relations.length === 0 && !companion) {
        const created = await transport.createPerson(options.projectId, person);
        return { selectId: created.person.id };
      }

      const created = await transport.createRelative(options.projectId, {
        anchorPersonId: anchor.id,
        person,
        relations,
        ...(companion ? { companion } : {}),
        ...(events ? { events } : {}),
      });
      return { selectId: created.person.id };
    }, null);
  }

  function addPersonDirectly(
    initialData: Partial<PersonRecord>,
  ): Promise<PersonDto | null> {
    return runMutation(async () => {
      const surname = nonEmptyOrUndefined(initialData.surname ?? clanSurname);
      const givenName = nonEmptyOrUndefined(initialData.name) ?? '新录族人';
      const { person } = await transport.createPerson(options.projectId, {
        lineageId: options.lineage.id,
        displayName: composeDisplayName(surname, givenName),
        ...(surname ? { surname } : {}),
        givenName,
        sex: initialData.gender ?? 'male',
        isLiving: (initialData.status ?? 'living') === 'living',
        siblingOrder: Math.max(0, snapshot.persons.length),
      });
      return person;
    }, null);
  }

  function deletePerson(personId: string): Promise<boolean> {
    return runMutation(async () => {
      await transport.deletePerson(options.projectId, personId);
      return true;
    }, false);
  }

  return {
    getSnapshot: (): LineageSessionSnapshot => snapshot,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setClanSurname(nextSurname: string) {
      clanSurname = nextSurname;
    },
    hydrateSelectedPerson,
    clearError,
    loadCanvas,
    refresh,
    updatePerson,
    reparentPerson,
    addRelative,
    addPersonDirectly,
    deletePerson,
    async recenterWindow(personId: string): Promise<LineageSessionSnapshot> {
      emit({
        ...snapshot,
        window: {
          ...snapshot.window,
          anchorPersonId: personId,
          upDepth: DEFAULT_SUBGRAPH_UP_DEPTH,
          downDepth: DEFAULT_SUBGRAPH_DOWN_DEPTH,
        },
      });
      return reloadSubgraphWithWindow();
    },
    async expandAncestors(): Promise<LineageSessionSnapshot> {
      emit({
        ...snapshot,
        window: {
          ...snapshot.window,
          upDepth: Math.min(MAX_SUBGRAPH_UP_DEPTH, snapshot.window.upDepth + 2),
        },
      });
      return reloadSubgraphWithWindow();
    },
    async expandDescendants(): Promise<LineageSessionSnapshot> {
      emit({
        ...snapshot,
        window: {
          ...snapshot.window,
          downDepth: Math.min(
            MAX_SUBGRAPH_DOWN_DEPTH,
            snapshot.window.downDepth + 2,
          ),
        },
      });
      return reloadSubgraphWithWindow();
    },
    async expandLimit(): Promise<LineageSessionSnapshot> {
      emit({
        ...snapshot,
        window: {
          ...snapshot.window,
          limit: Math.min(MAX_SUBGRAPH_LIMIT, snapshot.window.limit + 200),
        },
      });
      return reloadSubgraphWithWindow();
    },
  };
}
