import { useMemo } from 'react';
import {
  type QueryClient,
  useQueries,
  useQuery,
} from '@tanstack/react-query';
import { useLineageStore } from '../../store/useLineageStore';
import {
  directoryToTreeItems,
  personDtosToRecords,
} from './domain/lineageDtoAdapters';
import {
  fetchLineageDirectory,
  fetchLineageGraph,
  fetchPersonDetail,
  type LineageDirectoryPayload,
  type LineageDto,
  type LineageGraphPayload,
  type PersonDto,
} from './api';
import {
  buildLineageGraphIndex,
  type LineageGraphIndex,
} from './domain/lineageGraphIndex';
import {
  DEFAULT_SUBGRAPH_DOWN_DEPTH,
  DEFAULT_SUBGRAPH_LIMIT,
  DEFAULT_SUBGRAPH_UP_DEPTH,
  httpLineageTransport,
  LINEAGE_WINDOW_THRESHOLD,
  loadWindowedLineageGraph,
  selectWindowAnchorPersonId,
  type WindowedCanvasLoadResult,
} from './domain/lineageSession';
import type { PersonRecord } from './types';

export {
  DEFAULT_SUBGRAPH_DOWN_DEPTH,
  DEFAULT_SUBGRAPH_LIMIT,
  DEFAULT_SUBGRAPH_UP_DEPTH,
  LINEAGE_WINDOW_THRESHOLD,
  selectWindowAnchorPersonId,
  type WindowedCanvasLoadResult,
};

export const lineageKeys = {
  all: ['lineage'] as const,
  directory: (projectId: string) =>
    ['lineage', 'directory', projectId] as const,
  graph: (projectId: string, lineageId: string) =>
    ['lineage', 'graph', projectId, lineageId] as const,
  personProbe: (projectId: string, lineageId: string, threshold: number) =>
    ['lineage', 'probe', projectId, lineageId, threshold] as const,
  subgraph: (
    projectId: string,
    lineageId: string,
    rootPersonId: string,
    upDepth: number,
    downDepth: number,
    limit: number,
  ) =>
    [
      'lineage',
      'subgraph',
      projectId,
      lineageId,
      rootPersonId,
      upDepth,
      downDepth,
      limit,
    ] as const,
  personDetail: (projectId: string, personId: string) =>
    ['lineage', 'person', projectId, personId] as const,
};

/**
 * Probes lineage size against threshold and loads either full /graph
 * or windowed /subgraph centered on the resolved anchor person.
 */
export function loadWindowedLineageCanvas(params: {
  projectId: string;
  lineage: LineageDto;
  threshold?: number;
  anchorPersonId?: string | null;
  selectedPersonId?: string | null;
  upDepth?: number;
  downDepth?: number;
  limit?: number;
}): Promise<WindowedCanvasLoadResult> {
  return loadWindowedLineageGraph(httpLineageTransport, params);
}

export function useLineageDirectoryQuery(projectId: string) {
  return useQuery<LineageDirectoryPayload>({
    queryKey: lineageKeys.directory(projectId),
    queryFn: () => fetchLineageDirectory(projectId),
    enabled: Boolean(projectId),
  });
}

export function useLineageGraphQuery(projectId: string, lineageId: string) {
  return useQuery<LineageGraphPayload>({
    queryKey: lineageKeys.graph(projectId, lineageId),
    queryFn: () => fetchLineageGraph(projectId, lineageId),
    enabled: Boolean(projectId && lineageId),
  });
}

export function usePersonDetailQuery(
  projectId: string,
  personId: string | null,
) {
  return useQuery<PersonDto>({
    queryKey: lineageKeys.personDetail(projectId, personId ?? ''),
    queryFn: async () => {
      const res = await fetchPersonDetail(projectId, personId!);
      return res.person;
    },
    enabled: Boolean(projectId && personId),
  });
}

export async function invalidateLineageDirectory(
  queryClient: QueryClient,
  projectId: string,
) {
  await queryClient.invalidateQueries({
    queryKey: lineageKeys.directory(projectId),
  });
}

export async function invalidateLineageGraph(
  queryClient: QueryClient,
  projectId: string,
  lineageId: string,
) {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: lineageKeys.graph(projectId, lineageId),
    }),
    queryClient.invalidateQueries({
      queryKey: ['lineage', 'probe', projectId, lineageId],
    }),
    queryClient.invalidateQueries({
      queryKey: ['lineage', 'subgraph', projectId, lineageId],
    }),
    queryClient.invalidateQueries({
      queryKey: ['lineage', 'person', projectId],
    }),
  ]);
}

const EMPTY_COLLAPSED: Record<string, boolean> = {};

/**
 * Provides full project lineage tree + mapped PersonRecord map for cross-module
 * consumers (stats modal, article mentions, book workspace, catalog modals).
 */
export function useProjectLineageSnapshot(projectId: string) {
  const collapsedByProject = useLineageStore(
    (s) => s.collapsedFoldersByProject[projectId] ?? EMPTY_COLLAPSED,
  );
  const directoryQuery = useLineageDirectoryQuery(projectId);

  const lineages = useMemo(
    () => directoryQuery.data?.lineages ?? [],
    [directoryQuery.data],
  );

  const lineageTree = useMemo(
    () =>
      directoryToTreeItems(
        directoryQuery.data?.folders ?? [],
        lineages,
        collapsedByProject,
      ),
    [directoryQuery.data, lineages, collapsedByProject],
  );

  const graphQueries = useQueries({
    queries: lineages.map((lin) => ({
      queryKey: lineageKeys.graph(projectId, lin.id),
      queryFn: () => fetchLineageGraph(projectId, lin.id),
      enabled: Boolean(projectId && lin.id),
    })),
  });

  const graphSignature = graphQueries
    .map((q) => `${q.dataUpdatedAt}:${q.isPending ? 1 : 0}`)
    .join('|');
  const graphPayloads = graphQueries.map((q) => q.data);
  const graphsLoading = graphQueries.some((q) => q.isPending);

  const graphIndexByChart = useMemo(() => {
    const map: Record<string, LineageGraphIndex> = {};
    lineages.forEach((lin, index) => {
      const payload = graphPayloads[index];
      if (!payload) return;
      map[`${projectId}::${lin.id}`] = buildLineageGraphIndex(payload);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, lineages, graphSignature]);

  const personsByChart = useMemo(() => {
    const map: Record<string, PersonRecord[]> = {};
    lineages.forEach((lin, index) => {
      const payload = graphPayloads[index];
      const graphIndex = graphIndexByChart[`${projectId}::${lin.id}`];
      if (!payload || !graphIndex) return;
      map[`${projectId}::${lin.id}`] = personDtosToRecords(
        projectId,
        payload.persons,
        payload.projections,
        graphIndex,
      );
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, lineages, graphSignature, graphIndexByChart]);

  return {
    directory: directoryQuery.data,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    isLoading: directoryQuery.isPending || graphsLoading,
  };
}
