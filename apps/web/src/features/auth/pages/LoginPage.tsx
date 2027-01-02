import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { SignInPayload } from '../api';
import { PasswordAuthForm } from '../components/PasswordAuthForm';
import { SmsLoginForm } from '../components/SmsLoginForm';
import { WechatGlyph } from '../components/WechatGlyph';
import { WechatQrPanel } from '../components/WechatQrPanel';
import AuthLayout from '../layouts/AuthLayout';
import { useAuthStore } from '../useAuthStore';

export type AuthMethod = 'sms' | 'password';

interface UnifiedAuthViewProps {
  initialMethod?: AuthMethod;
  initialWechatOpen?: boolean;
  redirectTarget?: string;
  inviteToken?: string;
}

/**
 * 统一登录 / 注册视图（ADR-0222、ADR-0245）：
 * 顶部微信扫码登录 / 注册（未注册自动建号）+「或」+ 手机号验证码登录 / 注册（默认），
 * 次级入口保留「密码登录」兼容存量邮箱/已设密码账号，不再提供公开邮箱注册。
 */
export const UnifiedAuthView: React.FC<UnifiedAuthViewProps> = ({
  initialMethod = 'sms',
  initialWechatOpen = false,
  redirectTarget,
  inviteToken,
}) => {
  const navigate = useNavigate();
  const status = useAuthStore((s) => s.status);
  const storeError = useAuthStore((s) => s.error);
  const completeExternalAuth = useAuthStore((s) => s.completeExternalAuth);
  const clearError = useAuthStore((s) => s.clearError);

  const [method, setMethod] = useState<AuthMethod>(initialMethod);
  const [wechatOpen, setWechatOpen] = useState(initialWechatOpen);
  const [localError, setLocalError] = useState<string | null>(null);

  const navigateAfterAuth = useCallback(() => {
    if (redirectTarget) {
      void navigate({ href: redirectTarget, replace: true });
      return;
    }
    void navigate({ to: '/projects', replace: true });
  }, [navigate, redirectTarget]);

  useEffect(() => {
    if (status === 'authenticated') {
      navigateAfterAuth();
    }
  }, [status, navigateAfterAuth]);

  if (status === 'authenticated') {
    return null;
  }

  const handleSignInSuccess = (_payload: SignInPayload) => {
    navigateAfterAuth();
  };

  const handleWechatAuthenticated = (payload: SignInPayload) => {
    completeExternalAuth(payload);
    navigateAfterAuth();
  };

  const handleToggleWechat = () => {
    setWechatOpen((prev) => !prev);
    setLocalError(null);
    clearError();
  };

  const handleToggleMethod = () => {
    setMethod((prev) => (prev === 'sms' ? 'password' : 'sms'));
    setLocalError(null);
    clearError();
  };

  const errorText = localError || storeError;

  return (
    <AuthLayout title="登录 / 注册天天族谱">
      <div className="flex flex-col">
        {inviteToken && (
          <div
            className="mb-5 rounded-lg px-3 py-2 text-[13px]"
            style={{
              background: 'var(--auth-surface)',
              color: 'var(--auth-ink-2)',
              boxShadow: 'var(--auth-shadow-border)',
            }}
          >
            受邀加入家族
          </div>
        )}

        {errorText && (
          <div role="alert" className="yp-auth-error mb-4">
            {errorText}
          </div>
        )}

        {/* 微信服务商按钮（点击展开内联扫码面板，未注册自动建号） */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={wechatOpen}
            onClick={handleToggleWechat}
            className="yp-auth-provider-btn cursor-pointer"
          >
            <WechatGlyph size={18} className="text-[#07c160]" />
            微信扫码登录 / 注册
          </button>
          {wechatOpen && (
            <WechatQrPanel
              inviteToken={inviteToken}
              onAuthenticated={handleWechatAuthenticated}
            />
          )}
        </div>

        {/* 分隔线 */}
        <div
          className="my-6 flex items-center gap-3 text-[12px]"
          style={{ color: 'var(--auth-ink-3)' }}
        >
          <span
            className="h-px flex-1"
            style={{
              background: 'color-mix(in oklab, var(--auth-ink) 10%, transparent)',
            }}
          />
          或
          <span
            className="h-px flex-1"
            style={{
              background: 'color-mix(in oklab, var(--auth-ink) 10%, transparent)',
            }}
          />
        </div>

        {method === 'sms' ? (
          <SmsLoginForm
            inviteToken={inviteToken}
            onSuccess={handleSignInSuccess}
          />
        ) : (
          <PasswordAuthForm onLoginSuccess={handleSignInSuccess} />
        )}

        {/* 密码登录 / 验证码登录次级通道切换 */}
        <div className="mt-4 flex justify-center lg:justify-start">
          <button
            type="button"
            onClick={handleToggleMethod}
            className="yp-auth-link text-[13px] font-medium"
          >
            {method === 'sms' ? '密码登录' : '验证码登录 / 注册'}
          </button>
        </div>
      </div>
    </AuthLayout>
  );
};

const LoginPage: React.FC = () => {
  const search = useSearch({ from: '/login' });
  const initialMethod: AuthMethod =
    search.tab === 'password' ? 'password' : 'sms';
  return (
    <UnifiedAuthView
      initialMethod={initialMethod}
      initialWechatOpen={search.tab === 'wechat'}
      redirectTarget={search.redirect}
      inviteToken={search.invite}
    />
  );
};

export default LoginPage;
