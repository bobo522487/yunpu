import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { KeyRound, Mail, MessageSquare, QrCode } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { SignInPayload, SignUpPayload } from '../api';
import { PasswordAuthForm } from '../components/PasswordAuthForm';
import { SmsLoginForm } from '../components/SmsLoginForm';
import { WechatQrPanel } from '../components/WechatQrPanel';
import AuthLayout from '../layouts/AuthLayout';
import { useAuthStore } from '../useAuthStore';

export type AuthTabKey = 'sms' | 'wechat' | 'password';

interface UnifiedAuthViewProps {
  initialTab?: AuthTabKey;
  initialPasswordMode?: 'login' | 'register';
  redirectTarget?: string;
  inviteToken?: string;
}

const AUTH_TABS: {
  key: AuthTabKey;
  label: string;
  icon: React.ElementType;
}[] = [
  { key: 'sms', label: '短信登录', icon: MessageSquare },
  { key: 'wechat', label: '微信扫码', icon: QrCode },
  { key: 'password', label: '密码登录', icon: KeyRound },
];

export const UnifiedAuthView: React.FC<UnifiedAuthViewProps> = ({
  initialTab = 'sms',
  initialPasswordMode = 'login',
  redirectTarget,
  inviteToken,
}) => {
  const navigate = useNavigate();
  const status = useAuthStore((s) => s.status);
  const onboarding = useAuthStore((s) => s.onboarding);
  const storeError = useAuthStore((s) => s.error);
  const completeExternalAuth = useAuthStore((s) => s.completeExternalAuth);
  const clearError = useAuthStore((s) => s.clearError);

  const [activeTab, setActiveTab] = useState<AuthTabKey>(initialTab);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);

  const navigateAfterAuth = useCallback(
    (isOnboarding: boolean) => {
      if (isOnboarding) {
        void navigate({ to: '/onboarding', replace: true });
        return;
      }
      if (redirectTarget) {
        void navigate({ href: redirectTarget, replace: true });
        return;
      }
      void navigate({ to: '/projects', replace: true });
    },
    [navigate, redirectTarget],
  );

  useEffect(() => {
    if (status === 'authenticated') {
      navigateAfterAuth(onboarding);
    }
  }, [status, onboarding, navigateAfterAuth]);

  if (status === 'authenticated') {
    return null;
  }

  const handleTabSelect = (next: AuthTabKey) => {
    setActiveTab(next);
    clearError();
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleTabSelect(AUTH_TABS[(idx + 1) % AUTH_TABS.length].key);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleTabSelect(
        AUTH_TABS[(idx - 1 + AUTH_TABS.length) % AUTH_TABS.length].key,
      );
    }
  };

  const formatInviteReasonNotice = (reason: string) =>
    reason === 'pending_approval'
      ? '加入申请已提交，等待管理员审批通过后即可进入该组织；已先为你准备好个人工作区。'
      : '邀请链接未能自动生效（可能已过期或绑定手机号/邮箱不匹配），已为你创建个人工作区。';

  const handleSignInSuccess = (payload: SignInPayload) => {
    if (payload.invite && !payload.invite.accepted && payload.invite.reason) {
      setInviteNotice(formatInviteReasonNotice(payload.invite.reason));
    }
    navigateAfterAuth(payload.onboarding);
  };

  const handleRegisterSuccess = (payload: SignUpPayload) => {
    if (payload.invite && !payload.invite.accepted && payload.invite.reason) {
      setInviteNotice(formatInviteReasonNotice(payload.invite.reason));
    }
    navigateAfterAuth(false);
  };

  const handleWechatAuthenticated = (payload: SignInPayload) => {
    completeExternalAuth(payload);
    navigateAfterAuth(payload.onboarding);
  };

  return (
    <AuthLayout
      title={inviteToken ? '登录并加入家族工作区' : '登录或注册云谱'}
      subtitle="支持短信免密、微信扫码与账号密码登录，未注册将自动建号"
    >
      <div className="space-y-5">
        {inviteToken && (
          <div className="rounded-lg border border-primary/25 bg-primary/8 px-3.5 py-2.5 text-[13px] text-foreground flex items-start gap-2">
            <Mail
              size={15}
              className="text-primary shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>受邀加入家族工作区，完成登录后将自动生效。</span>
          </div>
        )}

        {inviteNotice && (
          <div className="rounded-lg border border-border bg-[var(--surface-subtle)] px-3.5 py-2.5 text-[13px] text-muted-foreground">
            {inviteNotice}
          </div>
        )}

        {storeError && activeTab === 'wechat' && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
          >
            {storeError}
          </div>
        )}

        {/* 三通道无障碍分段切换 */}
        <div
          role="tablist"
          aria-label="选择登录方式"
          className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1 border border-border"
        >
          {AUTH_TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`auth-tab-${tab.key}`}
                aria-selected={selected}
                aria-controls={`auth-panel-${tab.key}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => handleTabSelect(tab.key)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={cn(
                  'h-10 rounded-md text-[13px] font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'bg-card text-foreground shadow-[var(--shadow-control)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* 对应通道面板 */}
        <div
          role="tabpanel"
          id={`auth-panel-${activeTab}`}
          aria-labelledby={`auth-tab-${activeTab}`}
        >
          {activeTab === 'sms' && (
            <SmsLoginForm
              inviteToken={inviteToken}
              onSuccess={handleSignInSuccess}
            />
          )}

          {activeTab === 'wechat' && (
            <WechatQrPanel
              inviteToken={inviteToken}
              onAuthenticated={handleWechatAuthenticated}
            />
          )}

          {activeTab === 'password' && (
            <PasswordAuthForm
              initialMode={initialPasswordMode}
              inviteToken={inviteToken}
              onLoginSuccess={handleSignInSuccess}
              onRegisterSuccess={handleRegisterSuccess}
            />
          )}
        </div>
      </div>
    </AuthLayout>
  );
};

const LoginPage: React.FC = () => {
  const search = useSearch({ from: '/login' });
  return (
    <UnifiedAuthView
      initialTab={search.tab ?? 'sms'}
      redirectTarget={search.redirect}
      inviteToken={search.invite}
    />
  );
};

export default LoginPage;
