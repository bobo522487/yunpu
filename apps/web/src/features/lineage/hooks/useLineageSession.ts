import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CreatePersonInput } from '@yunpu/shared';
import {
  fetchLineageGraph,
  type DerivedPersonAvatarDto,
  type LineageDto,
  type LineageGraphPayload,
  type PersonDto,
  type PersonMediaLinkItem,
} from '../api';
import type {
  AddRelativeContext,
  AddRelativeSubmitPayload,
} from '../domain/addRelativeForm';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import {
  createLineageSession,
  EMPTY_LINEAGE_SESSION_SNAPSHOT,
  httpLineageTransport,
  type FocusedPersonDetailSnapshot,
  type LineageSessionSnapshot,
  type LineageTransportPort,
  type LineageViewScope,
  type PersonAggregateMutation,
} from '../domain/lineageSession';
import { invalidateBooksList } from '../../books/queries';
import { invalidateLineageGraph, lineageKeys } from '../queries';

export interface LineageFocusedPersonDetail extends FocusedPersonDetailSnapshot {
  clearActionError: () => void;
  retryDetail: () => Promise<PersonDto | null>;
  retryMedia: () => Promise<PersonMediaLinkItem[] | null>;
  uploadGalleryImage: (
    file: File,
  ) => Promise<
    | { item: PersonMediaLinkItem; error: null }
    | { item: null; error: string }
  >;
  uploadAndSetAvatar: (
    blob: Blob,
    contentType: string,
  ) => Promise<DerivedPersonAvatarDto | null>;
  setGalleryItemAsAvatar: (
    item: PersonMediaLinkItem,
  ) => Promise<DerivedPersonAvatarDto | null>;
  deleteMediaLink: (
    linkId: string,
  ) => Promise<{ ok: boolean; avatar: DerivedPersonAvatarDto | null }>;
  removeActiveAvatar: () => Promise<DerivedPersonAvatarDto | null>;
  resolveMediaUrl: (key: string) => string | undefined;
}

export interface UseLineageSessionParams {
  projectId: string;
  lineage: LineageDto | null;
  clanSurname: string;
  selectedPersonId: string | null;
  wufuRootPersonId?: string | null;
}

export interface UseLineageSessionResult {
  graphData: LineageGraphPayload | undefined;
  graphIndex: LineageGraphIndex;
  persons: PersonDto[];
  selectedPerson: PersonDto | null;
  focusedDetail: LineageFocusedPersonDetail;
  viewScope: LineageViewScope;
  isPending: boolean;
  isDetailFetching: boolean;
  detailError: string | null;
  mutationError: string | null;
  isVersionConflict: boolean;
  clearError: () => void;
  refresh: () => Promise<void>;
  setViewScope: (nextScope: LineageViewScope) => Promise<void>;
  searchLineagePersons: (query: string) => PersonDto[];
  searchPersonsRemote: (query: string, limit?: number) => Promise<PersonDto[]>;
  patchPersonAvatar: (personId: string, avatar: DerivedPersonAvatarDto) => void;
  updatePersonAggregate: (
    personId: string,
    mutation: PersonAggregateMutation,
  ) => Promise<boolean>;
  reorderPersonChildren: (
    personId: string,
    childIds: string[],
  ) => Promise<boolean>;
  reparentPerson: (
    childId: string,
    nextParentId: string | null,
    roleLabel?: string,
  ) => Promise<boolean>;
  addRelative: (
    context: AddRelativeContext,
    payload: AddRelativeSubmitPayload,
    options?: { selectCreated?: boolean },
  ) => Promise<{ selectId: string } | null>;
  addPersonDirectly: (initialData?: {
    surname?: string;
    givenName?: string;
    sex?: CreatePersonInput['sex'];
    isLiving?: boolean;
  }) => Promise<PersonDto | null>;
  deletePerson: (personId: string) => Promise<boolean>;
}

const NOOP_SUBSCRIBE = () => () => {};

/**
 * Thin React binding over LineageSession: keeps session identity stable across
 * viewScope/wufuRoot/selection transitions and exposes unified graph + focused-person
 * detail/media state via a single useSyncExternalStore subscription.
 */
