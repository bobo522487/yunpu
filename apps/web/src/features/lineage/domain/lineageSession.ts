import type { LineageGraphPayload, PersonDto } from '../api';
import { createLineageDetailController } from './lineageDetailController';
import { buildLineageGraphIndex } from './lineageGraphIndex';
import { createLineageMutationActions } from './lineageMutationActions';
import {
  EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT,
  EMPTY_LINEAGE_GRAPH_INDEX,
  EMPTY_LINEAGE_SESSION_SNAPSHOT,
  httpLineageTransport,
  normalizeId,
  resolveSelectedPerson,
  syncFocusedDetailFromGraph,
  type CreateLineageSessionOptions,
  type FocusedPersonDetailSnapshot,
  type LineageSessionHost,
  type LineageSessionSnapshot,
  type LineageTransportPort,
  type LineageViewScope,
  type PersonAggregateMutation,
  type PersonDetailLoadStatus,
} from './lineageSessionTypes';

export {
  EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT,
  EMPTY_LINEAGE_GRAPH_INDEX,
  EMPTY_LINEAGE_SESSION_SNAPSHOT,
  httpLineageTransport,
  type CreateLineageSessionOptions,
  type FocusedPersonDetailSnapshot,
  type LineageSessionSnapshot,
  type LineageTransportPort,
  type LineageViewScope,
  type PersonAggregateMutation,
  type PersonDetailLoadStatus,
};

export type LineageSession = ReturnType<typeof createLineageSession>;

function matchesPersonQuery(person: PersonDto, lowerQuery: string): boolean {
  const candidates = [
    person.displayName,
    person.surname,
    person.generationWord,
    person.relationTitle,
    ...(person.names?.map((n) => n.value) ?? []),
  ];
  return candidates.some(
    (val) => typeof val === 'string' && val.toLowerCase().includes(lowerQuery),
  );
}

export function createLineageSession(options: CreateLineageSessionOptions) {
  const transport = options.transport ?? httpLineageTransport;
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

  const host: LineageSessionHost = {
    projectId: options.projectId,
    lineageId: options.lineage.id,
    transport,
    getSnapshot: () => snapshot,
    emit,
    isDisposed: () => disposed,
    getClanSurname: () => clanSurname,
    getSelectedPersonId: () => selectedPersonId,
    setSelectedPersonIdValue: (nextId) => {
      selectedPersonId = nextId;
    },
    loadCanvas,
    onMutated: options.onMutated,
  };

  const detailController = createLineageDetailController(host);
  const mutationActions = createLineageMutationActions(host);

  async function loadCanvas(opts?: {
    reloadMedia?: boolean;
  }): Promise<LineageSessionSnapshot> {
    hasLoadedOnce = true;
    const seq = ++loadSeq;
    emit({ ...snapshot, viewScope, wufuRootPersonId, isPending: true });
    try {
      // ADR-0092：无论五服视角还是全谱视角，统一只请求单一轻量全量 `/graph`
      const graph = await transport.fetchGraph(
        options.projectId,
        options.lineage.id,
      );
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
      } = await detailController.mergeSelectedDetailIfPresent(graph, opts);
      if (seq !== loadSeq || disposed) return snapshot;
      return setGraphState(hydratedGraph, false, detailError, focusedDetail);
    } catch (err) {
      if (seq === loadSeq && !disposed) {
        mutationActions.recordError(err, { isPending: false });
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
    mutationActions.clearError();
    await options.onRefresh?.();
    return loadCanvas({ reloadMedia: true });
  }

  function searchLineagePersons(query: string): PersonDto[] {
    const lower = query.trim().toLowerCase();
    if (!lower) return [];
    const matches: PersonDto[] = [];
    for (const person of snapshot.persons) {
      if (matchesPersonQuery(person, lower)) {
        matches.push(person);
        if (matches.length >= 30) break;
      }
    }
    return matches;
  }

  async function searchPersonsRemote(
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
    const lower = trimmed.toLowerCase();
    return snapshot.persons
      .filter((person) => matchesPersonQuery(person, lower))
      .slice(0, limit);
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
    setSelectedPersonId(rawPersonId: string | null) {
      detailController.setSelectedPersonId(rawPersonId, hasLoadedOnce);
    },
    setViewScope,
    syncWufuRoot,
    hydrateSelectedPerson: detailController.hydrateSelectedPerson,
    patchPersonAvatar: detailController.patchPersonAvatar,
    clearError: mutationActions.clearError,
    clearDetailActionError: detailController.clearDetailActionError,
    retryDetail: detailController.retryDetail,
    retryMedia: detailController.retryMedia,
    uploadGalleryImage: detailController.uploadGalleryImage,
    uploadAndSetAvatar: detailController.uploadAndSetAvatar,
    setGalleryItemAsAvatar: detailController.setGalleryItemAsAvatar,
    deleteMediaLink: detailController.deleteMediaLink,
    removeActiveAvatar: detailController.removeActiveAvatar,
    resolveMediaUrl: detailController.resolveMediaUrl,
    reactivate() {
      disposed = false;
    },
    dispose() {
      disposed = true;
      loadSeq += 1;
      detailController.dispose();
    },
    loadCanvas,
    refresh,
    updatePersonAggregate: mutationActions.updatePersonAggregate,
    reorderPersonChildren: mutationActions.reorderPersonChildren,
    reparentPerson: mutationActions.reparentPerson,
    addRelative: mutationActions.addRelative,
    addPersonDirectly: mutationActions.addPersonDirectly,
    deletePerson: mutationActions.deletePerson,
    searchLineagePersons,
    searchPersonsRemote,
  };
}
