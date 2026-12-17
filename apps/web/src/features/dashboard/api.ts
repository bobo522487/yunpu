import type {
  AcceptInvitePayload,
  ApproveJoinRequestInput,
  InvitePreviewPayload,
  InviteSelfVerifyConfirmInput,
  InviteSelfVerifyConfirmPayload,
  InviteSelfVerifySendSmsInput,
  InviteSelfVerifySmsSendPayload,
  SubmitInviteProfileInput,
  AccountRecord,
  CreateInviteResult,
  CreateProjectInput,
  CreateProjectInviteInput,
  InviteDelivery,
  InviteKind,
  InviteRecord,
  InviteStatus,
  JoinRequestRecord,
  MemberRole,
  MyPendingInvite,
  Page,
  ProjectInviteRole,
  ProjectMemberRecord,
  ProjectRecord,
  ProjectStatus,
  ResendInviteResult,
  UpdateProjectInput,
  VisibleProjectsPayload,
} from '@yunpu/shared';
import { apiRequest } from '../../lib/api';

export type {
  AcceptInvitePayload,
  AccountRecord,
  CreateInviteResult,
  CreateProjectInput,
  CreateProjectInviteInput,
  InviteDelivery,
  InviteKind,
  InviteRecord,
  InviteStatus,
  JoinRequestRecord,
  MemberRole,
  MyPendingInvite,
  Page,
  ProjectInviteRole,
  ProjectMemberRecord,
  ProjectRecord,
  ProjectStatus,
  ResendInviteResult,
  UpdateProjectInput,
  VisibleProjectsPayload,
};

// ---- Projects (ADR-0078: 纯家族顶层接口，零组织层) ----

export function fetchVisibleProjects() {
  return apiRequest<VisibleProjectsPayload>('/api/v1/projects');
}

export function fetchProject(projectId: string) {
  return apiRequest<{ project: ProjectRecord }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}`,
  ).then((data) => data.project);
}

export function createProject(input: CreateProjectInput) {
  return apiRequest<{ project: ProjectRecord }>('/api/v1/projects', {
    method: 'POST',
    body: input,
  }).then((data) => data.project);
}

export function updateProject(projectId: string, input: UpdateProjectInput) {
  return apiRequest<{ project: ProjectRecord }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  ).then((data) => data.project);
}

export function deleteProject(projectId: string) {
  return apiRequest<{ deleted: true }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}`,
    {
      method: 'DELETE',
    },
  );
}

// ---- Project Members & Invites ----

export function fetchProjectMembers(projectId: string) {
  return apiRequest<{
    items: ProjectMemberRecord[];
    myRole: MemberRole;
  }>(`/api/v1/projects/${encodeURIComponent(projectId)}/members`);
}

export function updateProjectMemberRole(
  projectId: string,
  userId: string,
  role: MemberRole,
) {
  return apiRequest<{ member: ProjectMemberRecord }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body: { role },
    },
  ).then((data) => data.member);
}

export function removeProjectMember(projectId: string, userId: string) {
  return apiRequest<{ removed: true }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    {
      method: 'DELETE',
    },
  );
}

export function fetchProjectInvites(
  projectId: string,
  options?: { limit?: number },
) {
  const qs = options?.limit ? `?limit=${options.limit}` : '';
  return apiRequest<Page<InviteRecord>>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/invites${qs}`,
  );
}

export function createProjectInvite(
  projectId: string,
  input: CreateProjectInviteInput,
) {
  return apiRequest<CreateInviteResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/invites`,
    {
      method: 'POST',
      body: input,
    },
  );
}

export function resendProjectInvite(projectId: string, inviteId: string) {
  return apiRequest<ResendInviteResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/invites/${encodeURIComponent(inviteId)}/resend`,
    {
      method: 'POST',
    },
  );
}

export function revokeProjectInvite(projectId: string, inviteId: string) {
  return apiRequest<{ revoked: true }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/invites/${encodeURIComponent(inviteId)}`,
    {
      method: 'DELETE',
    },
  );
}

export function fetchProjectJoinRequests(projectId: string) {
  return apiRequest<{ items: JoinRequestRecord[] }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/join-requests`,
  );
}

export function approveProjectJoinRequest(
  projectId: string,
  requestId: string,
  body?: ApproveJoinRequestInput,
) {
  return apiRequest<{
    approved: true;
    boundPersonId?: string | null;
    createdPersonId?: string | null;
  }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/join-requests/${encodeURIComponent(requestId)}/approve`,
    {
      method: 'POST',
      ...(body ? { body } : {}),
    },
  );
}

export function rejectProjectJoinRequest(projectId: string, requestId: string) {
  return apiRequest<{ rejected: true }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/join-requests/${encodeURIComponent(requestId)}/reject`,
    {
      method: 'POST',
    },
  );
}

export function acceptInvite(token: string) {
  return apiRequest<AcceptInvitePayload>('/api/v1/invites/accept', {
    method: 'POST',
    body: { token },
  });
}

export function previewInvite(token: string) {
  return apiRequest<InvitePreviewPayload>(
    `/api/v1/invites/preview?token=${encodeURIComponent(token)}`,
  );
}

export function submitInviteProfile(input: SubmitInviteProfileInput) {
  return apiRequest<AcceptInvitePayload>('/api/v1/invites/submit-profile', {
    method: 'POST',
    body: input,
  });
}

export function sendInviteSelfVerifySms(input: InviteSelfVerifySendSmsInput) {
  return apiRequest<InviteSelfVerifySmsSendPayload>(
    '/api/v1/invites/self-verify/sms/send',
    {
      method: 'POST',
      body: input,
    },
  );
}

export function confirmInviteSelfVerify(input: InviteSelfVerifyConfirmInput) {
  return apiRequest<InviteSelfVerifyConfirmPayload>(
    '/api/v1/invites/self-verify/sms/verify',
    {
      method: 'POST',
      body: input,
    },
  );
}

export function fetchMyPendingInvites() {
  return apiRequest<{ items: MyPendingInvite[] }>('/api/v1/invites/mine');
}

export function acceptMyInviteById(inviteId: string) {
  return apiRequest<AcceptInvitePayload>(
    `/api/v1/invites/${encodeURIComponent(inviteId)}/accept`,
    {
      method: 'POST',
    },
  );
}

export type CreateProjectPayload = CreateProjectInput;

export const createProjectInviteRequest = createProjectInvite;
export const removeProjectMemberRequest = removeProjectMember;
export const resendProjectInviteRequest = resendProjectInvite;
export const revokeProjectInviteRequest = revokeProjectInvite;
export const updateProjectMemberRoleRequest = updateProjectMemberRole;

// ---- 个人账号 ----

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
