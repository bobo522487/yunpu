import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { LineageDto, LineageGraphPayload, PersonDto } from '../api';
import type {
  AddRelativeContext,
  AddRelativeSubmitPayload,
} from '../domain/addRelativeTypes';
import type { LineageGraphIndex } from '../domain/lineageGraphIndex';
import {
  createLineageSession,
  DEFAULT_SUBGRAPH_DOWN_DEPTH,
  DEFAULT_SUBGRAPH_LIMIT,
  DEFAULT_SUBGRAPH_UP_DEPTH,
  EMPTY_LINEAGE_GRAPH_INDEX,
  LINEAGE_WINDOW_THRESHOLD,
  MAX_SUBGRAPH_DOWN_DEPTH,
  MAX_SUBGRAPH_LIMIT,
  MAX_SUBGRAPH_UP_DEPTH,
  type LineageSessionSnapshot,
  type SubgraphMeta,
} from '../domain/lineageSession';
import {
  invalidateLineageGraph,
  lineageKeys,
  usePersonDetailQuery,
} from '../queries';
import type { PersonRecord } from '../types';

export interface UseLineageSessionParams {
  projectId: string;
  lineage: LineageDto | null;
  clanSurname: string;
  selectedPersonId: string | null;
  threshold?: number;
}

export interface UseLineageSessionResult {
  mode: 'graph' | 'subgraph';
  graphData: LineageGraphPayload | undefined;
  graphIndex: LineageGraphIndex;
  persons: PersonRecord[];
  subgraphMeta: SubgraphMeta | null;
  canExpandAncestors: boolean;
  canExpandDescendants: boolean;
  canExpandLimit: boolean;
  isPending: boolean;
  isDetailFetching: boolean;
  mutationError: string | null;
  isVersionConflict: boolean;
  clearError: () => void;
  refresh: () => Promise<void>;
  recenterWindow: (personId: string) => void;
  expandAncestors: () => void;
  expandDescendants: () => void;
  expandLimit: () => void;
  updatePerson: (
    personId: string,
    updates: Partial<PersonRecord>,
  ) => Promise<boolean>;
  reparentPerson: (
    childId: string,
    nextParentId: string | null,
    roleLabel?: string,
  ) => Promise<boolean>;
  addRelative: (
    context: AddRelativeContext,
    payload: AddRelativeSubmitPayload,
  ) => Promise<{ selectId: string } | null>;
  addPersonDirectly: (
    initialData: Partial<PersonRecord>,
  ) => Promise<PersonDto | null>;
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
  mutationError: null,
  isVersionConflict: false,
};

const NOOP_SUBSCRIBE = () => () => {};

/**
 * Thin React binding over LineageSession: delegates all canvas/window reads,
 * on-demand hydration, mutations, and VERSION_CONFLICT state to LineageSession.
 */
export function useLineageSession({
  projectId,
  lineage,
  clanSurname,
  selectedPersonId,
  threshold = LINEAGE_WINDOW_THRESHOLD,
}: UseLineageSessionParams): UseLineageSessionResult {
  const queryClient = useQueryClient();
  const lineageId = lineage?.id ?? '';
  const enabled = Boolean(projectId && lineageId);

  const session = useMemo(() => {
    if (!projectId || !lineage) return null;
    return createLineageSession({
      projectId,
      lineage,
      clanSurname,
      threshold,
      selectedPersonId,
      onMutated: () => invalidateLineageGraph(queryClient, projectId, lineage.id),
    });
    // Re-create session only when switching project, lineage, or threshold.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, lineage?.id, threshold, queryClient]);

  useEffect(() => {
    session?.setContext({ clanSurname, selectedPersonId });
  }, [session, clanSurname, selectedPersonId]);

  const snapshot = useSyncExternalStore(
    session ? session.subscribe : NOOP_SUBSCRIBE,
    () => (session ? session.getSnapshot() : EMPTY_SNAPSHOT),
    () => EMPTY_SNAPSHOT,
  );

  const canvasQuery = useQuery({
    queryKey: lineageKeys.graph(projectId, lineageId),
    queryFn: () => session!.loadCanvas(),
    enabled: Boolean(enabled && session),
  });

  const personDetailQuery = usePersonDetailQuery(projectId, selectedPersonId);

  useEffect(() => {
    session?.applyPersonDetail(personDetailQuery.data);
  }, [session, personDetailQuery.data]);

  return {
    mode: snapshot.mode,
    graphData: snapshot.graph ?? undefined,
    graphIndex: snapshot.graphIndex,
    persons: snapshot.persons,
    subgraphMeta: snapshot.subgraphMeta,
    canExpandAncestors: Boolean(
      snapshot.subgraphMeta?.hasMoreAncestors &&
        snapshot.window.upDepth < MAX_SUBGRAPH_UP_DEPTH,
    ),
    canExpandDescendants: Boolean(
      snapshot.subgraphMeta?.hasMoreDescendants &&
        snapshot.window.downDepth < MAX_SUBGRAPH_DOWN_DEPTH,
    ),
    canExpandLimit: Boolean(
      (snapshot.subgraphMeta?.hasMoreAncestors ||
        snapshot.subgraphMeta?.hasMoreDescendants) &&
        snapshot.window.limit < MAX_SUBGRAPH_LIMIT,
    ),
    isPending: enabled && canvasQuery.isPending,
    isDetailFetching: personDetailQuery.isFetching,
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
    updatePerson: (personId, updates) =>
      session ? session.updatePerson(personId, updates) : Promise.resolve(false),
    reparentPerson: (childId, nextParentId, roleLabel) =>
      session
        ? session.reparentPerson(childId, nextParentId, roleLabel)
        : Promise.resolve(false),
    addRelative: (context, payload) =>
      session
        ? session.addRelative(context, payload)
        : Promise.resolve(null),
    addPersonDirectly: (initialData) =>
      session ? session.addPersonDirectly(initialData) : Promise.resolve(null),
    deletePerson: (personId) =>
      session ? session.deletePerson(personId) : Promise.resolve(false),
  };
}
