import type { QueryClient } from '@tanstack/react-query';
import { ApiError } from '../../lib/api';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { OrganizationSummary } from '../auth/api';
import { useAuthStore } from '../auth/useAuthStore';
import { lineageKeys } from '../lineage/queries';
import { classifyOrganizationMutationError } from './organizationMutationError';
import {
  activateOrganizationRequest,
  createProjectRequest,
  deleteProjectRequest,
  fetchOrganization,
  fetchOrganizations,
  fetchProject,
  fetchProjects,
  leaveOrganizationRequest,
  updateOrganizationRequest,
  updateProjectRequest,
  type CreateProjectPayload,
  type OrgDetail,
  type OrganizationsPayload,
  type Page,
  type ProjectRecord,
  type UpdateProjectPayload,
} from './api';

/** 家族切换下拉框拉取上限，与后端 ListProjectsQuerySchema 最大值保持一致。 */
export const PROJECT_SWITCHER_LIMIT = 200;

export const dashboardKeys = {
  all: ['dashboard'] as const,
  organizations: () => [...dashboardKeys.all, 'organizations'] as const,
  organization: (orgId: string) =>
    [...dashboardKeys.all, 'organization', orgId] as const,
  projects: (orgId: string, params?: { limit?: number; sort?: 'recent' }) =>
    [...dashboardKeys.all, 'projects', orgId, params ?? {}] as const,
  project: (projectId: string) =>
    [...dashboardKeys.all, 'project', projectId] as const,
  members: (orgId: string, params?: { limit?: number }) =>
    [...dashboardKeys.all, 'members', orgId, params ?? {}] as const,
  invites: (orgId: string, params?: { limit?: number }) =>
    [...dashboardKeys.all, 'invites', orgId, params ?? {}] as const,
  joinRequests: (orgId: string) =>
    [...dashboardKeys.all, 'join-requests', orgId] as const,
  orgCollaborators: (orgId: string) =>
    [...dashboardKeys.all, 'org-collaborators', orgId] as const,
  projectMembers: (projectId: string) =>
    [...dashboardKeys.all, 'project-members', projectId] as const,
  projectInvites: (projectId: string, params?: { limit?: number }) =>
    [...dashboardKeys.all, 'project-invites', projectId, params ?? {}] as const,
  projectJoinRequests: (projectId: string) =>
    [...dashboardKeys.all, 'project-join-requests', projectId] as const,
  myPendingInvites: () => [...dashboardKeys.all, 'my-pending-invites'] as const,
  visibleProjects: () => [...dashboardKeys.all, 'visible-projects'] as const,
  collaboratedProjects: () =>
    [...dashboardKeys.all, 'collaborated-projects'] as const,
  account: () => [...dashboardKeys.all, 'account'] as const,
};

export interface OrganizationProjectTransport {
  fetchOrganizations: () => Promise<OrganizationsPayload>;
  fetchOrganization: (organizationId: string) => Promise<{ organization: OrgDetail }>;
  updateOrganization: (
    organizationId: string,
    patch: { name?: string; status?: 'archived' },
  ) => Promise<{ organization: OrgDetail }>;
  activateOrganization: (
    organizationId: string,
  ) => Promise<{ organization: OrganizationSummary }>;
  fetchProjects: (
    organizationId: string,
    page?: { cursor?: string; limit?: number; sort?: 'recent' },
  ) => Promise<Page<ProjectRecord>>;
  fetchProject: (projectId: string) => Promise<{ project: ProjectRecord }>;
  createProject: (
    organizationId: string,
    payload: CreateProjectPayload,
  ) => Promise<{ project: ProjectRecord }>;
  updateProject: (
    projectId: string,
    payload: UpdateProjectPayload & { version: number },
  ) => Promise<{ project: ProjectRecord }>;
  deleteProject: (projectId: string) => Promise<{ deleted: boolean }>;
  leaveOrganization: (organizationId: string) => Promise<{ left: boolean }>;
}

export interface OrganizationProjectSessionAdapter {
  getActiveOrganizationId: () => string;
  setActiveOrganizationId: (organizationId: string) => void;
  getActiveProjectId: () => string;
  setActiveProjectId: (projectId: string) => void;
  getDefaultOrganization: () => OrganizationSummary | null;
  setDefaultOrganization: (org: OrganizationSummary | null) => void;
  isAuthenticated: () => boolean;
  refreshSession?: () => Promise<void>;
}

