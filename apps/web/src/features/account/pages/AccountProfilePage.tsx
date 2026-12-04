import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AccountRecord } from '@yunpu/shared';
import { Mail, QrCode, Save, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuthStore } from '@/features/auth/useAuthStore';
import {
  unbindAccountWechatRequest,
  updateAccountRequest,
} from '@/features/dashboard/api';
import PageError from '@/features/dashboard/components/PageError';
import PageSkeleton from '@/features/dashboard/components/PageSkeleton';
import { dashboardKeys, useAccountQuery } from '@/features/dashboard/queries';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { BindEmailModal } from '../components/BindEmailModal';
import { BindPhoneModal } from '../components/BindPhoneModal';
import { BindWechatModal } from '../components/BindWechatModal';

function maskPhone(phone: string): string {
  if (/^1\d{10}$/.test(phone)) {
    return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
  }
  return phone;
}

/**
 * 个人资料页：
 * 面向国内使用习惯，顶部展示身份头像与显示名，主体按优先级呈现「手机号 → 微信账号 → 邮箱（可选）」登录与联系方式。
 */
export function AccountProfilePage() {
  const queryClient = useQueryClient();
  const { data: account, isPending, error, refetch } = useAccountQuery();
  const [draftName, setDraftName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [wechatModalOpen, setWechatModalOpen] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [unbindDialogOpen, setUnbindDialogOpen] = useState(false);
  const [unbindingWechat, setUnbindingWechat] = useState(false);

  if (isPending) {
    return <PageSkeleton variant="form" />;
  }

  if (error) {
    return (
      <PageError
        message={errorMessage(error)}
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  const originalName = account?.name ?? '';
  const displayName = draftName ?? originalName;
  const initial = (originalName.trim().slice(0, 1) || '云').toUpperCase();
  const isDirty =
    draftName !== null &&
    draftName !== originalName &&
    draftName.trim().length > 0;

  const phoneNumber = account?.phoneNumber ?? null;
  const wechatBound = Boolean(account?.wechatBound);
  const email = account?.email ?? '';
  const hasPassword = account?.hasPassword !== false;
  const canUnbindWechat = Boolean(phoneNumber) || (Boolean(email) && hasPassword);

  const syncAccount = (updated: AccountRecord) => {
    queryClient.setQueryData(dashboardKeys.account(), updated);
    const store = useAuthStore.getState();
    store.setUserName(updated.name);
    store.patchUser({
      name: updated.name,
      email: updated.email,
      phoneNumber: updated.phoneNumber ?? null,
      wechatBound: updated.wechatBound,
      hasPassword: updated.hasPassword,
    });
  };

  const handleSave = async () => {
    if (!isDirty || saving) return;

    setSaving(true);
    setSaveError(null);
    try {
      const result = await updateAccountRequest(displayName.trim());
      syncAccount(result);
      setDraftName(null);
      toast.success('已保存更改');
    } catch (saveFailure) {
      setSaveError(errorMessage(saveFailure));
    } finally {
      setSaving(false);
    }
  };

  const handleUnbindWechat = async () => {
    if (unbindingWechat) return;
    setUnbindingWechat(true);
    try {
      const updated = await unbindAccountWechatRequest();
      syncAccount(updated);
      setUnbindDialogOpen(false);
      toast.success('已解绑微信账号');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUnbindingWechat(false);
    }
  };

  const primaryBadgeText = phoneNumber
    ? maskPhone(phoneNumber)
    : wechatBound
      ? '微信扫码账号'
      : email || '云谱账号';

  return (
    <div className="space-y-8 border-t border-border pt-6">
      {/* 1. 身份与显示名 */}
      <section className="space-y-4">
        <div className="flex items-center gap-3.5">
          <Avatar className="h-12 w-12 border border-border">
            <AvatarFallback className="bg-[var(--surface-subtle)] text-foreground text-[16px] font-semibold">
              {initial}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h2 className="yp-h3 text-foreground truncate">
              {originalName || '未命名用户'}
            </h2>
            <p className="text-[12px] text-muted-foreground tabular-nums truncate">
              {primaryBadgeText}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="account-display-name">显示名</Label>
          <div className="flex gap-2">
            <Input
              id="account-display-name"
              value={displayName}
              onChange={(event) => setDraftName(event.target.value)}
            />
            <Button
              size="sm"
              onClick={() => {
                void handleSave();
              }}
              disabled={!isDirty || saving}
              className="cursor-pointer shrink-0"
            >
              <Save aria-hidden="true" className="mr-1.5 size-3.5" />
              {saving ? '保存中…' : '保存'}
            </Button>
          </div>
          {saveError && (
            <p role="alert" className="text-[12px] text-destructive">
              {saveError}
            </p>
          )}
        </div>
      </section>

      {/* 2. 登录方式与联系方式（国内优先级：手机号 → 微信 → 邮箱） */}
      <section className="space-y-3 border-t border-border pt-6">
        <div className="space-y-1">
          <h3 className="yp-h3 text-foreground">登录方式与联系方式</h3>
          <p className="text-[12px] text-muted-foreground">
            优先推荐绑定手机号与微信，便于短信免密或扫码快速登录工作区。
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card divide-y divide-border">
          {/* 手机号 */}
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] border border-border flex items-center justify-center shrink-0 mt-0.5 text-foreground/80">
                <Smartphone size={16} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-medium text-foreground">
                    手机号
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                      phoneNumber
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {phoneNumber ? '已绑定' : '未绑定'}
                  </span>
                </div>
                <p className="text-[12px] text-muted-foreground tabular-nums truncate">
                  {phoneNumber
                    ? `${maskPhone(phoneNumber)} · 支持短信免密登录与找回密码`
                    : '绑定后可通过短信验证码直接登录'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant={phoneNumber ? 'outline' : 'default'}
              onClick={() => setPhoneModalOpen(true)}
              className="shrink-0 cursor-pointer"
            >
              {phoneNumber ? '更换' : '绑定手机'}
            </Button>
          </div>

          {/* 微信账号 */}
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] border border-border flex items-center justify-center shrink-0 mt-0.5 text-foreground/80">
                <QrCode size={16} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-medium text-foreground">
                    微信账号
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                      wechatBound
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {wechatBound ? '已绑定' : '未绑定'}
                  </span>
                </div>
                <p className="text-[12px] text-muted-foreground truncate">
                  {wechatBound
                    ? canUnbindWechat
                      ? '已关联微信，支持网页扫码一键登录'
                      : '当前唯一登录方式，绑定手机号后可解绑'
                    : '绑定后可使用微信「扫一扫」快速登录'}
                </p>
              </div>
            </div>
            {wechatBound ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canUnbindWechat}
                title={
                  canUnbindWechat
                    ? '解绑当前微信账号'
                    : '请先绑定手机号（或邮箱与密码）后再解绑微信'
                }
                onClick={() => setUnbindDialogOpen(true)}
                className="shrink-0 cursor-pointer"
              >
                解绑
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setWechatModalOpen(true)}
                className="shrink-0 cursor-pointer"
              >
                绑定微信
              </Button>
            )}
          </div>

          {/* 邮箱（可选次级联系方式） */}
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[var(--surface-subtle)] border border-border flex items-center justify-center shrink-0 mt-0.5 text-foreground/80">
                <Mail size={16} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-medium text-foreground">
                    邮箱
                  </span>
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-muted text-muted-foreground">
                    可选
                  </span>
                </div>
                <p className="text-[12px] text-muted-foreground truncate">
                  {email || '未绑定（用于接收协作邀请或邮箱密码登录）'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setEmailModalOpen(true)}
              className="shrink-0 cursor-pointer"
            >
              {email ? '修改' : '绑定邮箱'}
            </Button>
          </div>
        </div>
      </section>

      <BindPhoneModal
        open={phoneModalOpen}
        isChange={Boolean(phoneNumber)}
        onClose={() => setPhoneModalOpen(false)}
        onSuccess={(updated) => {
          syncAccount(updated);
          toast.success(phoneNumber ? '手机号已更换' : '手机号已绑定');
        }}
      />

      <BindWechatModal
        open={wechatModalOpen}
        onClose={() => setWechatModalOpen(false)}
        onSuccess={(updated) => {
          syncAccount(updated);
          toast.success('微信账号已绑定');
        }}
      />

      <BindEmailModal
        open={emailModalOpen}
        initialEmail={email}
        onClose={() => setEmailModalOpen(false)}
        onSuccess={(updated) => {
          syncAccount(updated);
          toast.success(email ? '邮箱已更新' : '邮箱已绑定');
        }}
      />

      <ConfirmDialog
        open={unbindDialogOpen}
        onOpenChange={setUnbindDialogOpen}
        title="确认解绑微信？"
        desc="解绑后将无法使用该微信扫码登录此云谱账号，后续可随时重新绑定。"
        confirmText="确认解绑"
        cancelBtnText="取消"
        destructive
        isLoading={unbindingWechat}
        handleConfirm={() => {
          void handleUnbindWechat();
        }}
      />
    </div>
  );
}
