import { type QueryClient, useQuery } from '@tanstack/react-query';
import {
  type CensusTaskDto,
  type CensusTaskQrDto,
  fetchCensusTaskQr,
  fetchCensusTasks,
} from './api';

export const censusKeys = {
  all: ['census'] as const,
  tasks: (projectId: string) => ['census', 'tasks', projectId] as const,
  taskQr: (projectId: string, taskId: string) =>
    ['census', 'taskQr', projectId, taskId] as const,
};

export function useCensusTasksQuery(projectId: string, enabled = true) {
  return useQuery<CensusTaskDto[]>({
    queryKey: censusKeys.tasks(projectId),
    queryFn: () => fetchCensusTasks(projectId),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useCensusTaskQrQuery(
  projectId: string,
  taskId: string | null,
  enabled = true,
) {
  return useQuery<CensusTaskQrDto>({
    queryKey: censusKeys.taskQr(projectId, taskId ?? ''),
    queryFn: () => fetchCensusTaskQr(projectId, taskId ?? ''),
    enabled: Boolean(projectId && taskId) && enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export async function invalidateCensusTasks(
  queryClient: QueryClient,
  projectId: string,
) {
  await queryClient.invalidateQueries({
    queryKey: censusKeys.tasks(projectId),
  });
}
