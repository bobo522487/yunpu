import { type QueryClient, useQuery } from '@tanstack/react-query';
import {
  type CensusPendingCountDto,
  type CensusSubmissionDetailDto,
  type CensusSubmissionStatus,
  type CensusSubmissionSummaryDto,
  type CensusTaskDto,
  type CensusTaskQrDto,
  fetchCensusPendingCount,
  fetchCensusSubmissionDetail,
  fetchCensusSubmissions,
  fetchCensusTaskQr,
  fetchCensusTasks,
} from './api';

export const censusKeys = {
  all: ['census'] as const,
  tasks: (projectId: string) => ['census', 'tasks', projectId] as const,
  taskQr: (projectId: string, taskId: string) =>
    ['census', 'taskQr', projectId, taskId] as const,
  pendingCount: (projectId: string) =>
    ['census', 'pendingCount', projectId] as const,
  submissions: (
    projectId: string,
    filters?: { taskId?: string; status?: CensusSubmissionStatus },
  ) =>
    [
      'census',
      'submissions',
      projectId,
      filters?.taskId ?? 'all',
      filters?.status ?? 'all',
    ] as const,
  submissionDetail: (projectId: string, submissionId: string) =>
    ['census', 'submissionDetail', projectId, submissionId] as const,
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

export function useCensusPendingCountQuery(projectId: string, enabled = true) {
  return useQuery<CensusPendingCountDto>({
    queryKey: censusKeys.pendingCount(projectId),
    queryFn: () => fetchCensusPendingCount(projectId),
    enabled: Boolean(projectId) && enabled,
    staleTime: 30 * 1000,
  });
}

export function useCensusSubmissionsQuery(
  projectId: string,
  filters?: { taskId?: string; status?: CensusSubmissionStatus },
  enabled = true,
) {
  return useQuery<{
    submissions: CensusSubmissionSummaryDto[];
    pendingTotal: number;
  }>({
    queryKey: censusKeys.submissions(projectId, filters),
    queryFn: () => fetchCensusSubmissions(projectId, filters),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useCensusSubmissionDetailQuery(
  projectId: string,
  submissionId: string | null,
  enabled = true,
) {
  return useQuery<CensusSubmissionDetailDto>({
    queryKey: censusKeys.submissionDetail(projectId, submissionId ?? ''),
    queryFn: () => fetchCensusSubmissionDetail(projectId, submissionId ?? ''),
    enabled: Boolean(projectId && submissionId) && enabled,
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

export async function invalidateCensusReviewData(
  queryClient: QueryClient,
  projectId: string,
) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: censusKeys.tasks(projectId) }),
    queryClient.invalidateQueries({
      queryKey: censusKeys.pendingCount(projectId),
    }),
    queryClient.invalidateQueries({
      queryKey: ['census', 'submissions', projectId],
    }),
    queryClient.invalidateQueries({
      queryKey: ['census', 'submissionDetail', projectId],
    }),
  ]);
}
