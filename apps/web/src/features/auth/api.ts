import type {
  AcceptInvitePayload,
  AccountRecord,
  SessionDataPayload,
  SmsPurpose,
  SmsSendResult,
  WechatQrInit,
  WechatQrStatus,
} from '@yunpu/shared';
import { contractRequest } from '../../lib/contract-client';

export type AuthUser = AccountRecord;
export type {
  SmsPurpose,
  SmsSendResult,
  WechatQrInit,
  WechatQrStatus,
};

export type SessionPayload = SessionDataPayload;
export type SignInPayload = Awaited<ReturnType<typeof signInRequest>>;
export type SignUpPayload = Awaited<ReturnType<typeof signUpRequest>>;
export type InviteResult = SignInPayload['invite'];

export const fetchSession = () => contractRequest('GET', '/api/v1/auth/session');

export const signInRequest = (email: string, password: string) =>
  contractRequest('POST', '/api/v1/auth/sign-in', {
    body: { email, password },
  });

export const signUpRequest = (
  email: string,
  password: string,
  inviteToken?: string,
) =>
  contractRequest('POST', '/api/v1/auth/sign-up', {
    body: { email, password, inviteToken: inviteToken || undefined },
  });

export const sendSmsCodeRequest = (
  phone: string,
  purpose: SmsPurpose = 'login',
) =>
  contractRequest('POST', '/api/v1/auth/sms/send', {
    body: { phone, purpose },
  });

export const signInWithSmsRequest = (
  phone: string,
  code: string,
  inviteToken?: string,
) =>
  contractRequest('POST', '/api/v1/auth/sms/sign-in', {
    body: { phone, code, inviteToken: inviteToken || undefined },
  });

export const resetPasswordBySmsRequest = (
  phone: string,
  code: string,
  newPassword: string,
) =>
  contractRequest('POST', '/api/v1/auth/sms/reset-password', {
    body: { phone, code, newPassword },
  });

export const createWechatQrRequest = (
  inviteToken?: string,
  purpose: 'login' | 'bind' = 'login',
) =>
  contractRequest('POST', '/api/v1/auth/wechat/qr', {
    body: { inviteToken: inviteToken || undefined, purpose },
  });

export const pollWechatQrRequest = (ticket: string) =>
  contractRequest('GET', '/api/v1/auth/wechat/qr/{ticket}', {
    params: { ticket },
  });

export const triggerWechatDevActionRequest = (
  ticket: string,
  action: 'scan' | 'confirm',
  nickname?: string,
) =>
  contractRequest('POST', '/api/v1/auth/wechat/dev-action', {
    body: { ticket, action, nickname },
  });

export const signOutRequest = () =>
  contractRequest('POST', '/api/v1/auth/sign-out');

export const acceptInviteRequest = (
  token: string,
): Promise<AcceptInvitePayload> =>
  contractRequest('POST', '/api/v1/invites/accept', {
    body: { token },
  });
