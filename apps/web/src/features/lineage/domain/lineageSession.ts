import {
  LINEAGE_PARENT_RELATION_KINDS,
  type ApiRelationKind,
  type CreatePersonEventInput,
  type CreatePersonInput,
  type CreatePersonNameInput,
  type CreateRelationInput,
  type CreateRelativeInput,
  type CreateRelativeRelationInput,
  type GenealogyDateInput,
  type PersonAggregateRelationUpdateInput,
  type UpdatePersonAggregateInput,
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
  type DerivedPersonAvatarDto,
  type LineageDto,
  type LineageGraphPayload,
  type PersonAggregatePayload,
  type PersonDto,
  type PersonPagePayload,
  type SubgraphPayload,
  type SubgraphQueryOptions,
} from '../api';
import { composeDisplayName } from '../utils/nameUtils';
import {
  nonEmptyOrNull,
  nonEmptyOrUndefined,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import type {
  AddRelativeContext,
  AddRelativeSubmitPayload,
} from './addRelativeForm';
import {
  mergePersonDetailIntoGraph,
  patchPersonAvatarInGraph,
  mergeSubgraphIntoPayload,
  subgraphToLineageGraphPayload,
} from './lineageDtoAdapters';
import {
  generatePersonBiography,
  isBiographyManuallyEdited,
  withBiographyManualFlag,
} from './personBiographyGenerator';
import {
  buildLineageGraphIndex,
  getChildren,
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
  type ParentEdge,
} from './lineageGraphIndex';

export const LINEAGE_WINDOW_THRESHOLD = 200;
export const DEFAULT_SUBGRAPH_UP_DEPTH = 4;
export const DEFAULT_SUBGRAPH_DOWN_DEPTH = 2;
export const DEFAULT_SUBGRAPH_LIMIT = 300;
export const MAX_SUBGRAPH_UP_DEPTH = 10;
export const MAX_SUBGRAPH_DOWN_DEPTH = 20;
export const MAX_SUBGRAPH_LIMIT = 1000;
export const MAX_SUBGRAPH_LOADED = 1000;

export type PersonAggregateMutation = Omit<UpdatePersonAggregateInput, 'version'>;

export interface LineageTransportPort {
  fetchPersonsPage: (
    projectId: string,
    options?: { lineageId?: string; cursor?: string; limit?: number; q?: string },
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
  persons: PersonDto[];
  subgraphMeta: SubgraphMeta | null;
  window: LineageWindowState;
  isPending: boolean;
  isDetailFetching: boolean;
  detailError: string | null;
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
  selfBoundPersonId?: string | null;
  onMutated?: () => Promise<void> | void;
  hydrateSelectedPerson?: (
    personId: string,
    summaryPerson: PersonDto,
    options?: { reloadMedia?: boolean },
  ) => Promise<PersonDto | null>;
  onPersonUpdated?: (
    updatedPerson: PersonDto,
    mergedGraph: LineageGraphPayload,
  ) => void;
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
  detailError: null,
  mutationError: null,
  isVersionConflict: false,
};

const nonEmptyOps = <C, U>(create: C[], update: U[], deleteIds: string[]) =>
  create.length || update.length || deleteIds.length
    ? {
        ...(create.length ? { create } : {}),
        ...(update.length ? { update } : {}),
        ...(deleteIds.length ? { deleteIds } : {}),
      }
    : undefined;

const hasCollectionOps = (ops?: {
  create?: unknown[];
  update?: unknown[];
  deleteIds?: string[];
}): boolean =>
  Boolean(
    ops && (ops.create?.length || ops.update?.length || ops.deleteIds?.length),
  );

function hasAggregateMutationContent(
  mutation: PersonAggregateMutation,
): boolean {
  const hasPerson = Boolean(
    mutation.person && Object.keys(mutation.person).length > 0,
  );
  return (
    hasPerson ||
    hasCollectionOps(mutation.names) ||
    hasCollectionOps(mutation.events) ||
    hasCollectionOps(mutation.relations)
  );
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
  selfBoundPersonId?: string | null,
): string | null {
  if (explicitAnchorId) return explicitAnchorId;
  if (selfBoundPersonId) return selfBoundPersonId;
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
    selfBoundPersonId?: string | null;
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
    params.selfBoundPersonId,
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
      parentCounts: subgraph.parentCounts,
      childCounts: subgraph.childCounts,
    },
  };
}

