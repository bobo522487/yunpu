import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { EDUCATION_LEVEL_OPTIONS, type AccountRecord } from '@yunpu/shared';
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
import {
  ACCOUNT_PROFILE_SEX_OPTIONS,
  type AccountProfileFieldErrors,
  type AccountProfileFormDraft,
  type AccountProfileSex,
  buildAccountProfileDraft,
  isAccountProfileDirty,
  toUpdateAccountPayload,
  validateAccountProfileFields,
} from '../domain/accountProfileForm';

const SELECT_CLASS =
  'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

function maskPhone(phone: string): string {
  if (/^1\d{10}$/.test(phone)) {
    return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
  }
  return phone;
}

/**
 * 个人资料页（ADR-0140）：
 * 顶部展示身份头像与完整个人资料三段表单（重要资料 / 基本资料 / 传记，与加入申请资料 1:1 对齐），
 * 下方保留「手机号 → 微信账号 → 邮箱（可选）」登录凭据绑定区。
 */
export function AccountProfilePage() {
  const queryClient = useQueryClient();
  const { data: account, isPending, error, refetch } = useAccountQuery();
  const [draft, setDraft] = useState<AccountProfileFormDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AccountProfileFieldErrors>({});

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

  const baseline = buildAccountProfileDraft(account);
  const form = draft ?? baseline;
  const originalName = account?.name ?? '';
  const initial = (originalName.trim().slice(0, 1) || '云').toUpperCase();
  const isDirty = draft !== null && isAccountProfileDirty(form, baseline);

  const phoneNumber = account?.phoneNumber ?? null;
  const wechatBound = Boolean(account?.wechatBound);
  const email = account?.email ?? '';
  const hasPassword = account?.hasPassword !== false;
  const canUnbindWechat = Boolean(phoneNumber) || (Boolean(email) && hasPassword);

  const patchField = <K extends keyof AccountProfileFormDraft>(
    key: K,
    value: AccountProfileFormDraft[K],
  ) => {
    setSaveError(null);
    if (key === 'name' || key === 'sex' || key === 'birthDate') {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
    setDraft((prev) => ({ ...(prev ?? baseline), [key]: value }));
  };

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
    if (saving) return;
    const errors = validateAccountProfileFields(form);
    const firstInvalidId = errors.name
      ? 'account-display-name'
      : errors.sex
        ? 'account-sex'
        : errors.birthDate
          ? 'account-birth-date'
          : null;
    if (firstInvalidId) {
      setSaveError(null);
      setFieldErrors(errors);
      document.getElementById(firstInvalidId)?.focus();
      return;
    }

    setFieldErrors({});
    setSaving(true);
    setSaveError(null);
    try {
      const result = await updateAccountRequest(toUpdateAccountPayload(form));
      syncAccount(result);
      setDraft(null);
      toast.success('已保存个人资料');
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
      {/* 1. 身份头与个人资料表单（重要资料 / 基本资料 / 传记） */}
      <section className="space-y-6">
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

        <form
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          noValidate
        >
          {/* 重要资料 */}
          <div className="space-y-4 rounded-xl border border-border bg-card p-5">
            <h3 className="text-[14px] font-semibold text-foreground">
              重要资料
            </h3>

            <div className="grid grid-cols-1 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="account-display-name">
                  姓名 <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="account-display-name"
                  value={form.name}
                  maxLength={60}
                  aria-invalid={fieldErrors.name ? true : undefined}
                  aria-describedby={
                    fieldErrors.name ? 'account-display-name-error' : undefined
                  }
                  className={cn(fieldErrors.name && 'border-destructive')}
                  onChange={(e) => patchField('name', e.target.value)}
                />
                {fieldErrors.name && (
                  <p
                    id="account-display-name-error"
                    role="alert"
                    className="text-[12px] text-destructive"
                  >
                    {fieldErrors.name}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-sex">
                  性别 <span className="text-destructive">*</span>
                </Label>
                <select
                  id="account-sex"
                  value={form.sex}
                  aria-invalid={fieldErrors.sex ? true : undefined}
                  aria-describedby={
                    fieldErrors.sex ? 'account-sex-error' : undefined
                  }
                  onChange={(e) =>
                    patchField('sex', e.target.value as AccountProfileSex)
                  }
                  className={cn(
                    SELECT_CLASS,
                    fieldErrors.sex && 'border-destructive',
                  )}
                >
                  <option value="">未选择</option>
                  {ACCOUNT_PROFILE_SEX_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {fieldErrors.sex && (
                  <p
                    id="account-sex-error"
                    role="alert"
                    className="text-[12px] text-destructive"
                  >
                    {fieldErrors.sex}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-birth-date">
                  出生日期 <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="account-birth-date"
                  type="date"
                  value={form.birthDate}
                  aria-invalid={fieldErrors.birthDate ? true : undefined}
                  aria-describedby={
                    fieldErrors.birthDate ? 'account-birth-date-error' : undefined
                  }
                  className={cn(fieldErrors.birthDate && 'border-destructive')}
                  onChange={(e) => patchField('birthDate', e.target.value)}
                />
                {fieldErrors.birthDate && (
                  <p
                    id="account-birth-date-error"
                    role="alert"
                    className="text-[12px] text-destructive"
                  >
                    {fieldErrors.birthDate}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-birth-place">出生地点</Label>
                <Input
                  id="account-birth-place"
                  value={form.birthPlace}
                  maxLength={200}
                  onChange={(e) => patchField('birthPlace', e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* 基本资料 */}
          <div className="space-y-4 rounded-xl border border-border bg-card p-5">
            <h3 className="text-[14px] font-semibold text-foreground">
              基本资料
            </h3>

            <div className="grid grid-cols-1 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="account-alias">别名</Label>
                <Input
                  id="account-alias"
                  value={form.alias}
                  maxLength={60}
                  onChange={(e) => patchField('alias', e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-education">学历</Label>
                <select
                  id="account-education"
                  value={form.education}
                  onChange={(e) => patchField('education', e.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value="">未填写</option>
                  {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-occupation">职业</Label>
                <Input
                  id="account-occupation"
                  value={form.occupation}
                  maxLength={120}
                  onChange={(e) => patchField('occupation', e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-contact-phone">手机</Label>
                <Input
                  id="account-contact-phone"
                  type="tel"
                  value={form.phone}
                  maxLength={32}
                  onChange={(e) => patchField('phone', e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-contact-email">邮箱</Label>
                <Input
                  id="account-contact-email"
                  type="email"
                  value={form.email}
                  maxLength={120}
                  onChange={(e) => patchField('email', e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-current-residence">地址</Label>
                <Input
                  id="account-current-residence"
                  value={form.currentResidence}
                  maxLength={200}
                  onChange={(e) =>
                    patchField('currentResidence', e.target.value)
                  }
                />
              </div>
            </div>
          </div>

          {/* 传记 */}
          <div className="space-y-3 rounded-xl border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <Label htmlFor="account-biography" className="text-[14px] font-semibold">
                传记
              </Label>
              <span className="text-[12px] text-muted-foreground tabular-nums">
                {form.biography.length} / 2000
              </span>
            </div>
            <textarea
              id="account-biography"
              rows={4}
              maxLength={2000}
              value={form.biography}
              onChange={(e) => patchField('biography', e.target.value)}
              className="flex min-h-[108px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>

          {saveError && (
            <p role="alert" className="text-[12px] text-destructive">
              {saveError}
            </p>
          )}

          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              disabled={saving || (!isDirty && Boolean(account?.profile))}
              className="cursor-pointer"
            >
              <Save aria-hidden="true" className="mr-1.5 size-3.5" />
              {saving ? '保存中…' : '保存资料'}
            </Button>
          </div>
        </form>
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