export const defaultOrganizationProjectTransport: OrganizationProjectTransport = {
  fetchOrganizations,
  fetchOrganization,
  updateOrganization: updateOrganizationRequest,
  activateOrganization: activateOrganizationRequest,
  fetchProjects,
  fetchProject,
  createProject: createProjectRequest,
  updateProject: updateProjectRequest,
  deleteProject: deleteProjectRequest,
  leaveOrganization: leaveOrganizationRequest,
};

export const defaultOrganizationProjectSession: OrganizationProjectSessionAdapter = {
  getActiveOrganizationId: () => useWorkspaceStore.getState().activeOrganizationId,
  setActiveOrganizationId: (organizationId) =>
    useWorkspaceStore.getState().setActiveOrganizationId(organizationId),
  getActiveProjectId: () => useWorkspaceStore.getState().activeProjectId,
  setActiveProjectId: (projectId) =>
    useWorkspaceStore.getState().setActiveProjectId(projectId),
  getDefaultOrganization: () => useAuthStore.getState().defaultOrganization,
  setDefaultOrganization: (org) =>
    useAuthStore.getState().setDefaultOrganization(org),
  isAuthenticated: () => useAuthStore.getState().status === 'authenticated',
  refreshSession: () => useAuthStore.getState().refreshSession(),
};

/**
 * 解析 Current Organization ID：优先当前会话选中态，首帧回退至服务端 Default Organization。
 */
export function resolveCurrentOrganizationId(
  sessionOrganizationId: string,
  defaultOrganizationId: string | null | undefined,
): string {
  return sessionOrganizationId || defaultOrganizationId || '';
}

/**
 * 判断是否版本冲突：只有 VERSION_CONFLICT 错误码才触发「刷新最新数据」引导。
 * ADR-0031：任意 409（如所有者退出约束、归档写入）不是版本问题，刷新缓存无法解决。
 */
export function isVersionConflictError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    classifyOrganizationMutationError(error.code, '').kind === 'version_conflict'
  );
}

export interface OrganizationProjectController {
  primeProjectCache: (project: ProjectRecord) => void;
  createProject: (
    organizationId: string,
    payload: CreateProjectPayload,
    options?: { selectProject?: boolean },
  ) => Promise<ProjectRecord>;
  updateProject: (
    projectId: string,
    input: UpdateProjectPayload & { version?: number },
  ) => Promise<ProjectRecord>;
  duplicateProject: (projectId: string) => Promise<ProjectRecord>;
  deleteProject: (projectId: string) => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<OrganizationSummary>;
  renameOrganization: (organizationId: string, name: string) => Promise<OrgDetail>;
  archiveOrganization: (
    organizationId: string,
  ) => Promise<{ nextOrganization: OrganizationSummary | null }>;
  leaveOrganization: (
    organizationId: string,
  ) => Promise<{ nextOrganization: OrganizationSummary | null }>;
}

