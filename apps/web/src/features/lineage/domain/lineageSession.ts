import { resolveRelationKindFromChineseLabel } from '@yunpu/genealogy-core';
import {
  LINEAGE_PARENT_RELATION_KINDS,
  type ApiRelationKind,
  type CreatePersonEventInput,
  type CreatePersonInput,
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
  reorderPersonChildrenRequest,
  fetchLineagePersonsPage,
  fetchPersonDetail,
  fetchSubgraph,
  updatePersonAggregateRequest,
  type CreateRelativePayload,
  type DerivedPersonAvatarDto,
  type LineageDto,
  type LineageGraphPayload,
  type PersonAggregatePayload,
  type PersonAttributeDto,
  type PersonDto,
  type PersonMediaLinkItem,
  type SubgraphPayload,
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
import {
  deletePersonMediaLink,
  httpPersonMediaTransport,
  removePersonActiveAvatar,
  resolvePersonMediaUrl,
  setPersonGalleryItemAsAvatar,
  uploadAndSetPersonAvatar,
  uploadPersonGalleryImage,
  type PersonMediaTransportPort,
} from './personMediaActions';

export type LineageViewScope = 'wufu' | 'full';

export type PersonAggregateMutation = Omit<UpdatePersonAggregateInput, 'version'>;

export type PersonDetailLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface LineageTransportPort extends Partial<PersonMediaTransportPort> {
  fetchGraph: (
    projectId: string,
    lineageId: string,
  ) => Promise<LineageGraphPayload>;
  fetchSubgraph?: (
    projectId: string,
    params: Parameters<typeof fetchSubgraph>[1],
  ) => Promise<SubgraphPayload>;
  searchPersonsRemote?: (
    projectId: string,
    params: { lineageId: string; q: string; limit?: number },
  ) => Promise<{ persons: PersonDto[] }>;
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
  reorderPersonChildren?: (
    projectId: string,
    personId: string,
    childIds: string[],
  ) => Promise<{ updatedCount: number }>;
}

export const httpLineageTransport: LineageTransportPort = {
  fetchGraph: fetchLineageGraph,
  fetchSubgraph,
  searchPersonsRemote: (projectId, params) =>
    fetchLineagePersonsPage(projectId, params),
  fetchPersonDetail,
  createPerson: createPersonRequest,
  updatePersonAggregate: updatePersonAggregateRequest,
  createRelative: createRelativeRequest,
  deletePerson: deletePersonRequest,
  reorderPersonChildren: reorderPersonChildrenRequest,
  ...httpPersonMediaTransport,
};

export interface FocusedPersonDetailSnapshot {
  personId: string | null;
  person: PersonDto | null;
  isDetailHydrated: boolean;
  detailStatus: PersonDetailLoadStatus;
  detailError: string | null;
  mediaStatus: PersonDetailLoadStatus;
  mediaError: string | null;
  actionError: string | null;
  attributes: PersonAttributeDto[];
  mediaItems: PersonMediaLinkItem[];
}

export const EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT: FocusedPersonDetailSnapshot = {
  personId: null,
  person: null,
  isDetailHydrated: false,
  detailStatus: 'idle',
  detailError: null,
  mediaStatus: 'idle',
  mediaError: null,
  actionError: null,
  attributes: [],
  mediaItems: [],
};

export interface LineageSessionSnapshot {
  graph: LineageGraphPayload | null;
  graphIndex: LineageGraphIndex;
  persons: PersonDto[];
  selectedPersonId: string | null;
  selectedPerson: PersonDto | null;
  focusedDetail: FocusedPersonDetailSnapshot;
  viewScope: LineageViewScope;
  wufuRootPersonId: string | null;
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
  selectedPersonId?: string | null;
  viewScope?: LineageViewScope;
  wufuRootPersonId?: string | null;
  onMutated?: () => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
}

export type LineageSession = ReturnType<typeof createLineageSession>;

export const EMPTY_LINEAGE_GRAPH_INDEX = buildLineageGraphIndex({
  persons: [],
  relations: [],
});

export const EMPTY_LINEAGE_SESSION_SNAPSHOT: LineageSessionSnapshot = {
  graph: null,
  graphIndex: EMPTY_LINEAGE_GRAPH_INDEX,
  persons: [],
  selectedPersonId: null,
  selectedPerson: null,
  focusedDetail: EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT,
  viewScope: 'full',
  wufuRootPersonId: null,
  isPending: false,
  isDetailFetching: false,
  detailError: null,
  mutationError: null,
  isVersionConflict: false,
};

function normalizeId(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function syncFocusedDetailFromGraph(
  currentDetail: FocusedPersonDetailSnapshot,
  graph: LineageGraphPayload,
): FocusedPersonDetailSnapshot {
  if (!currentDetail.personId) return currentDetail;
  const latest = graph.persons.find((p) => p.id === currentDetail.personId);
  if (!latest) return currentDetail;
  const nextAttributes = latest.attributes ?? currentDetail.attributes;
  const hasEvents = latest.events !== undefined;
  return {
    ...currentDetail,
    person: {
      ...latest,
      attributes: nextAttributes,
    },
    attributes: nextAttributes,
    ...(hasEvents
      ? {
          isDetailHydrated: true,
          detailStatus: 'ready' as const,
          detailError: null,
        }
      : {}),
  };
}

function resolveSelectedPerson(
  graph: LineageGraphPayload | null,
  focusedDetail: FocusedPersonDetailSnapshot,
  selectedId: string | null,
): PersonDto | null {
  if (!selectedId) return null;
  if (focusedDetail.personId === selectedId && focusedDetail.person) {
    return focusedDetail.person;
  }
  return graph?.persons.find((p) => p.id === selectedId) ?? null;
}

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
    hasCollectionOps(mutation.relations) ||
    hasCollectionOps(mutation.attributes)
  );
}

