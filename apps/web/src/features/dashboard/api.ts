import type {
  AcceptInvitePayload,
  AccountRecord,
  CollaboratedProjectRecord,
  CreateInviteInput,
  CreateProjectInviteInput,
  CreateInviteResult,
  CreateProjectInput,
  InviteDelivery,
  InviteKind,
  InviteRecord,
  InviteStatus,
  JoinRequestRecord,
  MemberRecord,
  MemberRole,
  MyPendingInvite,
  OrgCollaboratorSummary,
  ResendInviteResult,
  OrganizationDetail,
  OrganizationListItem,
  OrganizationStatus,
  OrganizationSummary,
  OrganizationsPayload,
  Page,
  ProjectCollaboratorRole,
  ProjectMemberRecord,
  ProjectRecord,
  VisibleProjectsPayload,
  ProjectStatus,
  UpdateProjectInput,
} from '@yunpu/shared';
import { apiRequest } from '../../lib/api';

// 载荷形状权威：packages/shared/src/entities.ts & packages/shared/src/schemas.ts

export type {
  AcceptInvitePayload,
  ProjectCollaboratorRole,
  VisibleProjectsPayload,
  AccountRecord,
  CollaboratedProjectRecord,
  CreateInviteInput,
  CreateInviteResult,
  InviteDelivery,
  InviteKind,
  InviteRecord,
  InviteStatus,
  JoinRequestRecord,
  MemberRecord,
  MemberRole,
  MyPendingInvite,
  OrgCollaboratorSummary,
  ResendInviteResult,
  OrganizationListItem,
  OrganizationsPayload,
  OrganizationStatus,
  OrganizationSummary,
  Page,
  ProjectMemberRecord,
  ProjectRecord,
  ProjectStatus,
};

export type OrgDetail = OrganizationDetail;
export type CreateProjectPayload = CreateProjectInput;
export type UpdateProjectPayload = Omit<UpdateProjectInput, 'version'>;

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

// ---- 组织 ----

export const fetchOrganizations = () =>
  apiRequest<OrganizationsPayload>('/api/v1/organizations');

export const fetchOrganization = (organizationId: string) =>
  apiRequest<{ organization: OrgDetail }>(
    `/api/v1/organizations/${organizationId}`,
  );

export const createOrganizationRequest = (name: string) =>
  apiRequest<{ organization: OrganizationSummary }>('/api/v1/organizations', {
    method: 'POST',
    body: { name },
  });

export const updateOrganizationRequest = (
  organizationId: string,
  patch: { name?: string; status?: 'archived' },
) =>
  apiRequest<{ organization: OrgDetail }>(
    `/api/v1/organizations/${organizationId}`,
    { method: 'PATCH', body: patch },
  );

export const activateOrganizationRequest = (organizationId: string) =>
  apiRequest<{ organization: OrganizationSummary }>(
    `/api/v1/organizations/${organizationId}/activate`,
    { method: 'POST' },
  );

export const leaveOrganizationRequest = (organizationId: string) =>
  apiRequest<{ left: boolean }>(
    `/api/v1/organizations/${organizationId}/leave`,
    { method: 'POST' },
  );

// ---- 成员 ----

export const fetchMembers = (
  organizationId: string,
  page: { cursor?: string; limit?: number } = {},
) =>
  apiRequest<Page<MemberRecord>>(
    `/api/v1/organizations/${organizationId}/members${query(page)}`,
  );

export const updateMemberRoleRequest = (
  organizationId: string,
  userId: string,
  role: MemberRole,
) =>
  apiRequest<{ member: MemberRecord }>(
    `/api/v1/organizations/${organizationId}/members/${userId}`,
    { method: 'PATCH', body: { role } },
  );

export const removeMemberRequest = (organizationId: string, userId: string) =>
  apiRequest<{ removed: boolean }>(
    `/api/v1/organizations/${organizationId}/members/${userId}`,
    { method: 'DELETE' },
  );

// ---- 邀请 ----

export const fetchInvites = (
  organizationId: string,
  page: { cursor?: string; limit?: number } = {},
) =>
  apiRequest<Page<InviteRecord>>(
    `/api/v1/organizations/${organizationId}/invites${query(page)}`,
  );

