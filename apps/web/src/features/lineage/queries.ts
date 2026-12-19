import { useMemo } from 'react';
import {
  type QueryClient,
  useQueries,
  useQuery,
} from '@tanstack/react-query';
import { useLineageStore } from '../../store/useLineageStore';
import { directoryToTreeItems } from './domain/lineageDtoAdapters';
import {
  fetchLineageDirectory,
  fetchLineageGraph,
  type LineageDirectoryPayload,
  type PersonDto,
} from './api';
import {
  buildLineageGraphIndex,
  type LineageGraphIndex,
} from './domain/lineageGraphIndex';

export const lineageKeys = {
  all: ['lineage'] as const,
  directory: (projectId: string) =>
    ['lineage', 'directory', projectId] as const,
  graph: (projectId: string, lineageId: string, includeDetails = false) =>
    includeDetails
      ? (['lineage', 'graph', projectId, lineageId, 'details'] as const)
      : (['lineage', 'graph', projectId, lineageId] as const),
};

export function useLineageDirectoryQuery(projectId: string) {
  return useQuery<LineageDirectoryPayload>({
    queryKey: lineageKeys.directory(projectId),
    queryFn: () => fetchLineageDirectory(projectId),
    enabled: Boolean(projectId),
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
  await queryClient.invalidateQueries({
    queryKey: lineageKeys.graph(projectId, lineageId),
  });
}

const EMPTY_COLLAPSED: Record<string, boolean> = {};

/**
 * Provides full project lineage tree + canonical PersonDto map for cross-module
 * consumers (stats modal, article mentions, book workspace, catalog modals).
 */
export function useProjectLineageSnapshot(
  projectId: string,
  options: { includeDetails?: boolean } = {},
) {
  const includeDetails = Boolean(options.includeDetails);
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
      queryKey: lineageKeys.graph(projectId, lin.id, includeDetails),
      queryFn: () => fetchLineageGraph(projectId, lin.id, { includeDetails }),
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
    const map: Record<string, PersonDto[]> = {};
    lineages.forEach((lin, index) => {
      const payload = graphPayloads[index];
      if (!payload) return;
      map[`${projectId}::${lin.id}`] = payload.persons;
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, lineages, graphSignature]);

  return {
    directory: directoryQuery.data,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    isLoading: directoryQuery.isPending || graphsLoading,
  };
}
