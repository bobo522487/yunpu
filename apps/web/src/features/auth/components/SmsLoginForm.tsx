import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '../../../lib/api';
import { sendSmsCodeRequest, type SignInPayload } from '../api';
import { useAuthStore } from '../useAuthStore';
import { OtpCodeInput } from './OtpCodeInput';

interface SmsLoginFormProps {
  inviteToken?: string;
  onSuccess: (payload: SignInPayload) => void;
}

const CN_PHONE_RE = /^1[3-9]\d{9}$/;

function normalizePhoneInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 11);
}

export const SmsLoginForm: React.FC<SmsLoginFormProps> = ({
  inviteToken,
  onSuccess,
}) => {
  const signInWithSms = useAuthStore((s) => s.signInWithSms);
  const clearStoreError = useAuthStore((s) => s.clearError);

  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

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
      setLocalError('请输入有效的 11 位中国大陆手机号');
      return;
    }
    if (cooldown > 0 || sending) return;

    setLocalError(null);
    clearStoreError();
    setSending(true);
    try {
      const res = await sendSmsCodeRequest(phone, 'login');
      setCodeSent(true);
      setCooldown(res.cooldownSeconds);
      setDevCode(res.devCode ?? null);
    } catch (error) {
      setLocalError(errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const submitCode = useCallback(
    async (targetCode: string) => {
      if (submitting) return;
      if (!CN_PHONE_RE.test(phone)) {
        setLocalError('请输入有效的 11 位中国大陆手机号');
        return;
      }
      if (!/^\d{6}$/.test(targetCode)) {
        setLocalError('请输入完整的 6 位数字验证码');
        return;
      }

      setLocalError(null);
      clearStoreError();
      setSubmitting(true);
      try {
        const payload = await signInWithSms(phone, targetCode, inviteToken);
        onSuccess(payload);
      } catch (error) {
        setLocalError(errorMessage(error));
      } finally {
        setSubmitting(false);
      }
    },
    [phone, inviteToken, submitting, signInWithSms, clearStoreError, onSuccess],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitCode(code);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {localError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
        >
          {localError}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="sms-phone">手机号</Label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-muted-foreground select-none"
            >
              +86
            </span>
            <Input
              id="sms-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="请输入 11 位手机号"
              value={phone}
              onChange={(e) => {
                setPhone(normalizePhoneInput(e.target.value));
                if (localError) setLocalError(null);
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
                : codeSent
                  ? '重新发送'
                  : '获取验证码'}
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="sms-otp-0">短信验证码</Label>
          {devCode && (
            <button
              type="button"
              onClick={() => {
                setCode(devCode);
                void submitCode(devCode);
              }}
              className="text-[12px] text-primary hover:underline font-medium tabular-nums cursor-pointer"
            >
              开发测试码 {devCode}（点击填入）
            </button>
          )}
        </div>
        <OtpCodeInput
          idPrefix="sms-otp"
          value={code}
          onChange={(next) => {
            setCode(next);
            if (localError) setLocalError(null);
          }}
          onComplete={(completed) => {
            if (isPhoneValid) {
              void submitCode(completed);
            }
          }}
          disabled={submitting}
          hasError={Boolean(localError)}
        />
      </div>

      <Button
        type="submit"
        className="w-full h-11 cursor-pointer"
        disabled={submitting || !isPhoneValid || code.length !== 6}
      >
        {submitting ? '正在验证登录...' : '验证并登录'}
      </Button>

      <p className="text-[12px] text-muted-foreground text-center leading-relaxed">
        未注册手机号验证通过后将自动创建云谱账号
      </p>
    </form>
  );
};