export const createInviteRequest = (
  organizationId: string,
  payload: CreateInviteInput,
) =>
  apiRequest<CreateInviteResult>(
    `/api/v1/organizations/${organizationId}/invites`,
    { method: 'POST', body: payload },
  );

export const resendInviteRequest = (organizationId: string, inviteId: string) =>
  apiRequest<ResendInviteResult>(
    `/api/v1/organizations/${organizationId}/invites/${inviteId}/resend`,
    { method: 'POST' },
  );

export const revokeInviteRequest = (organizationId: string, inviteId: string) =>
  apiRequest<{ revoked: boolean }>(
    `/api/v1/organizations/${organizationId}/invites/${inviteId}`,
    { method: 'DELETE' },
  );

export const fetchMyPendingInvites = () =>
  apiRequest<{ items: MyPendingInvite[] }>('/api/v1/invites/mine');

export const acceptMyInviteByIdRequest = (inviteId: string) =>
  apiRequest<AcceptInvitePayload>(`/api/v1/invites/${inviteId}/accept`, {
    method: 'POST',
  });

// ---- 加入申请审批 ----

export const fetchJoinRequests = (organizationId: string) =>
  apiRequest<{ items: JoinRequestRecord[] }>(
    `/api/v1/organizations/${organizationId}/join-requests`,
  );

export const approveJoinRequest = (organizationId: string, requestId: string) =>
  apiRequest<{ reviewed: true; approved: boolean }>(
    `/api/v1/organizations/${organizationId}/join-requests/${requestId}/approve`,
    { method: 'POST' },
  );

export const rejectJoinRequest = (organizationId: string, requestId: string) =>
  apiRequest<{ reviewed: true; approved: boolean }>(
    `/api/v1/organizations/${organizationId}/join-requests/${requestId}/reject`,
    { method: 'POST' },
  );

// ---- 所有权 ----

export const transferOwnerRequest = (
  organizationId: string,
  newOwnerUserId: string,
) =>
  apiRequest<{ ownerUserId: string }>(
    `/api/v1/organizations/${organizationId}/owner`,
    { method: 'PUT', body: { newOwnerUserId } },
  );

// ---- 项目 ----

export const fetchProjects = (
  organizationId: string,
  page: { cursor?: string; limit?: number; sort?: 'recent' } = {},
) =>
  apiRequest<Page<ProjectRecord>>(
    `/api/v1/organizations/${organizationId}/projects${query(page)}`,
  );

export const fetchProject = (projectId: string) =>
  apiRequest<{ project: ProjectRecord }>(`/api/v1/projects/${projectId}`);

export const createProjectRequest = (
  organizationId: string,
  payload: CreateProjectPayload,
) =>
  apiRequest<{ project: ProjectRecord }>(
    `/api/v1/organizations/${organizationId}/projects`,
    { method: 'POST', body: payload },
  );

export const updateProjectRequest = (
  projectId: string,
  payload: UpdateProjectPayload & { version: number },
) =>
  apiRequest<{ project: ProjectRecord }>(`/api/v1/projects/${projectId}`, {
    method: 'PATCH',
    body: payload,
  });

export const deleteProjectRequest = (projectId: string) =>
  apiRequest<{ deleted: boolean }>(`/api/v1/projects/${projectId}`, {
    method: 'DELETE',
  });


// ---- 账号 ----

export const fetchAccount = () =>
  apiRequest<AccountRecord>('/api/v1/account');

export const updateAccountRequest = (name: string) =>
  apiRequest<AccountRecord>('/api/v1/account', {
    method: 'PATCH',
    body: { name },
  });

export const changePasswordRequest = (
  currentPassword: string | undefined,
  newPassword: string,
) =>
  apiRequest<{ changed: true }>('/api/v1/account/password', {
    method: 'POST',
    body: currentPassword
      ? { currentPassword, newPassword }
      : { newPassword },
  });

