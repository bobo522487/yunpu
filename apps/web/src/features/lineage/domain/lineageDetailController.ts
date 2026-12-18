import { errorMessage } from '../../../lib/api';
import type {
  DerivedPersonAvatarDto,
  LineageGraphPayload,
  PersonDto,
  PersonMediaLinkItem,
} from '../api';
import {
  mergePersonDetailIntoGraph,
  patchPersonAvatarInGraph,
} from './lineageDtoAdapters';
import { buildLineageGraphIndex } from './lineageGraphIndex';
import {
  buildMergedPersonAvatarState,
  EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT,
  normalizeId,
  type FocusedPersonDetailSnapshot,
  type LineageSessionHost,
} from './lineageSessionTypes';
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

/**
 * 选中人物详情水合与媒体子控制器：
 * 统一维护 `focusContextSeq` / `detailSeq` / `mediaSeq` 防竞态，管理按需详情拉取、重试与头像/相册写动作。
 */
export function createLineageDetailController(host: LineageSessionHost) {
  const mediaTransport: PersonMediaTransportPort = {
    fetchPersonMediaLinks:
      host.transport.fetchPersonMediaLinks ?? (async () => ({ items: [] })),
    uploadMedia:
      host.transport.uploadMedia ?? httpPersonMediaTransport.uploadMedia,
    createMediaLink:
      host.transport.createMediaLink ??
      httpPersonMediaTransport.createMediaLink,
    deleteMediaLink:
      host.transport.deleteMediaLink ??
      httpPersonMediaTransport.deleteMediaLink,
  };

  let focusContextSeq = 0;
  let detailSeq = 0;
  let mediaSeq = 0;

  function bumpAllSeqs(): void {
    focusContextSeq += 1;
    detailSeq += 1;
    mediaSeq += 1;
  }

  function clearDetailActionError(): void {
    const snapshot = host.getSnapshot();
    if (snapshot.focusedDetail.actionError === null) return;
    host.emit({
      ...snapshot,
      focusedDetail: {
        ...snapshot.focusedDetail,
        actionError: null,
      },
    });
  }

  function resetFocusedDetail(): void {
    bumpAllSeqs();
    const snapshot = host.getSnapshot();
    if (
      snapshot.selectedPersonId === null &&
      snapshot.focusedDetail.personId === null &&
      !snapshot.detailError &&
      !snapshot.isDetailFetching
    ) {
      return;
    }
    host.emit({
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
    bumpAllSeqs();
    const snapshot = host.getSnapshot();
    host.emit({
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
        mediaStatus: host.transport.fetchPersonMediaLinks ? 'loading' : 'ready',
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
    if (!host.transport.fetchPersonMediaLinks) {
      if (!host.isDisposed() && expectedContextSeq === focusContextSeq) {
        const snapshot = host.getSnapshot();
        host.emit({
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
    const current = host.getSnapshot();
    host.emit({
      ...current,
      focusedDetail: {
        ...current.focusedDetail,
        mediaStatus: 'loading',
        mediaError: null,
      },
    });
    try {
      const { items } = await mediaTransport.fetchPersonMediaLinks(
        host.projectId,
        personId,
      );
      if (
        host.isDisposed() ||
        expectedContextSeq !== focusContextSeq ||
        reqMediaSeq !== mediaSeq
      ) {
        return null;
      }
      const nextItems = items ?? [];
      const latest = host.getSnapshot();
      host.emit({
        ...latest,
        focusedDetail: {
          ...latest.focusedDetail,
          mediaStatus: 'ready',
          mediaError: null,
          mediaItems: nextItems,
        },
      });
      return nextItems;
    } catch (err) {
      if (
        host.isDisposed() ||
        expectedContextSeq !== focusContextSeq ||
        reqMediaSeq !== mediaSeq
      ) {
        return null;
      }
      const latest = host.getSnapshot();
      host.emit({
        ...latest,
        focusedDetail: {
          ...latest.focusedDetail,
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

    const current = host.getSnapshot();
    host.emit({
      ...current,
      isDetailFetching: true,
      detailError: null,
      focusedDetail: {
        ...current.focusedDetail,
        personId,
        person: current.focusedDetail.person ?? summaryFallback,
        detailStatus: 'loading',
        detailError: null,
      },
    });

    try {
      const { person } = await host.transport.fetchPersonDetail(
        host.projectId,
        personId,
      );
      if (
        host.isDisposed() ||
        reqContextSeq !== focusContextSeq ||
        reqDetailSeq !== detailSeq
      ) {
        return null;
      }
      const latest = host.getSnapshot();
      const nextPerson: PersonDto = {
        ...person,
        attributes: person.attributes ?? [],
      };
      const nextFocusedDetail: FocusedPersonDetailSnapshot = {
        ...latest.focusedDetail,
        personId,
        person: nextPerson,
        isDetailHydrated: true,
        detailStatus: 'ready',
        detailError: null,
        attributes: nextPerson.attributes ?? [],
      };
      if (mergeIntoGraph && latest.graph) {
        const merged = mergePersonDetailIntoGraph(latest.graph, nextPerson);
        const graphIndex = buildLineageGraphIndex(merged);
        host.emit({
          ...latest,
          graph: merged,
          graphIndex,
          persons: merged.persons,
          focusedDetail: nextFocusedDetail,
          isDetailFetching: false,
          detailError: null,
        });
      } else {
        host.emit({
          ...latest,
          focusedDetail: nextFocusedDetail,
          isDetailFetching: false,
          detailError: null,
        });
      }
      return nextPerson;
    } catch (err) {
      if (
        host.isDisposed() ||
        reqContextSeq !== focusContextSeq ||
        reqDetailSeq !== detailSeq
      ) {
        return null;
      }
      const errMsg = errorMessage(err);
      const latest = host.getSnapshot();
      host.emit({
        ...latest,
        isDetailFetching: false,
        detailError: errMsg,
        focusedDetail: {
          ...latest.focusedDetail,
          person: latest.focusedDetail.person ?? summaryFallback,
          detailStatus: 'error',
          detailError: errMsg,
        },
      });
      return null;
    }
  }

  function setSelectedPersonId(
    rawPersonId: string | null,
    hasLoadedOnce: boolean,
  ): void {
    if (host.isDisposed()) return;
    const personId = normalizeId(rawPersonId);
    if (!personId) {
      host.setSelectedPersonIdValue(null);
      resetFocusedDetail();
      return;
    }

    const current = host.getSnapshot();
    if (
      personId === host.getSelectedPersonId() &&
      (current.focusedDetail.personId === personId || !hasLoadedOnce)
    ) {
      const summary =
        current.graph?.persons.find((p) => p.id === personId) ?? null;
      if (
        !current.focusedDetail.isDetailHydrated &&
        summary &&
        summary !== current.focusedDetail.person &&
        current.focusedDetail.personId === personId
      ) {
        host.emit({
          ...current,
          focusedDetail: { ...current.focusedDetail, person: summary },
        });
      }
      return;
    }

    host.setSelectedPersonIdValue(personId);
    if (!hasLoadedOnce) {
      host.emit({ ...current, selectedPersonId: personId });
      return;
    }

    const summary =
      current.graph?.persons.find((p) => p.id === personId) ?? null;
    if (current.graph && !summary) {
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
    if (host.isDisposed()) return;
    const personId = normalizeId(rawPersonId);
    if (!personId) {
      host.setSelectedPersonIdValue(null);
      resetFocusedDetail();
      return;
    }
    host.setSelectedPersonIdValue(personId);
    const snapshot = host.getSnapshot();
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
    const targetId = host.getSelectedPersonId();
    if (!targetId) {
      return {
        graph,
        detailError: null,
        focusedDetail: { ...EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT },
      };
    }
    const summary = graph.persons.find((p) => p.id === targetId);
    if (!summary) {
      bumpAllSeqs();
      return {
        graph,
        detailError: null,
        focusedDetail: { ...EMPTY_FOCUSED_PERSON_DETAIL_SNAPSHOT },
      };
    }

    const snapshot = host.getSnapshot();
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
    const latest = host.getSnapshot();
    const mergedGraph = hydrated
      ? mergePersonDetailIntoGraph(graph, hydrated)
      : graph;
    return {
      graph: mergedGraph,
      detailError: latest.focusedDetail.detailError,
      focusedDetail: latest.focusedDetail,
    };
  }

  /** Local portrait sync (ADR-0041 §4): patches avatarKey/avatarAssetId without PUT /aggregate or /graph reload. */
  function patchPersonAvatar(
    personId: string,
    avatar: DerivedPersonAvatarDto,
    nextMediaItems?: PersonMediaLinkItem[],
  ): void {
    const snapshot = host.getSnapshot();
    const nextGraph = snapshot.graph
      ? patchPersonAvatarInGraph(snapshot.graph, personId, avatar)
      : null;
    const nextFocusedDetail = buildMergedPersonAvatarState(
      snapshot,
      personId,
      avatar,
      nextMediaItems,
    );
    if (
      nextGraph === snapshot.graph &&
      nextFocusedDetail === snapshot.focusedDetail
    ) {
      return;
    }
    host.emit({
      ...snapshot,
      ...(nextGraph
        ? { graph: nextGraph, persons: nextGraph.persons }
        : {}),
      focusedDetail: nextFocusedDetail,
    });
    void host.onMutated?.();
  }

  async function retryDetail(): Promise<PersonDto | null> {
    const snapshot = host.getSnapshot();
    if (host.isDisposed() || !snapshot.focusedDetail.personId) return null;
    return loadFocusedDetail(
      snapshot.focusedDetail.personId,
      snapshot.focusedDetail.person,
    );
  }

  async function retryMedia(): Promise<PersonMediaLinkItem[] | null> {
    const snapshot = host.getSnapshot();
    if (host.isDisposed() || !snapshot.focusedDetail.personId) return null;
    return loadFocusedMedia(snapshot.focusedDetail.personId, focusContextSeq);
  }

  async function runFocusedMediaAction<R, T>(opts: {
    request: (
      personId: string,
      currentMediaItems: PersonMediaLinkItem[],
    ) => Promise<R>;
    onSuccess: (result: R, reqPersonId: string) => T;
    onUnfocused: () => T;
    onStale: () => T;
    onError: (msg: string) => T;
  }): Promise<T> {
    const snapshot = host.getSnapshot();
    const reqPersonId = snapshot.focusedDetail.personId;
    if (host.isDisposed() || !reqPersonId) {
      return opts.onUnfocused();
    }
    const reqContextSeq = focusContextSeq;
    clearDetailActionError();
    try {
      const result = await opts.request(
        reqPersonId,
        snapshot.focusedDetail.mediaItems,
      );
      if (host.isDisposed() || reqContextSeq !== focusContextSeq) {
        return opts.onStale();
      }
      return opts.onSuccess(result, reqPersonId);
    } catch (err) {
      const msg = errorMessage(err);
      if (!host.isDisposed() && reqContextSeq === focusContextSeq) {
        const latest = host.getSnapshot();
        host.emit({
          ...latest,
          focusedDetail: { ...latest.focusedDetail, actionError: msg },
        });
      }
      return opts.onError(msg);
    }
  }

  function runFocusedAvatarAction(
    request: (
      reqPersonId: string,
      currentMediaItems: PersonMediaLinkItem[],
    ) => Promise<{
      derivedAvatar: DerivedPersonAvatarDto;
      nextMediaItems: PersonMediaLinkItem[];
    }>,
  ): Promise<DerivedPersonAvatarDto | null> {
    return runFocusedMediaAction({
      request,
      onSuccess: ({ derivedAvatar, nextMediaItems }, reqPersonId) => {
        patchPersonAvatar(reqPersonId, derivedAvatar, nextMediaItems);
        return derivedAvatar;
      },
      onUnfocused: () => null,
      onStale: () => null,
      onError: () => null,
    });
  }

  async function uploadGalleryImage(
    file: File,
  ): Promise<
    | { item: PersonMediaLinkItem; error: null }
    | { item: null; error: string }
  > {
    return runFocusedMediaAction<
      Awaited<ReturnType<typeof uploadPersonGalleryImage>>,
      | { item: PersonMediaLinkItem; error: null }
      | { item: null; error: string }
    >({
      request: (reqPersonId, currentMediaItems) =>
        uploadPersonGalleryImage(
          mediaTransport,
          host.projectId,
          reqPersonId,
          currentMediaItems,
          file,
        ),
      onSuccess: ({ entry, nextMediaItems }) => {
        const latest = host.getSnapshot();
        host.emit({
          ...latest,
          focusedDetail: {
            ...latest.focusedDetail,
            mediaStatus: 'ready',
            mediaError: null,
            mediaItems: nextMediaItems,
          },
        });
        return { item: entry, error: null };
      },
      onUnfocused: () => ({ item: null, error: '未选中人物' }),
      onStale: () => ({ item: null, error: '当前人物已切换' }),
      onError: (msg) => ({ item: null, error: msg }),
    });
  }

  function uploadAndSetAvatar(
    blob: Blob,
    contentType: string,
  ): Promise<DerivedPersonAvatarDto | null> {
    return runFocusedAvatarAction((reqPersonId, currentMediaItems) =>
      uploadAndSetPersonAvatar(
        mediaTransport,
        host.projectId,
        reqPersonId,
        currentMediaItems,
        blob,
        contentType,
      ),
    );
  }

  function setGalleryItemAsAvatar(
    item: PersonMediaLinkItem,
  ): Promise<DerivedPersonAvatarDto | null> {
    return runFocusedAvatarAction((reqPersonId, currentMediaItems) =>
      setPersonGalleryItemAsAvatar(
        mediaTransport,
        host.projectId,
        reqPersonId,
        currentMediaItems,
        item,
      ),
    );
  }

  function deleteMediaLink(
    linkId: string,
  ): Promise<{ ok: boolean; avatar: DerivedPersonAvatarDto | null }> {
    return runFocusedMediaAction<
      Awaited<ReturnType<typeof deletePersonMediaLink>>,
      { ok: boolean; avatar: DerivedPersonAvatarDto | null }
    >({
      request: (_reqPersonId, currentMediaItems) =>
        deletePersonMediaLink(
          mediaTransport,
          host.projectId,
          currentMediaItems,
          linkId,
        ),
      onSuccess: ({ nextMediaItems, derivedAvatar }, reqPersonId) => {
        if (derivedAvatar) {
          patchPersonAvatar(reqPersonId, derivedAvatar, nextMediaItems);
          return { ok: true, avatar: derivedAvatar };
        }
        const latest = host.getSnapshot();
        host.emit({
          ...latest,
          focusedDetail: {
            ...latest.focusedDetail,
            mediaItems: nextMediaItems,
          },
        });
        return { ok: true, avatar: null };
      },
      onUnfocused: () => ({ ok: false, avatar: null }),
      onStale: () => ({ ok: false, avatar: null }),
      onError: () => ({ ok: false, avatar: null }),
    });
  }

  function removeActiveAvatar(): Promise<DerivedPersonAvatarDto | null> {
    return runFocusedAvatarAction((reqPersonId, currentMediaItems) =>
      removePersonActiveAvatar(
        mediaTransport,
        host.projectId,
        reqPersonId,
        currentMediaItems,
      ),
    );
  }

  return {
    clearDetailActionError,
    resetFocusedDetail,
    setSelectedPersonId,
    hydrateSelectedPerson,
    mergeSelectedDetailIfPresent,
    patchPersonAvatar,
    retryDetail,
    retryMedia,
    uploadGalleryImage,
    uploadAndSetAvatar,
    setGalleryItemAsAvatar,
    deleteMediaLink,
    removeActiveAvatar,
    resolveMediaUrl: (key: string) =>
      resolvePersonMediaUrl(host.projectId, key),
    dispose: bumpAllSeqs,
  };
}
