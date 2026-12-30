import React, { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { errorMessage } from '../../../lib/api';
import { resetPasswordBySmsRequest, sendSmsCodeRequest } from '../api';
import { OtpCodeInput } from '../components/OtpCodeInput';
import AuthLayout from '../layouts/AuthLayout';

const CN_PHONE_RE = /^1[3-9]\d{9}$/;

function normalizePhoneInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 11);
}

const ForgotPasswordPage: React.FC = () => {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const isPhoneValid = CN_PHONE_RE.test(phone);

  const handleSendCode = async () => {
    if (!isPhoneValid) {
      setError('请输入有效的 11 位中国大陆手机号');
      return;
    }
    if (cooldown > 0 || sending) return;

    setError(null);
    setSending(true);
    try {
      const res = await sendSmsCodeRequest(phone, 'reset_password');
      setCooldown(res.cooldownSeconds);
      setDevCode(res.devCode ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isPhoneValid) {
      setError('请输入有效的 11 位中国大陆手机号');
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError('请输入完整的 6 位短信验证码');
      return;
    }
    if (newPassword.length < 8) {
      setError('新密码至少需要 8 位字符');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的密码不一致');
      return;
    }

    setSubmitting(true);
    try {
      await resetPasswordBySmsRequest(phone, code, newPassword);
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="重置密码">
      {done ? (
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <CheckCircle2
            size={34}
            className="text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <p className="m-0 text-[16px] font-semibold text-foreground">
            密码已更新
          </p>
          <Link
            to="/login"
            search={{ tab: 'password' }}
            className="yp-auth-primary flex cursor-pointer items-center justify-center"
          >
            返回登录
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
          {error && (
            <div role="alert" className="yp-auth-error">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="reset-phone" className="yp-auth-label">
              手机号
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 select-none text-[14px] font-medium"
                style={{ color: 'var(--auth-ink-3)' }}
              >
                +86
              </span>
              <input
                id="reset-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                value={phone}
                onChange={(e) => {
                  setPhone(normalizePhoneInput(e.target.value));
                  if (error) setError(null);
                }}
                className={`yp-auth-input tabular-nums ${
                  error && !isPhoneValid ? 'yp-auth-input--error' : ''
                }`}
                style={{ paddingLeft: 44 }}
                required
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="reset-otp-0" className="yp-auth-label">
                短信验证码
              </label>
              <button
                type="button"
                disabled={!isPhoneValid || cooldown > 0 || sending}
                onClick={() => void handleSendCode()}
                className="yp-auth-link text-[12px] font-medium tabular-nums"
              >
                {sending
                  ? '发送中…'
                  : cooldown > 0
                    ? `${cooldown}s`
                    : '获取验证码'}
              </button>
            </div>
            <OtpCodeInput
              idPrefix="reset-otp"
              tone="auth"
              value={code}
              onChange={(next) => {
                setCode(next);
                if (error) setError(null);
              }}
              disabled={submitting}
              hasError={Boolean(error)}
            />
            {devCode && (
              <button
                type="button"
                onClick={() => setCode(devCode)}
                className="yp-auth-link self-start text-[12px] font-medium tabular-nums"
              >
                开发测试码 {devCode}（填入）
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="reset-password" className="yp-auth-label">
              新密码
            </label>
            <div className="relative">
              <input
                id="reset-password"
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                className="yp-auth-input"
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

          <div className="flex flex-col gap-1.5">
            <label htmlFor="reset-password-confirm" className="yp-auth-label">
              确认新密码
            </label>
            <input
              id="reset-password-confirm"
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className="yp-auth-input"
              required
            />
          </div>

          <button
            type="submit"
            className="yp-auth-primary mt-2 cursor-pointer"
            disabled={submitting}
          >
            {submitting ? '重置中…' : '重置密码'}
          </button>

          <div className="text-center text-[14px] lg:text-left">
            <Link to="/login" className="yp-auth-link">
              返回登录
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
};

export default ForgotPasswordPage;
