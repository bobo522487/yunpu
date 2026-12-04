import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearch } from '@tanstack/react-router';
import AuthLayout from '../layouts/AuthLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, errorMessage } from '../../../lib/api';
import {
  acceptInviteRequest,
  createOrganizationRequest,
  sendSmsCodeRequest,
} from '../api';
import { useAuthStore } from '../useAuthStore';
import {
  acceptMyInviteByIdRequest,
  bindAccountPhoneRequest,
  updateAccountEmailRequest,
} from '../../dashboard/api';
import {
  useMyPendingInvitesQuery,
  useOrganizationProjectActions,
} from '../../dashboard/queries';

type MismatchGuidance = {
  expectedChannel: 'phone' | 'email';
  maskedTarget: string;
  organizationName?: string;
};

const ROLE_LABELS = {
  admin: '管理员',
  editor: '编辑者',
  viewer: '查看者',
} as const;

const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const status = useAuthStore((s) => s.status);
  const defaultOrganization = useAuthStore((s) => s.defaultOrganization);
  const refreshSession = useAuthStore((s) => s.refreshSession);
  const { switchOrganization } = useOrganizationProjectActions();

  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<MismatchGuidance | null>(null);
  const [bindPhone, setBindPhone] = useState('');
  const [bindCode, setBindCode] = useState('');
  const [bindEmail, setBindEmail] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const search = useSearch({ from: '/_authenticated/onboarding' });

  const pendingInvitesQuery = useMyPendingInvitesQuery({
    enabled: status === 'authenticated',
  });
  const pendingInvites = pendingInvitesQuery.data?.items ?? [];

  // 邀请链接 /invite/$token 跳转至此并预填令牌。
  useEffect(() => {
    if (search.invite) setToken(search.invite);
  }, [search.invite]);

  if (status === 'anonymous') {
    return <Navigate to="/login" search={{ redirect: undefined }} replace />;
  }

  if (status === 'authenticated' && defaultOrganization && !search.invite) {
    // 带邀请链接进入时即使已有组织也允许兑换（spec 003 US3 场景 7）。
    return <Navigate to="/projects" replace />;
  }

  const completeOrganizationEntry = async (orgId?: string) => {
    await refreshSession();
    if (orgId) {
      await switchOrganization(orgId);
    }
    void navigate({ to: '/projects', replace: true });
  };

  const handleCreateOrg = async () => {
    setError(null);
    setNotice(null);
    setMismatch(null);
    setIsLoading(true);
    try {
      const result = await createOrganizationRequest(name.trim());
      await completeOrganizationEntry(result.organization.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsLoading(false);
    }
  };

  const handleAcceptToken = async (inviteToken: string) => {
    setError(null);
    setNotice(null);
    setMismatch(null);
    setIsLoading(true);
    try {
      const result = await acceptInviteRequest(inviteToken);
      if (result.status === 'pending_approval') {
        setNotice(
          `已向「${result.organizationName ?? '目标组织'}」提交加入申请，请等待管理员审批通过后进入。`,
        );
        return;
      }
      await completeOrganizationEntry(result.organization?.id);
    } catch (caught) {
      if (caught instanceof ApiError && caught.details && typeof caught.details === 'object') {
        const det = caught.details as {
          reason?: string;
          expectedChannel?: 'phone' | 'email';
          maskedTarget?: string;
          organizationName?: string;
        };
        if (
          det.reason === 'INVITE_IDENTITY_MISMATCH' &&
          det.expectedChannel &&
          det.maskedTarget
        ) {
          setMismatch({
            expectedChannel: det.expectedChannel,
            maskedTarget: det.maskedTarget,
            organizationName: det.organizationName,
          });
        }
      }
      setError(errorMessage(caught));
    } finally {
      setIsLoading(false);
    }
  };

  const handleAcceptPendingInvite = async (inviteId: string) => {
    setError(null);
    setNotice(null);
    setIsLoading(true);
    try {
      const result = await acceptMyInviteByIdRequest(inviteId);
      await completeOrganizationEntry(result.organization?.id);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendBindCode = async () => {
    setError(null);
    setSendingCode(true);
    try {
      const res = await sendSmsCodeRequest(bindPhone.trim(), 'bind_phone');
      setNotice(
        res.devCode
          ? `验证码已发送（开发模式验证码：${res.devCode}）`
          : '验证码已发送，请查收短信',
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSendingCode(false);
    }
  };

  const handleBindAndRetryAccept = async () => {
    if (!mismatch) return;
    setError(null);
    setIsLoading(true);
    try {
      if (mismatch.expectedChannel === 'phone') {
        await bindAccountPhoneRequest(bindPhone.trim(), bindCode.trim());
      } else {
        await updateAccountEmailRequest(bindEmail.trim());
      }
      await refreshSession();
      setMismatch(null);
      await handleAcceptToken(token.trim());
    } catch (caught) {
      setError(errorMessage(caught));
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      title={search.invite ? '加入家族工作区' : '开始使用'}
      subtitle={
        search.invite
          ? '确认邀请令牌即可加入对应组织。'
          : '你还没有可用的组织。创建一个新组织，或接受邀请。'
      }
    >
      {notice && (
        <div
          role="status"
          className="mb-4 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* 跨通道登录定向邀请补绑引导（ADR-0074） */}
      {mismatch && (
        <div className="mb-5 rounded-lg border border-primary/35 bg-primary/5 p-3.5 space-y-3">
          <div className="text-sm font-medium text-foreground">
            完成身份验证并加入
            {mismatch.organizationName ? `「${mismatch.organizationName}」` : ''}
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {mismatch.expectedChannel === 'phone'
              ? `该定向邀请绑定了手机号 ${mismatch.maskedTarget}。补充验证并绑定该手机号到当前账号后，将自动接受邀请。`
              : `该定向邀请绑定了邮箱 ${mismatch.maskedTarget}。将该邮箱绑定到当前账号后，将自动接受邀请。`}
          </p>

          {mismatch.expectedChannel === 'phone' ? (
            <div className="space-y-2.5">
              <Input
                placeholder="输入受邀 11 位手机号"
                value={bindPhone}
                onChange={(e) => setBindPhone(e.target.value)}
              />
              <div className="flex gap-2">
                <Input
                  placeholder="6 位短信验证码"
                  value={bindCode}
                  onChange={(e) => setBindCode(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={sendingCode || !bindPhone.trim()}
                  onClick={() => void handleSendBindCode()}
                >
                  {sendingCode ? '发送中…' : '获取验证码'}
                </Button>
              </div>
              <Button
                type="button"
                className="w-full"
                disabled={isLoading || !bindPhone.trim() || !bindCode.trim()}
                onClick={() => void handleBindAndRetryAccept()}
              >
                {isLoading ? '正在绑定并加入…' : '验证绑定并加入组织'}
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <Input
                type="email"
                placeholder="输入受邀邮箱地址"
                value={bindEmail}
                onChange={(e) => setBindEmail(e.target.value)}
              />
              <Button
                type="button"
                className="w-full"
                disabled={isLoading || !bindEmail.trim()}
                onClick={() => void handleBindAndRetryAccept()}
              >
                {isLoading ? '正在绑定并加入…' : '绑定邮箱并加入组织'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* 站内待处理邀请一键接受 */}
      {pendingInvites.length > 0 && (
        <div className="mb-5 rounded-lg border border-border bg-[var(--surface-subtle)] p-3.5 space-y-2.5">
          <div className="text-sm font-medium text-foreground">
            待接受的组织邀请
          </div>
          {pendingInvites.map((inv) => (
            <div
              key={inv.id}
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs"
            >
              <div>
                <div className="font-medium text-foreground">
                  {inv.organizationName}
                </div>
                <div className="text-muted-foreground">
                  角色：{ROLE_LABELS[inv.role]}
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={isLoading}
                onClick={() => void handleAcceptPendingInvite(inv.id)}
              >
                接受加入
              </Button>
            </div>
          ))}
        </div>
      )}

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleAcceptToken(token.trim());
        }}
      >
        <h2 className="text-sm font-semibold text-foreground">接受邀请</h2>
        <div className="space-y-2">
          <Label htmlFor="inviteToken">邀请 token</Label>
          <Input
            id="inviteToken"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            required
          />
        </div>
        <Button
          type="submit"
          variant={search.invite ? 'default' : 'outline'}
          className="w-full"
          disabled={isLoading}
        >
          {isLoading ? '正在接受...' : '接受邀请'}
        </Button>
      </form>

      {!search.invite && (
        <>
          <div className="my-6 border-t border-border" />
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleCreateOrg();
            }}
          >
            <h2 className="text-sm font-semibold text-foreground">创建组织</h2>
            <div className="space-y-2">
              <Label htmlFor="organizationName">组织名</Label>
              <Input
                id="organizationName"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? '正在创建...' : '创建并进入工作区'}
            </Button>
          </form>
        </>
      )}
    </AuthLayout>
  );
};

export default OnboardingPage;
