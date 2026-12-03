import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/features/auth/useAuthStore';
import { changePasswordRequest } from '@/features/dashboard/api';
import { dashboardKeys, useAccountQuery } from '@/features/dashboard/queries';
import { errorMessage } from '@/lib/api';

const MIN_PASSWORD_LENGTH = 8;

/**
 * 账号安全页：
 * - 无密码账号（短信/微信首次注册）：支持免填旧密码直接设置初始登录密码；
 * - 已有密码账号：校验当前密码后修改登录密码。
 */
export function AccountSecurityPage() {
  const queryClient = useQueryClient();
  const { data: account } = useAccountQuery();
  const hasPassword = account?.hasPassword !== false;

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isTooShort =
    newPassword.length > 0 && newPassword.length < MIN_PASSWORD_LENGTH;
  const isConfirmMismatch =
    !hasPassword &&
    confirmPassword.length > 0 &&
    confirmPassword !== newPassword;

  const canSubmit = hasPassword
    ? !submitting &&
      currentPassword.length > 0 &&
      newPassword.length >= MIN_PASSWORD_LENGTH
    : !submitting &&
      newPassword.length >= MIN_PASSWORD_LENGTH &&
      confirmPassword === newPassword;

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await changePasswordRequest(
        hasPassword ? currentPassword : undefined,
        newPassword,
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      if (account) {
        queryClient.setQueryData(dashboardKeys.account(), {
          ...account,
          hasPassword: true,
        });
      }
      useAuthStore.getState().patchUser({ hasPassword: true });
      toast.success(hasPassword ? '密码已修改' : '登录密码已设置');
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4 border-t border-border pt-6">
      <div className="space-y-1.5">
        <h2 className="yp-h3 text-foreground">
          {hasPassword ? '登录安全' : '设置登录密码'}
        </h2>
        <p className="text-[12px] text-muted-foreground">
          {hasPassword
            ? '修改密码后，其他设备上的登录态不会立即失效。'
            : '当前账号通过短信或微信登录，尚未设置密码。设置后可使用「手机号 + 密码」登录。'}
        </p>
      </div>

      <div className="space-y-4">
        {hasPassword && (
          <div className="space-y-1.5">
            <Label htmlFor="account-current-password">当前密码</Label>
            <Input
              id="account-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="account-new-password">
            {hasPassword ? '新密码' : '登录密码'}
          </Label>
          <Input
            id="account-new-password"
            type="password"
            autoComplete="new-password"
            aria-invalid={isTooShort}
            aria-describedby={isTooShort ? 'new-password-error' : undefined}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          {isTooShort && (
            <p
              id="new-password-error"
              className="text-[12px] text-destructive"
            >
              新密码至少需要 8 个字符
            </p>
          )}
        </div>

        {!hasPassword && (
          <div className="space-y-1.5">
            <Label htmlFor="account-confirm-password">确认密码</Label>
            <Input
              id="account-confirm-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={isConfirmMismatch}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
            {isConfirmMismatch && (
              <p className="text-[12px] text-destructive">
                两次输入的密码不一致
              </p>
            )}
          </div>
        )}
      </div>

      {formError && (
        <p role="alert" className="text-[12px] text-destructive">
          {formError}
        </p>
      )}

      <Button
        onClick={() => {
          void handleSubmit();
        }}
        disabled={!canSubmit}
        className="cursor-pointer"
      >
        <KeyRound aria-hidden="true" className="mr-1.5 size-3.5" />
        {submitting
          ? '提交中…'
          : hasPassword
            ? '修改密码'
            : '设置登录密码'}
      </Button>
    </section>
  );
}
