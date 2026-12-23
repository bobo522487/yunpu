import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { ProjectLatestBookCover } from '@yunpu/shared';
import {
  fetchAccount,
  fetchMyPendingInvites,
  fetchFamilyLayoutConfig,
  fetchFamilyRemindersOverview,
  fetchProject,
  fetchProjectInvites,
  fetchProjectJoinRequests,
  fetchProjectMembers,
  fetchProjectStats,
  fetchVisibleProjects,
  type VisibleProjectsPayload,
} from './api';

export const dashboardKeys = {
  account: () => ['account'] as const,
  visibleProjects: ['projects', 'visible'] as const,
  project: (projectId: string) => ['project', projectId] as const,
  projectStats: (projectId: string) => ['project-stats', projectId] as const,
  familyReminders: (projectId: string, windowDays?: number) =>
    ['family-reminders', projectId, windowDays ?? null] as const,
  familyLayoutConfig: (projectId: string) =>
    ['family-layout-config', projectId] as const,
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

export function useProjectStatsQuery(
  projectId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: dashboardKeys.projectStats(projectId ?? ''),
    queryFn: () => fetchProjectStats(projectId!),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 30_000,
  });
}

export function useFamilyLayoutConfigQuery(
  projectId: string | null | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: dashboardKeys.familyLayoutConfig(projectId ?? ''),
    queryFn: () => fetchFamilyLayoutConfig(projectId!),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 30_000,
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

/** 立即同步可见家族列表缓存中指定家族的最新谱书封面，避免修改封面返回家族页时显示旧缓存。 */
export function syncVisibleProjectLatestBookCover(
  queryClient: QueryClient,
  projectId: string,
  cover: ProjectLatestBookCover | null,
): void {
  queryClient.setQueryData<VisibleProjectsPayload>(
    dashboardKeys.visibleProjects,
    (prev) => {
      if (!prev) return prev;
      let changed = false;
      const items = prev.items.map((item) => {
        if (item.id !== projectId) return item;
        changed = true;
        return {
          ...item,
          latestBookCover: cover,
        };
      });
      return changed ? { ...prev, items } : prev;
    },
  );
}

export function useAccountQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: dashboardKeys.account(),
    queryFn: () => fetchAccount(),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
  });
}

export function useFamilyRemindersQuery(
  projectId: string | null | undefined,
  options?: { enabled?: boolean; windowDays?: number },
) {
  return useQuery({
    queryKey: dashboardKeys.familyReminders(projectId ?? '', options?.windowDays),
    queryFn: () => fetchFamilyRemindersOverview(projectId!, options?.windowDays),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 30_000,
  });
}
