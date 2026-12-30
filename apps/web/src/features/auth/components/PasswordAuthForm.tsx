import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Eye, EyeOff } from 'lucide-react';
import { errorMessage } from '../../../lib/api';
import type { SignInPayload, SignUpPayload } from '../api';
import { useAuthStore } from '../useAuthStore';

interface PasswordAuthFormProps {
  mode: 'login' | 'register';
  inviteToken?: string;
  onLoginSuccess: (payload: SignInPayload) => void;
  onRegisterSuccess: (payload: SignUpPayload) => void;
}

export const PasswordAuthForm: React.FC<PasswordAuthFormProps> = ({
  mode,
  inviteToken,
  onLoginSuccess,
  onRegisterSuccess,
}) => {
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const clearStoreError = useAuthStore((s) => s.clearError);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearStoreError();

    const trimmed = identifier.trim();
    if (!trimmed) {
      setLocalError(mode === 'login' ? '请输入邮箱或手机号' : '请输入邮箱地址');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setLocalError('密码至少需要 8 位字符');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const result = await signIn(trimmed, password);
        onLoginSuccess(result);
      } else {
        const result = await signUp(trimmed, password, inviteToken);
        onRegisterSuccess(result);
      }
    } catch (error) {
      setLocalError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {localError && (
        <div role="alert" className="yp-auth-error">
          {localError}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="password-identifier" className="yp-auth-label">
          {mode === 'login' ? '邮箱或手机号' : '电子邮件'}
        </label>
        <input
          id="password-identifier"
          type={mode === 'register' ? 'email' : 'text'}
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            if (localError) setLocalError(null);
          }}
          autoComplete={mode === 'login' ? 'username' : 'email'}
          className={`yp-auth-input ${localError ? 'yp-auth-input--error' : ''}`}
          required
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="password-secret" className="yp-auth-label">
            密码
          </label>
          {mode === 'login' && (
            <Link
              to="/forgot-password"
              className="yp-auth-link text-[12px] font-medium"
            >
              忘记密码？
            </Link>
          )}
        </div>
        <div className="relative">
          <input
            id="password-secret"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (localError) setLocalError(null);
            }}
            autoComplete={
              mode === 'login' ? 'current-password' : 'new-password'
            }
            minLength={mode === 'register' ? 8 : undefined}
            className={`yp-auth-input ${localError ? 'yp-auth-input--error' : ''}`}
            style={{ paddingRight: 40 }}
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? '隐藏密码' : '显示密码'}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md transition-colors cursor-pointer hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--auth-blue)]"
            style={{ color: 'var(--auth-ink-3)' }}
          >
            {showPassword ? (
              <EyeOff size={15} aria-hidden="true" />
            ) : (
              <Eye size={15} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <button
        type="submit"
        className="yp-auth-primary mt-2 cursor-pointer"
        disabled={submitting}
      >
        {submitting
          ? mode === 'login'
            ? '登录中…'
            : '注册中…'
          : mode === 'login'
            ? '登录'
            : '注册'}
      </button>
    </form>
  );
};