export function useLineageSession({
  projectId,
  lineage,
  clanSurname,
  selectedPersonId,
  wufuRootPersonId = null,
}: UseLineageSessionParams): UseLineageSessionResult {
  const queryClient = useQueryClient();

  const session = useMemo(() => {
    if (!projectId || !lineage) return null;
    const transport: LineageTransportPort = {
      ...httpLineageTransport,
      fetchGraph: (projId, linId) =>
        queryClient.fetchQuery({
          queryKey: lineageKeys.graph(projId, linId),
          queryFn: () => fetchLineageGraph(projId, linId),
          staleTime: 60_000,
        }),
    };
    const invalidateGraph = () =>
      invalidateLineageGraph(queryClient, projectId, lineage.id);

    return createLineageSession({
      projectId,
      lineage,
      clanSurname,
      selectedPersonId,
      wufuRootPersonId,
      transport,
      onMutated: invalidateGraph,
      onRefresh: invalidateGraph,
    });
    // Recreate session only when switching project, lineage, or queryClient.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, lineage?.id, queryClient]);

  useEffect(() => {
    if (!session) return;
    session.reactivate();
    void session.loadCanvas();
    return () => {
      session.dispose();
    };
  }, [session]);

  useEffect(() => {
    session?.setClanSurname(clanSurname);
  }, [session, clanSurname]);

  useEffect(() => {
    session?.setStartGeneration(lineage?.startGeneration ?? 1);
  }, [session, lineage?.startGeneration]);

  useEffect(() => {
    session?.syncWufuRoot(wufuRootPersonId);
  }, [session, wufuRootPersonId]);

  useEffect(() => {
    session?.setSelectedPersonId(selectedPersonId);
  }, [session, selectedPersonId]);

  const snapshot: LineageSessionSnapshot = useSyncExternalStore(
    session ? session.subscribe : NOOP_SUBSCRIBE,
    () => (session ? session.getSnapshot() : EMPTY_LINEAGE_SESSION_SNAPSHOT),
    () => EMPTY_LINEAGE_SESSION_SNAPSHOT,
  );

  const focusedDetail: LineageFocusedPersonDetail = {
    ...snapshot.focusedDetail,
    clearActionError: () => session?.clearDetailActionError(),
    retryDetail: async () => (session ? session.retryDetail() : null),
    retryMedia: async () => (session ? session.retryMedia() : null),
    uploadGalleryImage: async (file) =>
      session
        ? session.uploadGalleryImage(file)
        : { item: null, error: '当前谱系未就绪' },
    uploadAndSetAvatar: async (blob, contentType) =>
      session ? session.uploadAndSetAvatar(blob, contentType) : null,
    setGalleryItemAsAvatar: async (item) =>
      session ? session.setGalleryItemAsAvatar(item) : null,
    deleteMediaLink: async (linkId) =>
      session
        ? session.deleteMediaLink(linkId)
        : { ok: false, avatar: null },
    removeActiveAvatar: async () =>
      session ? session.removeActiveAvatar() : null,
    resolveMediaUrl: (key) => session?.resolveMediaUrl(key),
  };

  return {
    graphData: snapshot.graph ?? undefined,
    graphIndex: snapshot.graphIndex,
    persons: snapshot.persons,
    selectedPerson: snapshot.selectedPerson,
    focusedDetail,
    viewScope: snapshot.viewScope,
    isPending: snapshot.isPending,
    isDetailFetching: snapshot.isDetailFetching,
    detailError: snapshot.detailError,
    mutationError: snapshot.mutationError,
    isVersionConflict: snapshot.isVersionConflict,
    clearError: () => session?.clearError(),
    refresh: async () => {
      if (!session) return;
      await session.refresh();
    },
    setViewScope: async (nextScope) => {
      if (!session) return;
      await session.setViewScope(nextScope);
    },
    searchLineagePersons: (query) =>
      session ? session.searchLineagePersons(query) : [],
    searchPersonsRemote: (query, limit) =>
      session ? session.searchPersonsRemote(query, limit) : Promise.resolve([]),
    patchPersonAvatar: (personId, avatar) => {
      session?.patchPersonAvatar(personId, avatar);
    },
    updatePersonAggregate: async (personId, mutation) => {
      if (!session) return false;
      return session.updatePersonAggregate(personId, mutation);
    },
    reorderPersonChildren: async (personId, childIds) => {
      if (!session) return false;
      return session.reorderPersonChildren(personId, childIds);
    },
    reparentPerson: async (childId, nextParentId, roleLabel) => {
      if (!session) return false;
      return session.reparentPerson(childId, nextParentId, roleLabel);
    },
    addRelative: async (context, payload, addOpts) => {
      if (!session) return null;
      return session.addRelative(context, payload, addOpts);
    },
    addPersonDirectly: async (initialData) => {
      if (!session) return null;
      return session.addPersonDirectly(initialData);
    },
    deletePerson: async (personId) => {
      if (!session) return false;
      const ok = await session.deletePerson(personId);
      if (ok && projectId) {
        void invalidateBooksList(queryClient, projectId);
      }
      return ok;
    },
  };
}
