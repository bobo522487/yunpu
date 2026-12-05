import { useQuery, type QueryClient } from '@tanstack/react-query';
import {
  fetchAccount,
  fetchMyPendingInvites,
  fetchProject,
  fetchProjectInvites,
  fetchProjectJoinRequests,
  fetchProjectMembers,
  fetchVisibleProjects,
} from './api';

export const dashboardKeys = {
  account: () => ['account'] as const,
  visibleProjects: ['projects', 'visible'] as const,
  project: (projectId: string) => ['project', projectId] as const,
  projectMembers: (projectId: string) => ['project-members', projectId] as const,
  projectInvites: (projectId: string, options?: number | { limit?: number }) =>
    ['project-invites', projectId, typeof options === 'number' ? options : (options?.limit ?? 50)] as const,
  projectJoinRequests: (projectId: string) =>
    ['project-join-requests', projectId] as const,
  myPendingInvites: ['invites', 'mine'] as const,
};

export function useVisibleProjectsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: dashboardKeys.visibleProjects,
    queryFn: () => fetchVisibleProjects(),
    enabled: options?.enabled ?? true,
    staleTime: 15_000,
  });
}

export function useProjectQuery(
  projectId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: dashboardKeys.project(projectId ?? ''),
    queryFn: () => fetchProject(projectId!),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useProjectMembersQuery(
  projectId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: dashboardKeys.projectMembers(projectId ?? ''),
    queryFn: () => fetchProjectMembers(projectId!),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useProjectInvitesQuery(
  projectId: string | null | undefined,
  options?: { limit?: number; enabled?: boolean },
) {
  return useQuery({
    queryKey: dashboardKeys.projectInvites(projectId ?? '', options?.limit),
    queryFn: () => fetchProjectInvites(projectId!, { limit: options?.limit }),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useProjectJoinRequestsQuery(
  projectId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: dashboardKeys.projectJoinRequests(projectId ?? ''),
    queryFn: () => fetchProjectJoinRequests(projectId!),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useMyPendingInvitesQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: dashboardKeys.myPendingInvites,
    queryFn: () => fetchMyPendingInvites(),
    enabled: options?.enabled ?? true,
    staleTime: 15_000,
  });
}

export function invalidateVisibleProjects(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    queryKey: dashboardKeys.visibleProjects,
  });
}

export function useAccountQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: dashboardKeys.account(),
    queryFn: () => fetchAccount(),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
  });
}
