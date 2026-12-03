import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '../../../lib/api';
import type { SignInPayload, SignUpPayload } from '../api';
import { useAuthStore } from '../useAuthStore';

interface PasswordAuthFormProps {
  initialMode?: 'login' | 'register';
  inviteToken?: string;
  onLoginSuccess: (payload: SignInPayload) => void;
  onRegisterSuccess: (payload: SignUpPayload) => void;
}

export const PasswordAuthForm: React.FC<PasswordAuthFormProps> = ({
  initialMode = 'login',
  inviteToken,
  onLoginSuccess,
  onRegisterSuccess,
}) => {
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const clearStoreError = useAuthStore((s) => s.clearError);

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setLocalError(null);
    clearStoreError();
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearStoreError();

    const trimmed = identifier.trim();
    if (!trimmed) {
      setLocalError(mode === 'login' ? '请输入邮箱或手机号' : '请输入邮箱地址');
      return;
    }

    if (mode === 'register') {
      if (password.length < 8) {
        setLocalError('密码至少需要 8 位字符');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('两次输入的密码不一致');
        return;
      }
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
    <form onSubmit={handleSubmit} className="space-y-4">
      {localError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
        >
          {localError}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="password-identifier">
          {mode === 'login' ? '邮箱或手机号' : '邮箱地址'}
        </Label>
        <Input
          id="password-identifier"
          type={mode === 'register' ? 'email' : 'text'}
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            if (localError) setLocalError(null);
          }}
          placeholder={
            mode === 'login' ? '输入邮箱或 11 位手机号' : 'name@example.com'
          }
          autoComplete={mode === 'login' ? 'username' : 'email'}
          className="h-11"
          required
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password-secret">密码</Label>
          {mode === 'login' && (
            <Link
              to="/forgot-password"
              className="text-[12px] text-primary hover:underline font-medium"
            >
              忘记密码？
            </Link>
          )}
        </div>
        <div className="relative">
          <Input
            id="password-secret"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder={mode === 'register' ? '至少 8 位字符' : '请输入密码'}
            autoComplete={
              mode === 'login' ? 'current-password' : 'new-password'
            }
            minLength={mode === 'register' ? 8 : undefined}
            className="h-11 pr-10"
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? '隐藏密码' : '显示密码'}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {showPassword ? (
              <EyeOff size={15} aria-hidden="true" />
            ) : (
              <Eye size={15} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mode === 'register' && (
        <div className="space-y-2">
          <Label htmlFor="password-confirm">确认密码</Label>
          <Input
            id="password-confirm"
            type={showPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder="再次输入密码"
            autoComplete="new-password"
            minLength={8}
            className="h-11"
            required
          />
        </div>
      )}

      <Button
        type="submit"
        className="w-full h-11 cursor-pointer"
        disabled={submitting}
      >
        {submitting
          ? mode === 'login'
            ? '正在登录...'
            : '正在创建账号...'
          : mode === 'login'
            ? '登录工作区'
            : '创建邮箱账号'}
      </Button>

      <div className="text-center text-[13px] pt-1">
        {mode === 'login' ? (
          <>
            <span className="text-muted-foreground">希望使用邮箱注册？</span>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className="ml-1 font-medium text-primary hover:underline cursor-pointer"
            >
              邮箱注册
            </button>
          </>
        ) : (
          <>
            <span className="text-muted-foreground">已有账号？</span>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="ml-1 font-medium text-primary hover:underline cursor-pointer"
            >
              返回密码登录
            </button>
          </>
        )}
      </div>
    </form>
  );
};