function chineseRelationToApiKind(label?: string): ApiRelationKind {
  return resolveRelationKindFromChineseLabel(label) as ApiRelationKind;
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

export function createLineageSession(options: CreateLineageSessionOptions) {
  const transport = options.transport ?? httpLineageTransport;
  const mediaTransport: PersonMediaTransportPort = {
    fetchPersonMediaLinks:
      transport.fetchPersonMediaLinks ??
      (async () => ({ items: [] })),
    uploadMedia:
      transport.uploadMedia ?? httpPersonMediaTransport.uploadMedia,
    createMediaLink:
      transport.createMediaLink ?? httpPersonMediaTransport.createMediaLink,
    deleteMediaLink:
      transport.deleteMediaLink ?? httpPersonMediaTransport.deleteMediaLink,
  };
  let clanSurname = options.clanSurname;
  let startGeneration = Math.max(1, options.lineage.startGeneration ?? 1);
  let selectedPersonId = normalizeId(options.selectedPersonId);
  let wufuRootPersonId = options.wufuRootPersonId ?? null;
  let userOverrodeScope = options.viewScope !== undefined;
  let viewScope: LineageViewScope =
    wufuRootPersonId && (options.viewScope ?? 'wufu') === 'wufu'
      ? 'wufu'
      : 'full';
  let hasLoadedOnce = false;
  let disposed = false;
  let loadSeq = 0;
  let focusContextSeq = 0;
  let detailSeq = 0;
  let mediaSeq = 0;
  const listeners = new Set<() => void>();

  let snapshot: LineageSessionSnapshot = {
    ...EMPTY_LINEAGE_SESSION_SNAPSHOT,
    selectedPersonId,
    viewScope,
    wufuRootPersonId,
  };

  function emit(next: LineageSessionSnapshot): LineageSessionSnapshot {
    const selectedPerson = resolveSelectedPerson(
      next.graph,
      next.focusedDetail,
      next.selectedPersonId,
    );
    snapshot =
      selectedPerson === next.selectedPerson
        ? next
        : { ...next, selectedPerson };
    for (const listener of listeners) {
      listener();
    }
    return snapshot;
  }

  function setGraphState(
    graph: LineageGraphPayload,
    isPending = false,
    detailError: string | null = null,
    focusedDetailOverride?: FocusedPersonDetailSnapshot,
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
    const focusedDetail =
      focusedDetailOverride ??
      syncFocusedDetailFromGraph(snapshot.focusedDetail, graph);
    return emit({
      ...snapshot,
      graph,
      graphIndex,
      persons: graph.persons,
      focusedDetail,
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

  function clearDetailActionError() {
    if (snapshot.focusedDetail.actionError === null) return;
    emit({
      ...snapshot,
      focusedDetail: {
        ...snapshot.focusedDetail,
        actionError: null,
      },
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

  function resetFocusedDetail(): void {
    focusContextSeq += 1;
    detailSeq += 1;
    mediaSeq += 1;
    if (
      snapshot.selectedPersonId === null &&
      snapshot.focusedDetail.personId === null &&
      !snapshot.detailError &&
      !snapshot.isDetailFetching
    ) {
      return;
    }
    emit({
      ...snapshot,
      selectedPersonId: null,
      selectedPerson: null,
      focusedDetail: { ...EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT },
      isDetailFetching: false,
      detailError: null,
    });
  }

  function beginFocusedContext(
    personId: string,
    summaryPerson: PersonDto | null,
  ): number {
    focusContextSeq += 1;
    detailSeq += 1;
    mediaSeq += 1;
    emit({
      ...snapshot,
      selectedPersonId: personId,
      isDetailFetching: true,
      detailError: null,
      focusedDetail: {
        personId,
        person: summaryPerson,
        isDetailHydrated: false,
        detailStatus: 'loading',
        detailError: null,
        mediaStatus: transport.fetchPersonMediaLinks ? 'loading' : 'ready',
        mediaError: null,
        actionError: null,
        attributes: summaryPerson?.attributes ?? [],
        mediaItems: [],
      },
    });
    return focusContextSeq;
  }

  async function loadFocusedMedia(
    personId: string,
    expectedContextSeq = focusContextSeq,
  ): Promise<PersonMediaLinkItem[] | null> {
    if (!transport.fetchPersonMediaLinks) {
      if (!disposed && expectedContextSeq === focusContextSeq) {
        emit({
          ...snapshot,
          focusedDetail: {
            ...snapshot.focusedDetail,
            mediaStatus: 'ready',
            mediaError: null,
            mediaItems: [],
          },
        });
      }
      return [];
    }
    const reqMediaSeq = ++mediaSeq;
    emit({
      ...snapshot,
      focusedDetail: {
        ...snapshot.focusedDetail,
        mediaStatus: 'loading',
        mediaError: null,
      },
    });
    try {
      const { items } = await mediaTransport.fetchPersonMediaLinks(
        options.projectId,
        personId,
      );
      if (
        disposed ||
        expectedContextSeq !== focusContextSeq ||
        reqMediaSeq !== mediaSeq
      ) {
        return null;
      }
      const nextItems = items ?? [];
      emit({
        ...snapshot,
        focusedDetail: {
          ...snapshot.focusedDetail,
          mediaStatus: 'ready',
          mediaError: null,
          mediaItems: nextItems,
        },
      });
      return nextItems;
    } catch (err) {
      if (
        disposed ||
        expectedContextSeq !== focusContextSeq ||
        reqMediaSeq !== mediaSeq
      ) {
        return null;
      }
      emit({
        ...snapshot,
        focusedDetail: {
          ...snapshot.focusedDetail,
          mediaStatus: 'error',
          mediaError: errorMessage(err),
        },
      });
      return null;
    }
  }

  async function loadFocusedDetail(
    personId: string,
    summaryFallback: PersonDto | null,
    loadOpts: { mergeIntoSnapshotGraph?: boolean } = {},
  ): Promise<PersonDto | null> {
    const reqContextSeq = focusContextSeq;
    const reqDetailSeq = ++detailSeq;
    const mergeIntoGraph = loadOpts.mergeIntoSnapshotGraph ?? true;

    emit({
      ...snapshot,
      isDetailFetching: true,
      detailError: null,
      focusedDetail: {
        ...snapshot.focusedDetail,
        personId,
        person: snapshot.focusedDetail.person ?? summaryFallback,
        detailStatus: 'loading',
        detailError: null,
      },
    });

    try {
      const { person } = await transport.fetchPersonDetail(
        options.projectId,
        personId,
      );
      if (
        disposed ||
        reqContextSeq !== focusContextSeq ||
        reqDetailSeq !== detailSeq
      ) {
        return null;
      }
      const nextPerson: PersonDto = {
        ...person,
        attributes: person.attributes ?? [],
      };
      const nextFocusedDetail: FocusedPersonDetailSnapshot = {
        ...snapshot.focusedDetail,
        personId,
        person: nextPerson,
        isDetailHydrated: true,
        detailStatus: 'ready',
        detailError: null,
        attributes: nextPerson.attributes ?? [],
      };
      if (mergeIntoGraph && snapshot.graph) {
        const merged = mergePersonDetailIntoGraph(snapshot.graph, nextPerson);
        const graphIndex = buildLineageGraphIndex(merged);
        emit({
          ...snapshot,
          graph: merged,
          graphIndex,
          persons: merged.persons,
          focusedDetail: nextFocusedDetail,
          isDetailFetching: false,
          detailError: null,
        });
      } else {
        emit({
          ...snapshot,
          focusedDetail: nextFocusedDetail,
          isDetailFetching: false,
          detailError: null,
        });
      }
      return nextPerson;
    } catch (err) {
      if (
        disposed ||
        reqContextSeq !== focusContextSeq ||
        reqDetailSeq !== detailSeq
      ) {
        return null;
      }
      const errMsg = errorMessage(err);
      emit({
        ...snapshot,
        isDetailFetching: false,
        detailError: errMsg,
        focusedDetail: {
          ...snapshot.focusedDetail,
          person: snapshot.focusedDetail.person ?? summaryFallback,
          detailStatus: 'error',
          detailError: errMsg,
        },
      });
      return null;
    }
  }

  function setSelectedPersonId(rawPersonId: string | null): void {
    if (disposed) return;
    const personId = normalizeId(rawPersonId);
    if (!personId) {
      selectedPersonId = null;
      resetFocusedDetail();
      return;
    }

    if (
      personId === selectedPersonId &&
      (snapshot.focusedDetail.personId === personId || !hasLoadedOnce)
    ) {
      const summary =
        snapshot.graph?.persons.find((p) => p.id === personId) ?? null;
      if (
        !snapshot.focusedDetail.isDetailHydrated &&
        summary &&
        summary !== snapshot.focusedDetail.person &&
        snapshot.focusedDetail.personId === personId
      ) {
        emit({
          ...snapshot,
          focusedDetail: { ...snapshot.focusedDetail, person: summary },
        });
      }
      return;
    }

    selectedPersonId = personId;
    if (!hasLoadedOnce) {
      emit({ ...snapshot, selectedPersonId: personId });
      return;
    }

    const summary =
      snapshot.graph?.persons.find((p) => p.id === personId) ?? null;
    if (snapshot.graph && !summary) {
      resetFocusedDetail();
      return;
    }
    const ctxSeq = beginFocusedContext(personId, summary);
    void loadFocusedDetail(personId, summary);
    void loadFocusedMedia(personId, ctxSeq);
  }

  async function hydrateSelectedPerson(
    rawPersonId: string | null,
  ): Promise<void> {
    if (disposed) return;
    const personId = normalizeId(rawPersonId);
    if (!personId) {
      selectedPersonId = null;
      resetFocusedDetail();
      return;
    }
    selectedPersonId = personId;
    if (!snapshot.graph) return;
    const summary = snapshot.graph.persons.find((p) => p.id === personId);
    if (!summary) return;
    const sameContext = snapshot.focusedDetail.personId === personId;
    if (!sameContext) {
      const ctxSeq = beginFocusedContext(personId, summary);
      void loadFocusedMedia(personId, ctxSeq);
    }
    await loadFocusedDetail(personId, summary);
  }

  async function mergeSelectedDetailIfPresent(
    graph: LineageGraphPayload,
    opts?: { reloadMedia?: boolean },
  ): Promise<{
    graph: LineageGraphPayload;
    detailError: string | null;
    focusedDetail: FocusedPersonDetailSnapshot;
  }> {
    const targetId = selectedPersonId;
    if (!targetId) {
      return {
        graph,
        detailError: null,
        focusedDetail: { ...EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT },
      };
    }
    const summary = graph.persons.find((p) => p.id === targetId);
    if (!summary) {
      focusContextSeq += 1;
      detailSeq += 1;
      mediaSeq += 1;
      return {
        graph,
        detailError: null,
        focusedDetail: { ...EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT },
      };
    }

    const sameContext = snapshot.focusedDetail.personId === targetId;
    let ctxSeq = focusContextSeq;
    if (!sameContext) {
      ctxSeq = beginFocusedContext(targetId, summary);
      void loadFocusedMedia(targetId, ctxSeq);
    } else if (
      opts?.reloadMedia ||
      snapshot.focusedDetail.mediaStatus === 'idle' ||
      snapshot.focusedDetail.mediaStatus === 'error'
    ) {
      void loadFocusedMedia(targetId, ctxSeq);
    }

    const hydrated = await loadFocusedDetail(targetId, summary, {
      mergeIntoSnapshotGraph: false,
    });
    const mergedGraph = hydrated
      ? mergePersonDetailIntoGraph(graph, hydrated)
      : graph;
    return {
      graph: mergedGraph,
      detailError: snapshot.focusedDetail.detailError,
      focusedDetail: snapshot.focusedDetail,
    };
  }

  async function fetchCurrentGraph(): Promise<LineageGraphPayload> {
    // ADR-0092：无论五服视角还是全谱视角，统一只请求单一轻量全量 `/graph`，
    // 彻底避开 `/subgraph` 6 轮 SQL 瀑布，视角切换与折叠展开全部 0ms 纯本地完成。
    return transport.fetchGraph(options.projectId, options.lineage.id);
  }

  async function loadCanvas(opts?: {
    reloadMedia?: boolean;
  }): Promise<LineageSessionSnapshot> {
    hasLoadedOnce = true;
    const seq = ++loadSeq;
    emit({ ...snapshot, viewScope, wufuRootPersonId, isPending: true });
    try {
      const graph = await fetchCurrentGraph();
      if (seq !== loadSeq || disposed) return snapshot;
      // ADR-0092：先立刻推送画布图谱数据实现首绘，避免被选中人物详情网络往返阻塞首屏
      const paintedSnapshot = setGraphState(
        graph,
        false,
        snapshot.focusedDetail.detailError,
        snapshot.focusedDetail,
      );
      if (!selectedPersonId) {
        return paintedSnapshot;
      }
      // 随后回填当前选中人物的完整详情（events/names/attributes），避免图重载后被摘要 DTO 覆盖
      const {
        graph: hydratedGraph,
        detailError,
        focusedDetail,
      } = await mergeSelectedDetailIfPresent(graph, opts);
      if (seq !== loadSeq || disposed) return snapshot;
      return setGraphState(hydratedGraph, false, detailError, focusedDetail);
    } catch (err) {
      if (seq === loadSeq && !disposed) {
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

  async function setViewScope(
    nextScope: LineageViewScope,
  ): Promise<LineageSessionSnapshot> {
    userOverrodeScope = true;
    const resolved: LineageViewScope =
      nextScope === 'wufu' && wufuRootPersonId ? 'wufu' : 'full';
    if (resolved === viewScope && hasLoadedOnce) {
      return snapshot;
    }
    viewScope = resolved;
    // ADR-0092：五服/全谱共享同一份 `/graph` 内存图谱，视角切换纯本地 0ms 完成，不重拉网络
    emit({ ...snapshot, viewScope, wufuRootPersonId });
    if (!hasLoadedOnce) {
      return loadCanvas();
    }
    return snapshot;
  }

  function syncWufuRoot(nextRootPersonId: string | null): void {
    const normalized = nextRootPersonId ?? null;
    if (normalized === wufuRootPersonId) return;
    wufuRootPersonId = normalized;
    const nextScope: LineageViewScope = !normalized
      ? 'full'
      : userOverrodeScope
        ? viewScope
        : 'wufu';
    viewScope = nextScope;
    // ADR-0092：绑定态异步就绪后仅原地更新视角预设，彻底消除「先全谱、再五服」双请求
    emit({ ...snapshot, viewScope, wufuRootPersonId });
  }

  async function refresh(): Promise<LineageSessionSnapshot> {
    clearError();
    await options.onRefresh?.();
    return loadCanvas({ reloadMedia: true });
  }

  /** Local portrait sync (ADR-0041 §4): patches avatarKey/avatarAssetId without PUT /aggregate or /graph reload. */
  function patchPersonAvatar(
    personId: string,
    avatar: DerivedPersonAvatarDto,
    nextMediaItems?: PersonMediaLinkItem[],
  ): void {
    const nextGraph = snapshot.graph
      ? patchPersonAvatarInGraph(snapshot.graph, personId, avatar)
      : null;
    const isFocused = snapshot.focusedDetail.personId === personId;
    const nextFocusedDetail: FocusedPersonDetailSnapshot = isFocused
      ? {
          ...snapshot.focusedDetail,
          person: snapshot.focusedDetail.person
            ? {
                ...snapshot.focusedDetail.person,
                avatarKey: avatar.avatarKey,
                avatarAssetId: avatar.avatarAssetId,
              }
            : null,
          ...(nextMediaItems !== undefined ? { mediaItems: nextMediaItems } : {}),
        }
      : snapshot.focusedDetail;
    if (nextGraph === snapshot.graph && nextFocusedDetail === snapshot.focusedDetail) {
      return;
    }
    emit({
      ...snapshot,
      ...(nextGraph
        ? { graph: nextGraph, persons: nextGraph.persons }
        : {}),
      focusedDetail: nextFocusedDetail,
    });
    void options.onMutated?.();
  }

  async function retryDetail(): Promise<PersonDto | null> {
    if (disposed || !snapshot.focusedDetail.personId) return null;
    return loadFocusedDetail(
      snapshot.focusedDetail.personId,
      snapshot.focusedDetail.person,
    );
  }

  async function retryMedia(): Promise<PersonMediaLinkItem[] | null> {
    if (disposed || !snapshot.focusedDetail.personId) return null;
    return loadFocusedMedia(snapshot.focusedDetail.personId, focusContextSeq);
  }

  async function uploadGalleryImage(
    file: File,
  ): Promise<
    | { item: PersonMediaLinkItem; error: null }
    | { item: null; error: string }
  > {
    const reqPersonId = snapshot.focusedDetail.personId;
    if (disposed || !reqPersonId) {
      return { item: null, error: '未选中人物' };
    }
    const reqContextSeq = focusContextSeq;
    clearDetailActionError();
    try {
      const { entry, nextMediaItems } = await uploadPersonGalleryImage(
        mediaTransport,
        options.projectId,
        reqPersonId,
        snapshot.focusedDetail.mediaItems,
        file,
      );
      if (disposed || reqContextSeq !== focusContextSeq) {
        return { item: null, error: '当前人物已切换' };
      }
      emit({
        ...snapshot,
        focusedDetail: {
          ...snapshot.focusedDetail,
          mediaStatus: 'ready',
          mediaError: null,
          mediaItems: nextMediaItems,
        },
      });
      return { item: entry, error: null };
    } catch (err) {
      const msg = errorMessage(err);
      if (!disposed && reqContextSeq === focusContextSeq) {
        emit({
          ...snapshot,
          focusedDetail: { ...snapshot.focusedDetail, actionError: msg },
        });
      }
      return { item: null, error: msg };
    }
  }

  async function uploadAndSetAvatar(
    blob: Blob,
    contentType: string,
  ): Promise<DerivedPersonAvatarDto | null> {
    const reqPersonId = snapshot.focusedDetail.personId;
    if (disposed || !reqPersonId) return null;
    const reqContextSeq = focusContextSeq;
    clearDetailActionError();
    try {
      const { derivedAvatar, nextMediaItems } = await uploadAndSetPersonAvatar(
        mediaTransport,
        options.projectId,
        reqPersonId,
        snapshot.focusedDetail.mediaItems,
        blob,
        contentType,
      );
      if (disposed || reqContextSeq !== focusContextSeq) return null;
      patchPersonAvatar(reqPersonId, derivedAvatar, nextMediaItems);
      return derivedAvatar;
    } catch (err) {
      if (!disposed && reqContextSeq === focusContextSeq) {
        emit({
          ...snapshot,
          focusedDetail: {
            ...snapshot.focusedDetail,
            actionError: errorMessage(err),
          },
        });
      }
      return null;
    }
  }

  async function setGalleryItemAsAvatar(
    item: PersonMediaLinkItem,
  ): Promise<DerivedPersonAvatarDto | null> {
    const reqPersonId = snapshot.focusedDetail.personId;
    if (disposed || !reqPersonId) return null;
    const reqContextSeq = focusContextSeq;
    clearDetailActionError();
    try {
      const { derivedAvatar, nextMediaItems } =
        await setPersonGalleryItemAsAvatar(
          mediaTransport,
          options.projectId,
          reqPersonId,
          snapshot.focusedDetail.mediaItems,
          item,
        );
      if (disposed || reqContextSeq !== focusContextSeq) return null;
      patchPersonAvatar(reqPersonId, derivedAvatar, nextMediaItems);
      return derivedAvatar;
    } catch (err) {
      if (!disposed && reqContextSeq === focusContextSeq) {
        emit({
          ...snapshot,
          focusedDetail: {
            ...snapshot.focusedDetail,
            actionError: errorMessage(err),
          },
        });
      }
      return null;
    }
  }

  async function deleteMediaLink(
    linkId: string,
  ): Promise<{ ok: boolean; avatar: DerivedPersonAvatarDto | null }> {
    const reqPersonId = snapshot.focusedDetail.personId;
    if (disposed || !reqPersonId) return { ok: false, avatar: null };
    const reqContextSeq = focusContextSeq;
    clearDetailActionError();
    try {
      const { nextMediaItems, derivedAvatar } = await deletePersonMediaLink(
        mediaTransport,
        options.projectId,
        snapshot.focusedDetail.mediaItems,
        linkId,
      );
      if (disposed || reqContextSeq !== focusContextSeq) {
        return { ok: false, avatar: null };
      }
      if (derivedAvatar) {
        patchPersonAvatar(reqPersonId, derivedAvatar, nextMediaItems);
        return { ok: true, avatar: derivedAvatar };
      }
      emit({
        ...snapshot,
        focusedDetail: {
          ...snapshot.focusedDetail,
          mediaItems: nextMediaItems,
        },
      });
      return { ok: true, avatar: null };
    } catch (err) {
      if (!disposed && reqContextSeq === focusContextSeq) {
        emit({
          ...snapshot,
          focusedDetail: {
            ...snapshot.focusedDetail,
            actionError: errorMessage(err),
          },
        });
      }
      return { ok: false, avatar: null };
    }
  }

  async function removeActiveAvatar(): Promise<DerivedPersonAvatarDto | null> {
    const reqPersonId = snapshot.focusedDetail.personId;
    if (disposed || !reqPersonId) return null;
    const reqContextSeq = focusContextSeq;
    clearDetailActionError();
    try {
      const { derivedAvatar, nextMediaItems } = await removePersonActiveAvatar(
        mediaTransport,
        options.projectId,
        reqPersonId,
        snapshot.focusedDetail.mediaItems,
      );
      if (disposed || reqContextSeq !== focusContextSeq) return null;
      patchPersonAvatar(reqPersonId, derivedAvatar, nextMediaItems);
      return derivedAvatar;
    } catch (err) {
      if (!disposed && reqContextSeq === focusContextSeq) {
        emit({
          ...snapshot,
          focusedDetail: {
            ...snapshot.focusedDetail,
            actionError: errorMessage(err),
          },
        });
      }
      return null;
    }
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
            focusedDetail: syncFocusedDetailFromGraph(
              snapshot.focusedDetail,
              merged,
            ),
          });
        }
      } catch {
        // 最佳努力同步传记：不因次级同步冲突阻断主业务保存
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
          focusedDetail: syncFocusedDetailFromGraph(
            snapshot.focusedDetail,
            merged,
          ),
          detailError: null,
        });
      }
      if (relatedIds.length > 0) {
        await syncAutoBiographies(relatedIds);
      }
      return true;
    }, false);
  }

  function reorderPersonChildren(
    personId: string,
    childIds: string[],
  ): Promise<boolean> {
    if (!snapshot.graph || childIds.length < 2) return Promise.resolve(false);
    const reorderFn = transport.reorderPersonChildren;
    if (!reorderFn) return Promise.resolve(false);
    return runMutation(async () => {
      await reorderFn(options.projectId, personId, childIds);
      await loadCanvas();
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
        if (vitalEvents.length > 0) {
          await transport.updatePersonAggregate(
            options.projectId,
            created.person.id,
            {
              version: created.person.version,
              events: { create: vitalEvents },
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
      setGraphState(nextGraph, snapshot.isPending, snapshot.detailError);
    },
    setSelectedPersonId,
    setViewScope,
    syncWufuRoot,
    hydrateSelectedPerson,
    patchPersonAvatar,
    clearError,
    clearDetailActionError,
    retryDetail,
    retryMedia,
    uploadGalleryImage,
    uploadAndSetAvatar,
    setGalleryItemAsAvatar,
    deleteMediaLink,
    removeActiveAvatar,
    resolveMediaUrl: (key: string) =>
      resolvePersonMediaUrl(options.projectId, key),
    reactivate() {
      disposed = false;
    },
    dispose() {
      disposed = true;
      loadSeq += 1;
      focusContextSeq += 1;
      detailSeq += 1;
      mediaSeq += 1;
    },
    loadCanvas,
    refresh,
    updatePersonAggregate,
    reorderPersonChildren,
    reparentPerson,
    addRelative,
    addPersonDirectly,
    deletePerson,
    searchLineagePersons(query: string): PersonDto[] {
      const trimmed = query.trim().toLowerCase();
      if (!trimmed) return [];
      const matches: PersonDto[] = [];
      for (const person of snapshot.persons) {
        const candidates = [
          person.displayName,
          person.surname,
          person.generationWord,
          person.relationTitle,
          ...(person.names?.map((n) => n.value) ?? []),
        ];
        if (
          candidates.some(
            (val) => typeof val === 'string' && val.toLowerCase().includes(trimmed),
          )
        ) {
          matches.push(person);
          if (matches.length >= 30) break;
        }
      }
      return matches;
    },
    async searchPersonsRemote(
      query: string,
      limit = 20,
    ): Promise<PersonDto[]> {
      const trimmed = query.trim();
      if (!trimmed) return [];
      if (transport.searchPersonsRemote) {
        const page = await transport.searchPersonsRemote(options.projectId, {
          lineageId: options.lineage.id,
          q: trimmed,
          limit,
        });
        return page.persons;
      }
      return snapshot.persons
        .filter((person) => {
          const lower = trimmed.toLowerCase();
          return [
            person.displayName,
            person.surname,
            person.generationWord,
            person.relationTitle,
            ...(person.names?.map((n) => n.value) ?? []),
          ].some(
            (val) => typeof val === 'string' && val.toLowerCase().includes(lower),
          );
        })
        .slice(0, limit);
    },
  };
}