export function createLineageSession(options: CreateLineageSessionOptions) {
  const transport = options.transport ?? httpLineageTransport;
  const threshold = options.threshold ?? LINEAGE_WINDOW_THRESHOLD;
  let clanSurname = options.clanSurname;
  let startGeneration = Math.max(1, options.lineage.startGeneration ?? 1);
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
    detailError: string | null = null,
  ): LineageSessionSnapshot {
    const resolvedStartGeneration = Math.max(
      1,
      graph.lineage?.startGeneration ?? startGeneration,
    );
    startGeneration = resolvedStartGeneration;
    const graphIndex = buildLineageGraphIndex({
      ...graph,
      startGeneration: resolvedStartGeneration,
    });
    return emit({
      ...snapshot,
      mode,
      graph,
      graphIndex,
      persons: graph.persons,
      subgraphMeta,
      isPending,
      detailError,
    });
  }

  function clearError() {
    if (
      !snapshot.mutationError &&
      !snapshot.isVersionConflict &&
      !snapshot.detailError
    ) {
      return;
    }
    emit({
      ...snapshot,
      detailError: null,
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

  function setSelectedPersonId(personId: string | null): void {
    selectedPersonId = personId;
    if (!personId && snapshot.detailError) {
      emit({ ...snapshot, detailError: null });
    }
  }

  function syncPersonDetail(person: PersonDto): void {
    if (!snapshot.graph) return;
    const merged = mergePersonDetailIntoGraph(snapshot.graph, person);
    if (merged === snapshot.graph) return;
    const graphIndex = buildLineageGraphIndex(merged);
    emit({
      ...snapshot,
      graph: merged,
      graphIndex,
      persons: merged.persons,
      detailError: null,
    });
  }

  async function hydrateSelectedPerson(personId: string | null): Promise<void> {
    selectedPersonId = personId;
    if (!personId) {
      if (snapshot.detailError || snapshot.isDetailFetching) {
        emit({ ...snapshot, isDetailFetching: false, detailError: null });
      }
      return;
    }
    if (!snapshot.graph) return;
    const dto = snapshot.graph.persons.find((p) => p.id === personId);
    if (!dto) return;
    const seq = ++detailSeq;
    emit({ ...snapshot, isDetailFetching: true, detailError: null });
    try {
      const person = options.hydrateSelectedPerson
        ? await options.hydrateSelectedPerson(personId, dto)
        : (await transport.fetchPersonDetail(options.projectId, personId))
            .person;
      if (seq !== detailSeq || !snapshot.graph) return;
      if (!person) {
        emit({ ...snapshot, isDetailFetching: false });
        return;
      }
      const merged = mergePersonDetailIntoGraph(snapshot.graph, person);
      const graphIndex = buildLineageGraphIndex(merged);
      emit({
        ...snapshot,
        graph: merged,
        graphIndex,
        persons: merged.persons,
        isDetailFetching: false,
        detailError: null,
      });
    } catch (err) {
      if (seq === detailSeq) {
        emit({
          ...snapshot,
          isDetailFetching: false,
          detailError: errorMessage(err),
        });
      }
    }
  }

  async function mergeSelectedDetailIfPresent(
    graph: LineageGraphPayload,
    opts?: { reloadMedia?: boolean },
  ): Promise<{ graph: LineageGraphPayload; detailError: string | null }> {
    const targetId = selectedPersonId;
    if (!targetId) return { graph, detailError: null };
    const summary = graph.persons.find((p) => p.id === targetId);
    if (!summary) return { graph, detailError: null };
    if (options.hydrateSelectedPerson) {
      const hydrated = await options.hydrateSelectedPerson(
        targetId,
        summary,
        opts,
      );
      return {
        graph: hydrated ? mergePersonDetailIntoGraph(graph, hydrated) : graph,
        detailError: null,
      };
    }
    try {
      const { person } = await transport.fetchPersonDetail(
        options.projectId,
        targetId,
      );
      return {
        graph: mergePersonDetailIntoGraph(graph, person),
        detailError: null,
      };
    } catch (err) {
      return {
        graph,
        detailError: errorMessage(err),
      };
    }
  }

  async function loadCanvas(opts?: {
    reloadMedia?: boolean;
  }): Promise<LineageSessionSnapshot> {
    const seq = ++loadSeq;
    emit({ ...snapshot, isPending: true });
    try {
      const loaded = await loadWindowedLineageGraph(transport, {
        projectId: options.projectId,
        lineage: options.lineage,
        threshold,
        anchorPersonId: snapshot.window.anchorPersonId,
        selectedPersonId,
        selfBoundPersonId: options.selfBoundPersonId,
        upDepth: snapshot.window.upDepth,
        downDepth: snapshot.window.downDepth,
        limit: snapshot.window.limit,
      });
      if (seq !== loadSeq) return snapshot;
      // 同步回填当前选中人物的完整详情（events/names），避免图重载后个人事件与别名被摘要 DTO 覆盖且不刷新
      const { graph: hydratedGraph, detailError } =
        await mergeSelectedDetailIfPresent(loaded.graph, opts);
      if (seq !== loadSeq) return snapshot;
      return setGraphState(
        loaded.mode,
        hydratedGraph,
        loaded.subgraphMeta,
        false,
        detailError,
      );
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
    return loadCanvas({ reloadMedia: true });
  }

  async function reloadSubgraphWithWindow(): Promise<LineageSessionSnapshot> {
    const rootPersonId =
      snapshot.window.anchorPersonId ?? snapshot.subgraphMeta?.rootPersonId;
    if (!rootPersonId) {
      return loadCanvas();
    }
    const seq = ++loadSeq;
    emit({ ...snapshot, isPending: true });
    try {
      const subgraph = await transport.fetchSubgraph(options.projectId, {
        rootPersonId,
        upDepth: snapshot.window.upDepth,
        downDepth: snapshot.window.downDepth,
        limit: snapshot.window.limit,
      });
      if (seq !== loadSeq) return snapshot;
      const { graph: hydratedSubgraph, detailError } =
        await mergeSelectedDetailIfPresent(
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
          parentCounts: subgraph.parentCounts,
          childCounts: subgraph.childCounts,
        },
        false,
        detailError,
      );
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

  /** Local portrait sync (ADR-0041 §4): patches avatarKey/avatarAssetId without PUT /aggregate or /graph reload. */
  function patchPersonAvatar(
    personId: string,
    avatar: DerivedPersonAvatarDto,
  ): void {
    if (!snapshot.graph) return;
    const patched = patchPersonAvatarInGraph(snapshot.graph, personId, avatar);
    if (patched === snapshot.graph) return;
    emit({
      ...snapshot,
      graph: patched,
      persons: patched.persons,
    });
    void options.onMutated?.();
  }

  /**
   * 人物新增或编辑后自动刷新并持久化未人工修改的 person.biography（ADR-0080）。
   * 若人物已人工编辑过 biography（或为存量非空 biography），则跳过不覆盖。
   */
  async function syncAutoBiographies(personIds: readonly string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(personIds.filter(Boolean)));
    for (const targetId of uniqueIds) {
      const graph = snapshot.graph;
      if (!graph) return;
      const target = graph.persons.find((item) => item.id === targetId);
      if (!target) continue;
      if (isBiographyManuallyEdited(target)) continue;
      const nextBio = generatePersonBiography(
        target,
        graph.persons,
        snapshot.graphIndex,
        { clanSurname },
      );
      if ((target.biography ?? '').trim() === nextBio.trim()) continue;
      try {
        const synced = await transport.updatePersonAggregate(
          options.projectId,
          targetId,
          {
            version: target.version,
            person: {
              biography: nextBio || null,
              extras: withBiographyManualFlag(target.extras, false),
            },
          },
        );
        if (snapshot.graph) {
          const merged = mergePersonDetailIntoGraph(snapshot.graph, synced.person);
          const graphIndex = buildLineageGraphIndex(merged);
          emit({
            ...snapshot,
            graph: merged,
            graphIndex,
            persons: merged.persons,
          });
        }
      } catch {
        // 最佳努力同步行传：不因次级同步冲突阻断主业务保存
      }
    }
  }

  /** Explicit-intent aggregate mutation seam (PUT /persons/:personId/aggregate). */
  function updatePersonAggregate(
    personId: string,
    mutation: PersonAggregateMutation,
  ): Promise<boolean> {
    if (!snapshot.graph) return Promise.resolve(false);
    return runMutation(async () => {
      if (!hasAggregateMutationContent(mutation)) return true;
      const dto = snapshot.graph?.persons.find((p) => p.id === personId);
      if (!dto) return false;
      const result = await transport.updatePersonAggregate(
        options.projectId,
        personId,
        {
          version: dto.version,
          ...mutation,
        },
      );
      const isExplicitBiographyEdit = mutation.person?.biography !== undefined;
      const touchesIdentity =
        hasCollectionOps(mutation.names) ||
        mutation.person?.surname !== undefined ||
        mutation.person?.sex !== undefined ||
        hasCollectionOps(mutation.relations);
      const touchesSpouseVisibleVital =
        touchesIdentity ||
        mutation.person?.isLiving !== undefined ||
        Boolean(
          mutation.events?.create?.some((e) =>
            e.type === 'birth' || e.type === 'death' || e.type === 'burial',
          ) ||
            mutation.events?.update?.some((e) =>
              e.type === 'birth' || e.type === 'death' || e.type === 'burial',
            ),
        );
      const relatedIds = isExplicitBiographyEdit
        ? []
        : [
            personId,
            ...(touchesIdentity
              ? getParents(snapshot.graphIndex, personId).map((e) => e.parentId)
              : []),
            ...(touchesSpouseVisibleVital
              ? getSpouses(snapshot.graphIndex, personId).map((e) => e.spouseId)
              : []),
          ];
      if (hasCollectionOps(mutation.relations)) {
        await loadCanvas();
        if (relatedIds.length > 0) {
          await syncAutoBiographies(relatedIds);
        }
        return true;
      }
      if (snapshot.graph) {
        const merged = mergePersonDetailIntoGraph(snapshot.graph, result.person);
        const graphIndex = buildLineageGraphIndex(merged);
        emit({
          ...snapshot,
          graph: merged,
          graphIndex,
          persons: merged.persons,
          detailError: null,
        });
      }
      if (relatedIds.length > 0) {
        await syncAutoBiographies(relatedIds);
      }
      if (snapshot.graph) {
        const latestPerson =
          snapshot.graph.persons.find((p) => p.id === personId) ?? result.person;
        options.onPersonUpdated?.(latestPerson, snapshot.graph);
      }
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
      await loadCanvas();
      await syncAutoBiographies([
        childId,
        ...(previousParentId ? [previousParentId] : []),
        ...(nextParentId ? [nextParentId] : []),
      ]);
      return true;
    }, false);
  }

  function addRelative(
    context: AddRelativeContext,
    payload: AddRelativeSubmitPayload,
    addOpts?: { selectCreated?: boolean },
  ): Promise<{ selectId: string } | null> {
    if (!snapshot.graph) return Promise.resolve(null);
    return runMutation(async () => {
      const surname = nonEmptyOrUndefined(payload.surname);
      const givenName = nonEmptyOrUndefined(payload.name) ?? '未命名';
      const displayName = composeDisplayName(surname, givenName);
      const isLiving = payload.status === 'living';

      const person: CreatePersonInput = {
        lineageId: options.lineage.id,
        displayName,
        ...(surname ? { surname } : {}),
        sex: payload.gender,
        isLiving,
      };

      const romSurname = nonEmptyOrUndefined(payload.romanizedName?.surname);
      const romName = nonEmptyOrUndefined(payload.romanizedName?.name);
      const romSuffix = nonEmptyOrUndefined(payload.romanizedName?.suffix);
      const hasRomanized = Boolean(romSurname || romName || romSuffix);
      const primaryName: CreatePersonNameInput | undefined = hasRomanized
        ? {
            kind: 'formal',
            value: displayName,
            ...(surname ? { surname } : {}),
            ...(romSurname ? { romanizedSurname: romSurname } : {}),
            ...(romName ? { romanizedName: romName } : {}),
            ...(romSuffix ? { romanizedSuffix: romSuffix } : {}),
            isPrimary: true,
          }
        : undefined;

      const vitalEvents: CreatePersonEventInput[] = [];
      if (payload.birthDate || payload.birthPlace) {
        vitalEvents.push({
          type: 'birth',
          ...(payload.birthDate
            ? { structuredDate: payload.birthDate as GenealogyDateInput }
            : {}),
          ...(payload.birthPlace
            ? { structuredPlace: payload.birthPlace }
            : {}),
        });
      }
      if (!isLiving) {
        const cleanCause = nonEmptyOrUndefined(payload.deathCause);
        if (payload.deathDate || payload.deathPlace || cleanCause) {
          vitalEvents.push({
            type: 'death',
            ...(payload.deathDate
              ? { structuredDate: payload.deathDate as GenealogyDateInput }
              : {}),
            ...(payload.deathPlace
              ? { structuredPlace: payload.deathPlace }
              : {}),
            ...(cleanCause ? { metadata: { cause: cleanCause } } : {}),
          });
        }
        if (payload.burialPlace) {
          vitalEvents.push({
            type: 'burial',
            structuredPlace: payload.burialPlace,
          });
        }
      }

      const { graphIndex, persons: currentPersons } = snapshot;
      const anchor = context.targetPerson;
      const anchorAttachedTo = resolveAttachedSpouseAnchorId(
        graphIndex,
        anchor.id,
      );
      const anchorParents = getParents(graphIndex, anchor.id);
      const relations: CreateRelativeRelationInput[] = [];
      const defaultRel = payload.gender === 'female' ? '生女' : '生子';

      if (context.relation === 'child') {
        const isAnchorMother = Boolean(
          anchor.sex === 'female' && !anchorAttachedTo,
        );
        const fatherRel =
          payload.fatherRelationType || payload.relationType || defaultRel;
        const motherRel =
          payload.motherRelationType || payload.relationType || defaultRel;
        const childSortOrder = getChildren(graphIndex, anchor.id).length;
        relations.push({
          direction: 'other_to_new',
          kind: chineseRelationToApiKind(
            isAnchorMother ? motherRel : fatherRel,
          ),
          toRoleLabel: isAnchorMother ? motherRel : fatherRel,
          sortOrder: childSortOrder,
        });
        const motherId = payload.motherId ?? context.motherInfo?.motherId;
        if (!isAnchorMother && motherId) {
          relations.push({
            otherPersonId: motherId,
            direction: 'other_to_new',
            kind: chineseRelationToApiKind(motherRel),
            toRoleLabel: motherRel,
            sortOrder: getChildren(graphIndex, motherId).length,
          });
        }
      } else if (context.relation === 'sibling') {
        for (const parentEdge of anchorParents) {
          relations.push({
            otherPersonId: parentEdge.parentId,
            direction: 'other_to_new',
            kind: chineseRelationToApiKind(parentEdge.roleLabel ?? defaultRel),
            toRoleLabel: parentEdge.roleLabel ?? defaultRel,
            sortOrder: getChildren(graphIndex, parentEdge.parentId).length,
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
            anchor.sex === 'female' ? '妻' : '夫',
          ),
        );
        // ADR-0035 §3: couple marriage event is a single authoritative record bound to relationId.
        if (payload.marriageDate || payload.marriagePlace) {
          const anchorName = resolvePersonDisplayName(
            anchor,
            clanSurname,
            graphIndex,
          );
          vitalEvents.push({
            type: 'marriage',
            structuredDate:
              (payload.marriageDate ?? null) as GenealogyDateInput | null,
            structuredPlace: payload.marriagePlace ?? null,
            description: `与${anchorName}结缡`,
          });
        }
      } else {
        relations.push({
          direction: 'new_to_other',
          kind: 'biological_parent',
          toRoleLabel: anchor.sex === 'female' ? '生女' : '生子',
        });
        const personById = new Map(currentPersons.map((p) => [p.id, p]));
        const existingFatherId = anchorParents.find(
          (pe) => personById.get(pe.parentId)?.sex !== 'female',
        )?.parentId;
        const existingMotherId = anchorParents.find(
          (pe) => personById.get(pe.parentId)?.sex === 'female',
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

      if (relations.length === 0) {
        const created = await transport.createPerson(options.projectId, person);
        const primaryId = created.person.names?.find((n) => n.isPrimary)?.id;
        if ((primaryName && primaryId) || vitalEvents.length > 0) {
          await transport.updatePersonAggregate(
            options.projectId,
            created.person.id,
            {
              version: created.person.version,
              ...(primaryName && primaryId
                ? {
                    names: {
                      update: [
                        {
                          id: primaryId,
                          romanizedSurname: primaryName.romanizedSurname ?? null,
                          romanizedName: primaryName.romanizedName ?? null,
                          romanizedSuffix: primaryName.romanizedSuffix ?? null,
                        },
                      ],
                    },
                  }
                : {}),
              ...(vitalEvents.length > 0
                ? { events: { create: vitalEvents } }
                : {}),
            },
          );
        }
        if (addOpts?.selectCreated) {
          selectedPersonId = created.person.id;
        }
        await loadCanvas();
        await syncAutoBiographies([created.person.id, anchor.id]);
        return { selectId: created.person.id };
      }

      const created = await transport.createRelative(options.projectId, {
        anchorPersonId: anchor.id,
        person,
        ...(primaryName ? { names: [primaryName] } : {}),
        relations,
        ...(vitalEvents.length > 0 ? { events: vitalEvents } : {}),
      });
      if (addOpts?.selectCreated) {
        selectedPersonId = created.person.id;
      }
      await loadCanvas();
      await syncAutoBiographies([created.person.id, anchor.id]);
      return { selectId: created.person.id };
    }, null);
  }

  function addPersonDirectly(initialData?: {
    surname?: string;
    givenName?: string;
    sex?: CreatePersonInput['sex'];
    isLiving?: boolean;
  }): Promise<PersonDto | null> {
    return runMutation(async () => {
      const surname = nonEmptyOrUndefined(initialData?.surname ?? clanSurname);
      const givenName = nonEmptyOrUndefined(initialData?.givenName) ?? '新录族人';
      const { person } = await transport.createPerson(options.projectId, {
        lineageId: options.lineage.id,
        displayName: composeDisplayName(surname, givenName),
        ...(surname ? { surname } : {}),
        sex: initialData?.sex ?? 'male',
        isLiving: initialData?.isLiving ?? true,
      });
      await loadCanvas();
      await syncAutoBiographies([person.id]);
      return snapshot.graph?.persons.find((p) => p.id === person.id) ?? person;
    }, null);
  }

  function deletePerson(personId: string): Promise<boolean> {
    return runMutation(async () => {
      await transport.deletePerson(options.projectId, personId);
      if (selectedPersonId === personId) {
        selectedPersonId = null;
      }
      await loadCanvas();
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
    setStartGeneration(nextStartGeneration: number) {
      const normalized = Math.max(1, Math.trunc(nextStartGeneration || 1));
      if (normalized === startGeneration) return;
      startGeneration = normalized;
      if (!snapshot.graph) return;
      const nextGraph: LineageGraphPayload = {
        ...snapshot.graph,
        lineage: {
          ...snapshot.graph.lineage,
          startGeneration: normalized,
        },
      };
      setGraphState(
        snapshot.mode,
        nextGraph,
        snapshot.subgraphMeta,
        snapshot.isPending,
        snapshot.detailError,
      );
    },
    setSelectedPersonId,
    syncPersonDetail,
    hydrateSelectedPerson,
    patchPersonAvatar,
    clearError,
    loadCanvas,
    refresh,
    updatePersonAggregate,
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
    async expandBranch(
      personId: string,
      direction: 'up' | 'down',
    ): Promise<LineageSessionSnapshot> {
      if (snapshot.mode !== 'subgraph' || !snapshot.graph) {
        return snapshot;
      }
      if (snapshot.persons.length >= MAX_SUBGRAPH_LOADED) {
        return emit({
          ...snapshot,
          mutationError: `当前画布已加载 ${snapshot.persons.length} 人（达到 ${MAX_SUBGRAPH_LOADED} 人上限），请选中目标人物并点击「以此为中心展开」重新聚焦`,
        });
      }
      const seq = ++loadSeq;
      emit({ ...snapshot, isPending: true, mutationError: null });
      try {
        const incoming = await transport.fetchSubgraph(options.projectId, {
          rootPersonId: personId,
          upDepth: direction === 'up' ? 2 : 0,
          downDepth: direction === 'down' ? 2 : 0,
          limit: 200,
        });
        if (seq !== loadSeq || !snapshot.graph) return snapshot;
        const mergedGraph = mergeSubgraphIntoPayload(snapshot.graph, incoming);
        const mergedParentCounts = {
          ...(snapshot.subgraphMeta?.parentCounts ?? {}),
          ...(incoming.parentCounts ?? {}),
        };
        const mergedChildCounts = {
          ...(snapshot.subgraphMeta?.childCounts ?? {}),
          ...(incoming.childCounts ?? {}),
        };
        const mergedIndex = buildLineageGraphIndex(mergedGraph);
        let hasMoreAncestors = false;
        let hasMoreDescendants = false;
        for (const p of mergedGraph.persons) {
          const totalP = mergedParentCounts[p.id] ?? 0;
          const loadedP = mergedIndex.parentsByChild.get(p.id)?.length ?? 0;
          if (totalP > loadedP) hasMoreAncestors = true;
          const totalC = mergedChildCounts[p.id] ?? 0;
          const loadedC = mergedIndex.childrenByParent.get(p.id)?.length ?? 0;
          if (totalC > loadedC) hasMoreDescendants = true;
        }
        return setGraphState(
          'subgraph',
          mergedGraph,
          {
            rootPersonId: snapshot.subgraphMeta?.rootPersonId ?? incoming.rootPersonId,
            hasMoreAncestors,
            hasMoreDescendants,
            parentCounts: mergedParentCounts,
            childCounts: mergedChildCounts,
          },
          false,
          snapshot.detailError,
        );
      } catch (err) {
        if (seq === loadSeq) {
          emit({
            ...snapshot,
            isPending: false,
            mutationError: errorMessage(err),
          });
        }
        return snapshot;
      }
    },
    async searchLineagePersons(query: string): Promise<PersonDto[]> {
      const trimmed = query.trim();
      if (!trimmed) return [];
      const page = await transport.fetchPersonsPage(options.projectId, {
        lineageId: options.lineage.id,
        q: trimmed,
        limit: 30,
      });
      return page.persons;
    },
  };
}