export function createOrganizationProjectController({
  queryClient,
  transport = defaultOrganizationProjectTransport,
  session = defaultOrganizationProjectSession,
}: {
  queryClient: QueryClient;
  transport?: OrganizationProjectTransport;
  session?: OrganizationProjectSessionAdapter;
}): OrganizationProjectController {
  const primeProjectCache = (project: ProjectRecord) => {
    queryClient.setQueryData(dashboardKeys.project(project.id), project);
    session.setActiveProjectId(project.id);
  };

  const createProject = async (
    organizationId: string,
    payload: CreateProjectPayload,
    options?: { selectProject?: boolean },
  ): Promise<ProjectRecord> => {
    const { project } = await transport.createProject(organizationId, payload);
    queryClient.setQueryData(dashboardKeys.project(project.id), project);
    if (options?.selectProject ?? true) {
      session.setActiveProjectId(project.id);
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
      queryClient.invalidateQueries({
        queryKey: lineageKeys.directory(project.id),
      }),
    ]);
    return project;
  };

  const updateProject = async (
    projectId: string,
    input: UpdateProjectPayload & { version?: number },
  ): Promise<ProjectRecord> => {
    const { version: explicitVersion, ...patch } = input;
    const cached = queryClient.getQueryData<ProjectRecord>(
      dashboardKeys.project(projectId),
    );
    const version =
      explicitVersion ??
      cached?.version ??
      (await transport.fetchProject(projectId)).project.version;

    try {
      const { project } = await transport.updateProject(projectId, {
        ...patch,
        version,
      });
      queryClient.setQueryData(dashboardKeys.project(projectId), project);
      await queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      return project;
    } catch (error) {
      if (isVersionConflictError(error)) {
        // 仅版本冲突（CAS）刷新缓存，其它 409 交给调用方展示具体冲突指引。
        await queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      }
      throw error;
    }
  };

  const duplicateProject = async (projectId: string): Promise<ProjectRecord> => {
    const cached = queryClient.getQueryData<ProjectRecord>(
      dashboardKeys.project(projectId),
    );
    const source = cached ?? (await transport.fetchProject(projectId)).project;

    // 遵循 ADR-0022：复制家族时不跨项目透传 iconKey（媒体路径受源项目隔离保护）。
    return createProject(
      source.organizationId,
      {
        name: `${source.name} (副本)`,
        status: source.status,
        surname: source.surname ?? undefined,
        ancestor: source.ancestor ?? undefined,
        hallName: source.hallName ?? undefined,
        originText: source.originText ?? undefined,
        description: source.description ?? undefined,
        projectLevel: source.projectLevel,
      },
      { selectProject: true },
    );
  };

  const deleteProject = async (projectId: string): Promise<void> => {
    await transport.deleteProject(projectId);
    if (session.getActiveProjectId() === projectId) {
      session.setActiveProjectId('');
    }
    queryClient.removeQueries({ queryKey: dashboardKeys.project(projectId) });
    await queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
  };

  const switchOrganization = async (
    organizationId: string,
  ): Promise<OrganizationSummary> => {
    const result = await transport.activateOrganization(organizationId);
    session.setActiveOrganizationId(result.organization.id);
    session.setActiveProjectId('');
    if (session.isAuthenticated()) {
      session.setDefaultOrganization(result.organization);
    }
    await queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    return result.organization;
  };

  const renameOrganization = async (
    organizationId: string,
    name: string,
  ): Promise<OrgDetail> => {
    const { organization } = await transport.updateOrganization(organizationId, {
      name: name.trim(),
    });
    queryClient.setQueryData(
      dashboardKeys.organization(organizationId),
      organization,
    );
    const prevDefault = session.getDefaultOrganization();
    if (session.isAuthenticated() && prevDefault?.id === organizationId) {
      session.setDefaultOrganization({
        ...prevDefault,
        name: organization.name,
      });
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: dashboardKeys.organizations() }),
      queryClient.invalidateQueries({
        queryKey: dashboardKeys.organization(organizationId),
      }),
    ]);
    return organization;
  };

  /**
   * 组织归档 / 退出后的共享切换闭环（ADR-0032）：
   * 刷新组织列表缓存 → 优先切到服务端默认组织 → 无组织则清空会话并复位默认组织。
   * 仅产出纯数据，不执行路由跳转；路由由调用方按 nextOrganization 决定。
   */
  const switchToNextOrganization = async (): Promise<OrganizationSummary | null> => {
    const payload = await transport.fetchOrganizations();
    queryClient.setQueryData(dashboardKeys.organizations(), payload);

    if (payload.organizations.length === 0) {
      session.setActiveOrganizationId('');
      session.setActiveProjectId('');
      session.setDefaultOrganization(null);
      if (session.refreshSession) {
        await session.refreshSession();
      }
      await queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      return null;
    }

    const next =
      payload.organizations.find(
        (org) => org.id === payload.defaultOrganizationId,
      ) ?? payload.organizations[0];
    return switchOrganization(next.id);
  };

  const archiveOrganization = async (
    organizationId: string,
  ): Promise<{ nextOrganization: OrganizationSummary | null }> => {
    await transport.updateOrganization(organizationId, { status: 'archived' });
    const nextOrganization = await switchToNextOrganization();
    return { nextOrganization };
  };

  const leaveOrganization = async (
    organizationId: string,
  ): Promise<{ nextOrganization: OrganizationSummary | null }> => {
    await transport.leaveOrganization(organizationId);
    const nextOrganization = await switchToNextOrganization();
    return { nextOrganization };
  };

  return {
    primeProjectCache,
    createProject,
    updateProject,
    duplicateProject,
    deleteProject,
    switchOrganization,
    renameOrganization,
    archiveOrganization,
    leaveOrganization,
  };
}
