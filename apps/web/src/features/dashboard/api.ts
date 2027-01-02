import type {
  AcceptInvitePayload,
  AccountPrivacyLevel,
  AccountRecord,
  ApproveJoinRequestInput,
  CreateInviteResult,
  CreateProjectInput,
  CreateProjectInviteInput,
  FamilyLayoutConfigRecord,
  InviteDelivery,
  InviteKind,
  InvitePreviewPayload,
  InviteRecord,
  InviteSelfVerifyConfirmInput,
  InviteSelfVerifyConfirmPayload,
  InviteSelfVerifySendSmsInput,
  InviteSelfVerifySmsSendPayload,
  InviteStatus,
  JoinRequestRecord,
  MemberRole,
  MyPendingInvite,
  Page,
  ProjectInviteRole,
  ProjectMemberRecord,
  ProjectRecord,
  ProjectStats,
  ProjectStatus,
  ResendInviteResult,
  SubmitInviteProfileInput,
  UpdateAccountInput,
  UpdateFamilyLayoutConfigInput,
  UpdateProjectInput,
  VisibleProjectsPayload,
} from '@yunpu/shared';
import { ApiError } from '../../lib/api';
import { downloadBlob } from '../../lib/browserFileActions';
import { contractRequest } from '../../lib/contract-client';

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

export function fetchVisibleProjects(): Promise<VisibleProjectsPayload> {
  return contractRequest('GET', '/api/v1/projects');
}

export function fetchProject(projectId: string) {
  return contractRequest('GET', '/api/v1/projects/{projectId}', {
    params: { projectId },
  }).then((data) => data.project);
}

export function createProject(input: CreateProjectInput) {
  return contractRequest('POST', '/api/v1/projects', {
    body: input,
  }).then((data) => data.project);
}

export function updateProject(projectId: string, input: UpdateProjectInput) {
  return contractRequest('PATCH', '/api/v1/projects/{projectId}', {
    params: { projectId },
    body: input,
  }).then((data) => data.project);
}

export function deleteProject(projectId: string) {
  return contractRequest('DELETE', '/api/v1/projects/{projectId}', {
    params: { projectId },
  });
}

export function fetchFamilyLayoutConfig(
  projectId: string,
): Promise<FamilyLayoutConfigRecord> {
  return contractRequest('GET', '/api/v1/projects/{projectId}/layout-config', {
    params: { projectId },
  });
}

export function updateFamilyLayoutConfig(
  projectId: string,
  input: UpdateFamilyLayoutConfigInput,
): Promise<FamilyLayoutConfigRecord> {
  return contractRequest('PUT', '/api/v1/projects/{projectId}/layout-config', {
    params: { projectId },
    body: input,
  });
}

// ---- Project Members & Invites ----

export function fetchProjectMembers(projectId: string) {
  return contractRequest('GET', '/api/v1/projects/{projectId}/members', {
    params: { projectId },
  });
}

export function updateProjectMemberRole(
  projectId: string,
  userId: string,
  role: MemberRole,
) {
  return contractRequest(
    'PATCH',
    '/api/v1/projects/{projectId}/members/{userId}',
    {
      params: { projectId, userId },
      body: { role },
    },
  ).then((data) => data.member);
}

export function removeProjectMember(projectId: string, userId: string) {
  return contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/members/{userId}',
    {
      params: { projectId, userId },
    },
  );
}

export function fetchProjectInvites(
  projectId: string,
  options?: { limit?: number },
): Promise<Page<InviteRecord>> {
  return contractRequest('GET', '/api/v1/projects/{projectId}/invites', {
    params: { projectId },
    ...(options?.limit !== undefined ? { query: { limit: options.limit } } : {}),
  });
}

export function createProjectInvite(
  projectId: string,
  input: CreateProjectInviteInput,
) {
  return contractRequest('POST', '/api/v1/projects/{projectId}/invites', {
    params: { projectId },
    body: input,
  });
}

export function resendProjectInvite(projectId: string, inviteId: string) {
  return contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/invites/{inviteId}/resend',
    {
      params: { projectId, inviteId },
    },
  );
}

