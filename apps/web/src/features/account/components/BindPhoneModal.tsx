import React, { useEffect, useState } from 'react';
import type { AccountRecord } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { sendSmsCodeRequest } from '@/features/auth/api';
import { OtpCodeInput } from '@/features/auth/components/OtpCodeInput';
import { bindAccountPhoneRequest } from '@/features/dashboard/api';
import { errorMessage } from '@/lib/api';

interface BindPhoneModalProps {
  open: boolean;
  isChange: boolean;
  onClose: () => void;
  onSuccess: (account: AccountRecord) => void;
}

const CN_PHONE_RE = /^1[3-9]\d{9}$/;

export const BindPhoneModal: React.FC<BindPhoneModalProps> = ({
  open,
  isChange,
  onClose,
  onSuccess,
}) => {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPhone('');
      setCode('');
      setCooldown(0);
      setDevCode(null);
      setError(null);
      setSending(false);
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const isPhoneValid = CN_PHONE_RE.test(phone);

  const handleSend = async () => {
    if (!isPhoneValid) {
      setError('请输入有效的 11 位中国大陆手机号');
      return;
    }
    if (cooldown > 0 || sending) return;
    setError(null);
    setSending(true);
    try {
      const res = await sendSmsCodeRequest(phone, 'bind_phone');
      setCooldown(res.cooldownSeconds);
      setDevCode(res.devCode ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const handleConfirm = async (targetCode = code) => {
    if (submitting) return;
    if (!isPhoneValid) {
      setError('请输入有效的 11 位中国大陆手机号');
      return;
    }
    if (!/^\d{6}$/.test(targetCode)) {
      setError('请输入完整的 6 位短信验证码');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const updated = await bindAccountPhoneRequest(phone, targetCode);
      onSuccess(updated);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} size="sm">
      <ModalHeader
        title={isChange ? '更换绑定手机号' : '绑定手机号'}
        subtitle="绑定后可使用短信验证码免密登录或找回密码"
        onClose={onClose}
      />
      <ModalBody className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
          >
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="bind-phone-input">
            {isChange ? '新手机号' : '手机号'}
          </Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-muted-foreground select-none"
              >
                +86
              </span>
              <Input
                id="bind-phone-input"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="请输入 11 位手机号"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value.replace(/\D/g, '').slice(0, 11));
                  if (error) setError(null);
                }}
                className="pl-11 h-10 tabular-nums"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={!isPhoneValid || cooldown > 0 || sending}
              onClick={() => void handleSend()}
              className="h-10 px-3 shrink-0 min-w-[98px] tabular-nums cursor-pointer"
            >
              {sending
                ? '发送中…'
                : cooldown > 0
                  ? `${cooldown}s`
                  : '获取验证码'}
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="bind-phone-otp-0">短信验证码</Label>
            {devCode && (
              <button
                type="button"
                onClick={() => {
                  setCode(devCode);
                  void handleConfirm(devCode);
                }}
                className="text-[12px] text-primary hover:underline font-medium tabular-nums cursor-pointer"
              >
                测试码 {devCode}（填入）
              </button>
            )}
          </div>
          <OtpCodeInput
            idPrefix="bind-phone-otp"
            value={code}
            onChange={(next) => {
              setCode(next);
              if (error) setError(null);
            }}
            onComplete={(completed) => {
              if (isPhoneValid) void handleConfirm(completed);
            }}
            disabled={submitting}
            hasError={Boolean(error)}
          />
        </div>
      </ModalBody>
      <ModalFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          取消
        </Button>
        <Button
          type="button"
          disabled={submitting || !isPhoneValid || code.length !== 6}
          onClick={() => void handleConfirm()}
        >
          {submitting ? '正在验证…' : isChange ? '确认更换' : '确认绑定'}
        </Button>
      </ModalFooter>
    </ModalShell>
  );
};
