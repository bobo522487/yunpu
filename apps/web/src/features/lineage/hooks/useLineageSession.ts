import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CreatePersonInput } from '@yunpu/shared';
import type {
  DerivedPersonAvatarDto,
  LineageDto,
  LineageGraphPayload,
  PersonDto,
} from '../api';
import type {
  AddRelativeContext,
  AddRelativeSubmitPayload,
} from '../domain/addRelativeForm';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { PersonDetailSession } from '../domain/personDetail';
import {
  createLineageSession,
  DEFAULT_SUBGRAPH_DOWN_DEPTH,
  DEFAULT_SUBGRAPH_LIMIT,
  DEFAULT_SUBGRAPH_UP_DEPTH,
  EMPTY_LINEAGE_GRAPH_INDEX,
  LINEAGE_WINDOW_THRESHOLD,
  type LineageSessionSnapshot,
  type PersonAggregateMutation,
  type SubgraphMeta,
} from '../domain/lineageSession';
import { invalidateLineageGraph } from '../queries';

export interface UseLineageSessionParams {
  projectId: string;
  lineage: LineageDto | null;
  clanSurname: string;
  selectedPersonId: string | null;
  selfBoundPersonId?: string | null;
  personDetail?: PersonDetailSession | null;
  threshold?: number;
}

export interface UseLineageSessionResult {
  mode: 'graph' | 'subgraph';
  graphData: LineageGraphPayload | undefined;
  graphIndex: LineageGraphIndex;
  persons: PersonDto[];
  subgraphMeta: SubgraphMeta | null;
  windowUpDepth: number;
  windowDownDepth: number;
  windowLimit: number;
  isPending: boolean;
  isDetailFetching: boolean;
  detailError: string | null;
  mutationError: string | null;
  isVersionConflict: boolean;
  clearError: () => void;
  refresh: () => Promise<void>;
  recenterWindow: (personId: string) => void;
  expandAncestors: () => void;
  expandDescendants: () => void;
  expandLimit: () => void;
  expandBranch: (personId: string, direction: 'up' | 'down') => void;
  searchLineagePersons: (query: string) => Promise<PersonDto[]>;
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
  selfBoundPersonId = null,
  personDetail = null,
  threshold = LINEAGE_WINDOW_THRESHOLD,
}: UseLineageSessionParams): UseLineageSessionResult {
  const queryClient = useQueryClient();
  const lineageId = lineage?.id ?? '';

  const session = useMemo(() => {
    if (!projectId || !lineage) return null;
    return createLineageSession({
      projectId,
      lineage,
      clanSurname,
      threshold,
      selectedPersonId,
      selfBoundPersonId,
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
    // Recreate session only when switching project, lineage, detail module, or window threshold.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, lineage?.id, threshold, queryClient, personDetail]);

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
    mode: snapshot.mode,
    graphData: snapshot.graph ?? undefined,
    graphIndex: snapshot.graphIndex,
    persons: snapshot.persons,
    subgraphMeta: snapshot.subgraphMeta,
    windowUpDepth: snapshot.window.upDepth,
    windowDownDepth: snapshot.window.downDepth,
    windowLimit: snapshot.window.limit,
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
    recenterWindow: (personId) => {
      void session?.recenterWindow(personId);
    },
    expandAncestors: () => {
      void session?.expandAncestors();
    },
    expandDescendants: () => {
      void session?.expandDescendants();
    },
    expandLimit: () => {
      void session?.expandLimit();
    },
    expandBranch: (personId, direction) => {
      void session?.expandBranch(personId, direction);
    },
    searchLineagePersons: (query) =>
      session ? session.searchLineagePersons(query) : Promise.resolve([]),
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