export function revokeProjectInvite(projectId: string, inviteId: string) {
  return contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/invites/{inviteId}',
    {
      params: { projectId, inviteId },
    },
  );
}

export function fetchProjectJoinRequests(projectId: string) {
  return contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/join-requests',
    {
      params: { projectId },
    },
  );
}

export function approveProjectJoinRequest(
  projectId: string,
  requestId: string,
  body?: ApproveJoinRequestInput,
) {
  return contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/join-requests/{requestId}/approve',
    {
      params: { projectId, requestId },
      body: body ?? {},
    },
  );
}

export function rejectProjectJoinRequest(projectId: string, requestId: string) {
  return contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/join-requests/{requestId}/reject',
    {
      params: { projectId, requestId },
    },
  );
}

export function acceptInvite(token: string): Promise<AcceptInvitePayload> {
  return contractRequest('POST', '/api/v1/invites/accept', {
    body: { token },
  });
}

export function previewInvite(token: string): Promise<InvitePreviewPayload> {
  return contractRequest('GET', '/api/v1/invites/preview', {
    query: { token },
  });
}

export function submitInviteProfile(
  input: SubmitInviteProfileInput,
): Promise<AcceptInvitePayload> {
  return contractRequest('POST', '/api/v1/invites/submit-profile', {
    body: input,
  });
}

export function sendInviteSelfVerifySms(
  input: InviteSelfVerifySendSmsInput,
): Promise<InviteSelfVerifySmsSendPayload> {
  return contractRequest('POST', '/api/v1/invites/self-verify/sms/send', {
    body: input,
  });
}

export function confirmInviteSelfVerify(
  input: InviteSelfVerifyConfirmInput,
): Promise<InviteSelfVerifyConfirmPayload> {
  return contractRequest('POST', '/api/v1/invites/self-verify/sms/verify', {
    body: input,
  });
}

export function fetchMyPendingInvites() {
  return contractRequest('GET', '/api/v1/invites/mine');
}

export function acceptMyInviteById(
  inviteId: string,
): Promise<AcceptInvitePayload> {
  return contractRequest('POST', '/api/v1/invites/{inviteId}/accept', {
    params: { inviteId },
  });
}

export type CreateProjectPayload = CreateProjectInput;

export const createProjectInviteRequest = createProjectInvite;
export const removeProjectMemberRequest = removeProjectMember;
export const resendProjectInviteRequest = resendProjectInvite;
export const revokeProjectInviteRequest = revokeProjectInvite;
export const updateProjectMemberRoleRequest = updateProjectMemberRole;

// ---- 个人账号 ----

export const fetchAccount = () =>
  contractRequest('GET', '/api/v1/account');

export const updateAccountRequest = (
  input: string | UpdateAccountInput,
) =>
  contractRequest('PATCH', '/api/v1/account', {
    body: typeof input === 'string' ? { name: input } : input,
  });

export const updateAccountPrivacyRequest = (
  profilePrivacy: AccountPrivacyLevel,
) =>
  contractRequest('PATCH', '/api/v1/account/privacy', {
    body: { profilePrivacy },
  });

export const changePasswordRequest = (
  currentPassword: string | undefined,
  newPassword: string,
) =>
  contractRequest('POST', '/api/v1/account/password', {
    body: currentPassword
      ? { currentPassword, newPassword }
      : { newPassword },
  });

export const bindAccountPhoneRequest = (phone: string, code: string) =>
  contractRequest('POST', '/api/v1/account/phone', {
    body: { phone, code },
  });

export const updateAccountEmailRequest = (email: string) =>
  contractRequest('PATCH', '/api/v1/account/email', {
    body: { email },
  });

export const bindAccountWechatRequest = (ticket: string) =>
  contractRequest('POST', '/api/v1/account/wechat/bind', {
    body: { ticket },
  });

export const unbindAccountWechatRequest = () =>
  contractRequest('DELETE', '/api/v1/account/wechat');

export const fetchProjectStats = (projectId: string): Promise<ProjectStats> =>
  contractRequest('GET', '/api/v1/projects/{projectId}/stats', {
    params: { projectId },
  });

