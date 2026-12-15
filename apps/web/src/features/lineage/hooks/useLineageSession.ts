import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CreatePersonInput } from '@yunpu/shared';
import {
  fetchLineageGraph,
  type DerivedPersonAvatarDto,
  type LineageDto,
  type LineageGraphPayload,
  type PersonDto,
} from '../api';
import type {
  AddRelativeContext,
  AddRelativeSubmitPayload,
} from '../domain/addRelativeForm';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { PersonDetailSession } from '../domain/personDetail';
import {
  createLineageSession,
  EMPTY_LINEAGE_SESSION_SNAPSHOT,
  httpLineageTransport,
  type LineageSessionSnapshot,
  type LineageTransportPort,
  type LineageViewScope,
  type PersonAggregateMutation,
} from '../domain/lineageSession';
import { invalidateLineageGraph, lineageKeys } from '../queries';

export interface UseLineageSessionParams {
  projectId: string;
  lineage: LineageDto | null;
  clanSurname: string;
  selectedPersonId: string | null;
  personDetail?: PersonDetailSession | null;
  wufuRootPersonId?: string | null;
}

export interface UseLineageSessionResult {
  graphData: LineageGraphPayload | undefined;
  graphIndex: LineageGraphIndex;
  persons: PersonDto[];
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
 * viewScope/wufuRoot transitions and delegates all reads, remote search,
 * selected-person hydration, mutations, and VERSION_CONFLICT state to LineageSession.
 */
export function useLineageSession({
  projectId,
  lineage,
  clanSurname,
  selectedPersonId,
  personDetail = null,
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
      hydrateSelectedPerson: personDetail
        ? (personId, summaryPerson, opts) =>
            personDetail.hydrateFromCanvas(
              projectId,
              personId,
              summaryPerson,
              opts,
            )
        : undefined,
      onPersonUpdated: personDetail
        ? (updatedPerson, mergedGraph) => {
            const focusedId = personDetail.getSnapshot().personId;
            if (!focusedId) return;
            const latestFocused =
              focusedId === updatedPerson.id
                ? updatedPerson
                : mergedGraph.persons.find((p) => p.id === focusedId) ?? null;
            if (latestFocused) {
              personDetail.syncExternalPerson(latestFocused);
            }
          }
        : undefined,
    });
    // Recreate session only when switching project, lineage, queryClient, or detail module.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, lineage?.id, queryClient, personDetail]);

  useEffect(() => {
    if (!personDetail) return;
    if (!session) {
      personDetail.setCollaborators({});
      return;
    }
    personDetail.setCollaborators({
      onPersonSynced: (person) => {
        session.syncPersonDetail(person);
      },
      onAvatarChanged: (personId, avatar) => {
        session.patchPersonAvatar(personId, avatar);
      },
    });
    return () => {
      personDetail.setCollaborators({});
    };
  }, [session, personDetail]);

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
    if (!session) return;
    void session.loadCanvas();
  }, [session]);

  useEffect(() => {
    session?.setSelectedPersonId(selectedPersonId);
  }, [session, selectedPersonId]);

  const snapshot: LineageSessionSnapshot = useSyncExternalStore(
    session ? session.subscribe : NOOP_SUBSCRIBE,
    () => (session ? session.getSnapshot() : EMPTY_LINEAGE_SESSION_SNAPSHOT),
    () => EMPTY_LINEAGE_SESSION_SNAPSHOT,
  );

  return {
    graphData: snapshot.graph ?? undefined,
    graphIndex: snapshot.graphIndex,
    persons: snapshot.persons,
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
      return session.deletePerson(personId);
    },
  };
}
