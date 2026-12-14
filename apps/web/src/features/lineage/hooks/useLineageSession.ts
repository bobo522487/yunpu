import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CreatePersonInput } from '@yunpu/shared';
import {
  fetchLineageGraph,
  fetchSubgraph,
  type DerivedPersonAvatarDto,
  type LineageDto,
  type LineageGraphPayload,
  type PersonDto,
} from '../api';
import type { LineageViewScope } from '../canvas/components/CanvasToolbar';
import { subgraphToLineageGraphPayload } from '../domain/lineageDtoAdapters';
import type {
  AddRelativeContext,
  AddRelativeSubmitPayload,
} from '../domain/addRelativeForm';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { PersonDetailSession } from '../domain/personDetail';
import {
  createLineageSession,
  EMPTY_LINEAGE_GRAPH_INDEX,
  httpLineageTransport,
  type LineageSessionSnapshot,
  type LineageTransportPort,
  type PersonAggregateMutation,
} from '../domain/lineageSession';
import { invalidateLineageGraph, lineageKeys } from '../queries';

export interface UseLineageSessionParams {
  projectId: string;
  lineage: LineageDto | null;
  clanSurname: string;
  selectedPersonId: string | null;
  personDetail?: PersonDetailSession | null;
  viewScope?: LineageViewScope;
  wufuRootPersonId?: string | null;
}

export interface UseLineageSessionResult {
  graphData: LineageGraphPayload | undefined;
  graphIndex: LineageGraphIndex;
  persons: PersonDto[];
  isPending: boolean;
  isDetailFetching: boolean;
  detailError: string | null;
  mutationError: string | null;
  isVersionConflict: boolean;
  clearError: () => void;
  refresh: () => Promise<void>;
  searchLineagePersons: (query: string) => PersonDto[];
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

const EMPTY_SNAPSHOT: LineageSessionSnapshot = {
  graph: null,
  graphIndex: EMPTY_LINEAGE_GRAPH_INDEX,
  persons: [],
  isPending: false,
  isDetailFetching: false,
  detailError: null,
  mutationError: null,
  isVersionConflict: false,
};

const NOOP_SUBSCRIBE = () => () => {};

/**
 * Thin React binding over LineageSession: delegates all canvas/window reads,
 * selected-person hydration, mutations, and VERSION_CONFLICT state to LineageSession.
 */
export function useLineageSession({
  projectId,
  lineage,
  clanSurname,
  selectedPersonId,
  personDetail = null,
  viewScope = 'full',
  wufuRootPersonId = null,
}: UseLineageSessionParams): UseLineageSessionResult {
  const queryClient = useQueryClient();
  const lineageId = lineage?.id ?? '';

  const session = useMemo(() => {
    if (!projectId || !lineage) return null;
    const transport: LineageTransportPort =
      viewScope === 'wufu' && wufuRootPersonId
        ? {
            ...httpLineageTransport,
            fetchGraph: async (projId, linId) => {
              const sub = await fetchSubgraph(projId, {
                lineageId: linId,
                rootPersonId: wufuRootPersonId,
                mode: 'wufu',
                upDepth: 4,
                downDepth: 5,
                limit: 250,
              });
              return subgraphToLineageGraphPayload(lineage, sub);
            },
          }
        : {
            ...httpLineageTransport,
            fetchGraph: (projId, linId) =>
              queryClient.fetchQuery({
                queryKey: lineageKeys.graph(projId, linId),
                queryFn: () => fetchLineageGraph(projId, linId),
                staleTime: 60_000,
              }),
          };
    return createLineageSession({
      projectId,
      lineage,
      clanSurname,
      selectedPersonId,
      transport,
      onMutated: async () => {
        await invalidateLineageGraph(queryClient, projectId, lineage.id);
      },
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
    // Recreate session when switching project, lineage, view scope, wufu anchor, or detail module.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, lineage?.id, lineage?.startGeneration, queryClient, personDetail, viewScope, wufuRootPersonId]);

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
    if (!session) return;
    void session.loadCanvas();
  }, [session]);

  useEffect(() => {
    session?.setSelectedPersonId(selectedPersonId);
  }, [session, selectedPersonId]);

  const snapshot = useSyncExternalStore(
    session ? session.subscribe : NOOP_SUBSCRIBE,
    () => (session ? session.getSnapshot() : EMPTY_SNAPSHOT),
    () => EMPTY_SNAPSHOT,
  );

  return {
    graphData: snapshot.graph ?? undefined,
    graphIndex: snapshot.graphIndex,
    persons: snapshot.persons,
    isPending: snapshot.isPending,
    isDetailFetching: snapshot.isDetailFetching,
    detailError: snapshot.detailError,
    mutationError: snapshot.mutationError,
    isVersionConflict: snapshot.isVersionConflict,
    clearError: () => session?.clearError(),
    refresh: async () => {
      if (!session) return;
      await session.refresh();
      await invalidateLineageGraph(queryClient, projectId, lineageId);
    },
    searchLineagePersons: (query) =>
      session ? session.searchLineagePersons(query) : [],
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