export const fetchFamilyRemindersOverview = (
  projectId: string,
  windowDays?: number,
) =>
  contractRequest('GET', '/api/v1/projects/{projectId}/reminders', {
    params: { projectId },
    query: windowDays !== undefined ? { windowDays } : {},
  });

export type FamilyRemindersOverview = Awaited<
  ReturnType<typeof fetchFamilyRemindersOverview>
>;
export type LatestUpdateItem = FamilyRemindersOverview['latestUpdates'][number];

export const markFamilyRemindersRead = (projectId: string) =>
  contractRequest('POST', '/api/v1/projects/{projectId}/reminders/read', {
    params: { projectId },
  });

function extractArchiveFileName(contentDisposition: string | null): string {
  const fallback = `家族传世归档-${new Date().toISOString().slice(0, 10)}.zip`;
  if (!contentDisposition) return fallback;
  const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return fallback;
    }
  }
  const plainMatch = contentDisposition.match(/filename="([^"]+)"/i);
  if (plainMatch?.[1]) {
    return plainMatch[1].trim() || fallback;
  }
  return fallback;
}

/**
 * 下载家族传世归档包（流式 ZIP，ADR-0239）：
 * 仅 Owner / Editor 可触发，内含 GEDCOM 7.0 世系、谱文 Markdown、肖像与相册原图及 manifest.json。
 */
export async function downloadProjectHeritageArchive(
  projectId: string,
): Promise<{ fileName: string; sizeBytes: number }> {
  const url = `/api/v1/projects/${encodeURIComponent(projectId)}/archive`;
  const response = await fetch(url, {
    method: 'GET',
    credentials: 'include',
  });

  if (!response.ok) {
    let message = `导出归档包失败（HTTP ${response.status}）`;
    let code = 'INTERNAL';
    try {
      const payload = (await response.json()) as {
        ok?: boolean;
        code?: string;
        message?: string;
      };
      if (payload.ok === false && payload.message) {
        message = payload.message;
        if (payload.code) code = payload.code;
      }
    } catch {
      // Non-JSON error response; keep default message.
    }
    throw new ApiError(message, code, response.status);
  }

  const fileName = extractArchiveFileName(
    response.headers.get('content-disposition'),
  );
  const blob = await response.blob();
  downloadBlob(blob, fileName);
  return { fileName, sizeBytes: blob.size };
}

export interface HeritageArchiveRestoreStats {
  lineageCount: number;
  personCount: number;
  relationCount: number;
  eventCount: number;
  articleCount: number;
  portraitsRestored: number;
  galleryRestored: number;
}

export interface HeritageArchiveRestoreResult {
  project: ProjectRecord;
  stats: HeritageArchiveRestoreStats;
  warnings: string[];
}

/**
 * 上传家族传世归档包（.zip）并一键还原为独立新家族（ADR-0246）：
 * 以二进制流直传后端落盘解析，保持 2C2G 服务端 O(1) 堆内存。
 */
export async function importProjectHeritageArchive(
  file: File,
  options?: { name?: string },
): Promise<HeritageArchiveRestoreResult> {
  const params = new URLSearchParams();
  const trimmedName = options?.name?.trim();
  if (trimmedName) {
    params.set('name', trimmedName);
  }
  const qs = params.toString();
  const url = `/api/v1/projects/import-archive${qs ? `?${qs}` : ''}`;
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/zip',
    },
    body: file,
  });

  const payload = (await response.json().catch(() => null)) as
    | { ok: true; data: HeritageArchiveRestoreResult }
    | { ok: false; message?: string; details?: Record<string, unknown> }
    | null;

  if (!response.ok || !payload || !payload.ok) {
    const detailMsg =
      payload && !payload.ok && payload.details
        ? Object.values(payload.details)
            .flat()
            .find((v): v is string => typeof v === 'string' && v.trim().length > 0)
        : undefined;
    const msg =
      detailMsg ||
      (payload && !payload.ok && payload.message) ||
      `传世归档恢复失败（HTTP ${response.status}）`;
    throw new Error(msg);
  }

  return payload.data;
}
