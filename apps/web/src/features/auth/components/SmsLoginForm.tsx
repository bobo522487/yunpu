import React, { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../../lib/api';
import { sendSmsCodeRequest, type SignInPayload } from '../api';
import { useAuthStore } from '../useAuthStore';
import { OtpCodeInput } from './OtpCodeInput';

interface SmsLoginFormProps {
  /** 登录态 / 注册态（手机号未注册时均自动建号）。 */
  mode?: 'login' | 'register';
  inviteToken?: string;
  onSuccess: (payload: SignInPayload) => void;
}

const CN_PHONE_RE = /^1[3-9]\d{9}$/;

function normalizePhoneInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 11);
}

export const SmsLoginForm: React.FC<SmsLoginFormProps> = ({
  mode = 'login',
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

  const sendLabel = sending
    ? '发送中…'
    : cooldown > 0
      ? `${cooldown}s`
      : codeSent
        ? '重新发送'
        : '获取验证码';

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      {localError && (
        <div role="alert" className="yp-auth-error">
          {localError}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="sms-phone" className="yp-auth-label">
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
            id="sms-phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            value={phone}
            onChange={(e) => {
              setPhone(normalizePhoneInput(e.target.value));
              if (localError) setLocalError(null);
            }}
            className={`yp-auth-input tabular-nums ${
              localError && !isPhoneValid ? 'yp-auth-input--error' : ''
            }`}
            style={{ paddingLeft: 44 }}
            required
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="sms-otp-0" className="yp-auth-label">
            短信验证码
          </label>
          <button
            type="button"
            disabled={!isPhoneValid || cooldown > 0 || sending}
            onClick={() => void handleSendCode()}
            className="yp-auth-link text-[12px] font-medium tabular-nums"
          >
            {sendLabel}
          </button>
        </div>
        <OtpCodeInput
          idPrefix="sms-otp"
          tone="auth"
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
        {devCode && (
          <button
            type="button"
            onClick={() => {
              setCode(devCode);
              void submitCode(devCode);
            }}
            className="yp-auth-link self-start text-[12px] font-medium tabular-nums"
          >
            开发测试码 {devCode}（点击填入）
          </button>
        )}
      </div>

      <button
        type="submit"
        className="yp-auth-primary mt-2 cursor-pointer"
        disabled={submitting || !isPhoneValid || code.length !== 6}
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
