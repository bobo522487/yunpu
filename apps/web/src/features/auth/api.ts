import type {
  AccountRecord,
  OrganizationSummary,
  SessionDataPayload,
  SmsPurpose,
  SmsSendResult,
  WechatQrInit,
  WechatQrStatus,
} from '@yunpu/shared';
import { apiRequest } from '../../lib/api';

export type AuthUser = AccountRecord;
export type {
  OrganizationSummary,
  SmsPurpose,
  SmsSendResult,
  WechatQrInit,
  WechatQrStatus,
};

export type SessionPayload = SessionDataPayload;

export type InviteResult = {
  accepted: boolean;
  reason?: 'email_mismatch' | 'expired' | 'revoked' | 'already_used';
};

export type SignUpPayload = {
  user: AuthUser;
  defaultOrganization: OrganizationSummary;
  invite?: InviteResult;
};

export type SignInPayload = {
  user: AuthUser;
  defaultOrganization: OrganizationSummary | null;
  onboarding: boolean;
  invite?: InviteResult;
};

export const fetchSession = () =>
  apiRequest<SessionPayload>('/api/v1/auth/session');

export const signInRequest = (email: string, password: string) =>
  apiRequest<SignInPayload>('/api/v1/auth/sign-in', {
    method: 'POST',
    body: { email, password },
  });

export const signUpRequest = (
  email: string,
  password: string,
  inviteToken?: string,
) =>
  apiRequest<SignUpPayload>('/api/v1/auth/sign-up', {
    method: 'POST',
    body: { email, password, inviteToken: inviteToken || undefined },
  });

export const sendSmsCodeRequest = (
  phone: string,
  purpose: SmsPurpose = 'login',
) =>
  apiRequest<SmsSendResult>('/api/v1/auth/sms/send', {
    method: 'POST',
    body: { phone, purpose },
  });

export const signInWithSmsRequest = (
  phone: string,
  code: string,
  inviteToken?: string,
) =>
  apiRequest<SignInPayload>('/api/v1/auth/sms/sign-in', {
    method: 'POST',
    body: { phone, code, inviteToken: inviteToken || undefined },
  });

export const resetPasswordBySmsRequest = (
  phone: string,
  code: string,
  newPassword: string,
) =>
  apiRequest<{ reset: true }>('/api/v1/auth/sms/reset-password', {
    method: 'POST',
    body: { phone, code, newPassword },
  });

export const createWechatQrRequest = (
  inviteToken?: string,
  purpose: 'login' | 'bind' = 'login',
) =>
  apiRequest<WechatQrInit>('/api/v1/auth/wechat/qr', {
    method: 'POST',
    body: { inviteToken: inviteToken || undefined, purpose },
  });

export const pollWechatQrRequest = (ticket: string) =>
  apiRequest<WechatQrStatus>(`/api/v1/auth/wechat/qr/${encodeURIComponent(ticket)}`);

export const triggerWechatDevActionRequest = (
  ticket: string,
  action: 'scan' | 'confirm',
  nickname?: string,
) =>
  apiRequest<WechatQrStatus>('/api/v1/auth/wechat/dev-action', {
    method: 'POST',
    body: { ticket, action, nickname },
  });

export const signOutRequest = () =>
  apiRequest<{ signedOut: boolean }>('/api/v1/auth/sign-out', {
    method: 'POST',
  });

export const createOrganizationRequest = (name: string) =>
  apiRequest<{ organization: OrganizationSummary }>('/api/v1/organizations', {
    method: 'POST',
    body: { name },
  });

export const acceptInviteRequest = (token: string) =>
  apiRequest<{
    organization: OrganizationSummary;
    defaultOrganizationChanged: boolean;
  }>('/api/v1/invites/accept', {
    method: 'POST',
    body: { token },
  });