export const bindAccountPhoneRequest = (phone: string, code: string) =>
  apiRequest<AccountRecord>('/api/v1/account/phone', {
    method: 'POST',
    body: { phone, code },
  });

export const updateAccountEmailRequest = (email: string) =>
  apiRequest<AccountRecord>('/api/v1/account/email', {
    method: 'PATCH',
    body: { email },
  });

export const bindAccountWechatRequest = (ticket: string) =>
  apiRequest<AccountRecord>('/api/v1/account/wechat/bind', {
    method: 'POST',
    body: { ticket },
  });

export const unbindAccountWechatRequest = () =>
  apiRequest<AccountRecord>('/api/v1/account/wechat', {
    method: 'DELETE',
  });

// ---- 单家族协作者审计（组织视角） ----

export const fetchOrgCollaborators = (organizationId: string) =>
  apiRequest<{ items: OrgCollaboratorSummary[] }>(
    `/api/v1/organizations/${organizationId}/collaborators`,
  );

export const revokeOrgCollaboratorRequest = (
  organizationId: string,
  userId: string,
) =>
  apiRequest<{ revokedCount: number }>(
    `/api/v1/organizations/${organizationId}/collaborators/${userId}`,
    { method: 'DELETE' },
  );

// ---- 家族级协作成员与邀请（ADR-0075） ----

export const fetchProjectMembers = (projectId: string) =>
  apiRequest<{
    items: ProjectMemberRecord[];
    myRole: MemberRole;
    isOrgAdmin: boolean;
  }>(`/api/v1/projects/${projectId}/members`);

export const updateProjectMemberRoleRequest = (
  projectId: string,
  userId: string,
  role: ProjectCollaboratorRole,
) =>
  apiRequest<{ member: ProjectMemberRecord }>(
    `/api/v1/projects/${projectId}/members/${userId}`,
    { method: 'PATCH', body: { role } },
  );

export const removeProjectMemberRequest = (projectId: string, userId: string) =>
  apiRequest<{ removed: boolean }>(
    `/api/v1/projects/${projectId}/members/${userId}`,
    { method: 'DELETE' },
  );

export const fetchProjectInvites = (
  projectId: string,
  page: { cursor?: string; limit?: number } = {},
) =>
  apiRequest<Page<InviteRecord>>(
    `/api/v1/projects/${projectId}/invites${query(page)}`,
  );

export const createProjectInviteRequest = (
  projectId: string,
  payload: CreateProjectInviteInput,
) =>
  apiRequest<CreateInviteResult>(`/api/v1/projects/${projectId}/invites`, {
    method: 'POST',
    body: payload,
  });

export const resendProjectInviteRequest = (
  projectId: string,
  inviteId: string,
) =>
  apiRequest<ResendInviteResult>(
    `/api/v1/projects/${projectId}/invites/${inviteId}/resend`,
    { method: 'POST' },
  );

export const revokeProjectInviteRequest = (
  projectId: string,
  inviteId: string,
) =>
  apiRequest<{ revoked: boolean }>(
    `/api/v1/projects/${projectId}/invites/${inviteId}`,
    { method: 'DELETE' },
  );

export const fetchProjectJoinRequests = (projectId: string) =>
  apiRequest<{ items: JoinRequestRecord[] }>(
    `/api/v1/projects/${projectId}/join-requests`,
  );

export const approveProjectJoinRequest = (
  projectId: string,
  requestId: string,
) =>
  apiRequest<{ reviewed: true; approved: boolean }>(
    `/api/v1/projects/${projectId}/join-requests/${requestId}/approve`,
    { method: 'POST' },
  );

export const rejectProjectJoinRequest = (
  projectId: string,
  requestId: string,
) =>
  apiRequest<{ reviewed: true; approved: boolean }>(
    `/api/v1/projects/${projectId}/join-requests/${requestId}/reject`,
    { method: 'POST' },
  );

export const fetchVisibleProjects = () =>
  apiRequest<VisibleProjectsPayload>('/api/v1/projects');

export const fetchMyCollaboratedProjects = () =>
  apiRequest<{ items: CollaboratedProjectRecord[] }>(
    '/api/v1/projects/collaborations',
  );
