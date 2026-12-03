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
import { updateAccountEmailRequest } from '@/features/dashboard/api';
import { errorMessage } from '@/lib/api';

interface BindEmailModalProps {
  open: boolean;
  initialEmail: string;
  onClose: () => void;
  onSuccess: (account: AccountRecord) => void;
}

export const BindEmailModal: React.FC<BindEmailModalProps> = ({
  open,
  initialEmail,
  onClose,
  onSuccess,
}) => {
  const [email, setEmail] = useState(initialEmail);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEmail(initialEmail);
      setError(null);
      setSubmitting(false);
    }
  }, [open, initialEmail]);

  const trimmed = email.trim();
  const isDirty = trimmed.length > 0 && trimmed.toLowerCase() !== initialEmail.toLowerCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const updated = await updateAccountEmailRequest(trimmed);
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
        title={initialEmail ? '修改邮箱' : '绑定邮箱'}
        subtitle="邮箱作为可选联系方式，也可配合密码登录工作区"
        onClose={onClose}
      />
      <form onSubmit={handleSubmit}>
        <ModalBody className="space-y-3">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive"
            >
              {error}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="bind-email-input">邮箱地址</Label>
            <Input
              id="bind-email-input"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              className="h-10"
              required
            />
          </div>
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" disabled={!isDirty || submitting}>
            {submitting ? '保存中…' : '保存邮箱'}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
