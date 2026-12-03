import React, { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
    <AuthLayout
      title="重置账号密码"
      subtitle="通过已绑定手机号的短信验证码设置新密码"
    >
      {done ? (
        <div className="space-y-5 text-center py-2">
          <div className="flex flex-col items-center gap-2">
            <CheckCircle2
              size={34}
              className="text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <h2 className="text-[16px] font-semibold text-foreground">
              密码已更新
            </h2>
            <p className="text-[13px] text-muted-foreground">
              你现在可以使用手机号和新密码登录云谱工作区。
            </p>
          </div>
          <Button asChild className="w-full h-11">
            <Link to="/login" search={{ tab: 'password' }}>
              返回密码登录
            </Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
            >
              {error}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="reset-phone">手机号</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-muted-foreground select-none"
                >
                  +86
                </span>
                <Input
                  id="reset-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="请输入绑定的 11 位手机号"
                  value={phone}
                  onChange={(e) => {
                    setPhone(normalizePhoneInput(e.target.value));
                    if (error) setError(null);
                  }}
                  className="pl-11 h-11 tabular-nums"
                  required
                />
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={!isPhoneValid || cooldown > 0 || sending}
                onClick={() => void handleSendCode()}
                className="h-11 px-3.5 shrink-0 min-w-[104px] tabular-nums cursor-pointer"
              >
                {sending
                  ? '发送中...'
                  : cooldown > 0
                    ? `${cooldown}s 后重发`
                    : '获取验证码'}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="reset-otp-0">短信验证码</Label>
              {devCode && (
                <button
                  type="button"
                  onClick={() => setCode(devCode)}
                  className="text-[12px] text-primary hover:underline font-medium tabular-nums cursor-pointer"
                >
                  开发测试码 {devCode}（填入）
                </button>
              )}
            </div>
            <OtpCodeInput
              idPrefix="reset-otp"
              value={code}
              onChange={(next) => {
                setCode(next);
                if (error) setError(null);
              }}
              disabled={submitting}
              hasError={Boolean(error)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="reset-password">新密码</Label>
            <div className="relative">
              <Input
                id="reset-password"
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="至少 8 位字符"
                autoComplete="new-password"
                className="h-11 pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff size={15} aria-hidden="true" />
                ) : (
                  <Eye size={15} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="reset-password-confirm">确认新密码</Label>
            <Input
              id="reset-password-confirm"
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="再次输入新密码"
              autoComplete="new-password"
              className="h-11"
              required
            />
          </div>

          <Button
            type="submit"
            className="w-full h-11 cursor-pointer"
            disabled={submitting}
          >
            {submitting ? '正在重置...' : '确认重置密码'}
          </Button>

          <div className="flex items-center justify-between text-[12px] text-muted-foreground pt-1">
            <span>纯邮箱账号请联系管理员协助重置</span>
            <Link to="/login" className="text-primary hover:underline font-medium">
              返回登录
            </Link>
          </div>
        </form>
      )}
    </AuthLayout>
  );
};

export default ForgotPasswordPage;
