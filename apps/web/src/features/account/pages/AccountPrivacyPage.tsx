import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AccountPrivacyLevel } from '@yunpu/shared';
import { Check, Eye, Lock, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { updateAccountPrivacyRequest } from '@/features/dashboard/api';
import { dashboardKeys, useAccountQuery } from '@/features/dashboard/queries';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

interface PrivacyOptionItem {
  value: AccountPrivacyLevel;
  title: string;
  description: string;
  icon: typeof Eye;
}

const PRIVACY_OPTIONS: readonly PrivacyOptionItem[] = [
  {
    value: 'public',
    title: '公开（本族可见完整资料）',
    description:
      '适合：希望家族成员完整了解自己，用于后续谱书整理与文化传承。',
    icon: Eye,
  },
  {
    value: 'partial',
    title: '部分可见',
    description:
      '展示：姓名、性别、代数、字辈、字/号/功名、排行等基础信息；出生日期、地址、职业、联系方式、传记等敏感信息对其他人隐藏。',
    icon: Users,
  },
  {
    value: 'private',
    title: '仅本人和管理员可见',
    description:
      '其他人打开你的资料时，将提示「该用户已设置隐私，隐藏了个人信息」，所有详细资料均不可见。',
    icon: Lock,
  },
];

/**
 * 个人设置 · 隐私设置页（ADR-0142）：
 * 控制普通族员在谱系详情、最新动态与我的日历中能否查看本人的敏感信息，
 * 不影响管理员（族长/编修）后台管理与谱书整理。
 */
export function AccountPrivacyPage() {
  const queryClient = useQueryClient();
  const { data: account, isLoading } = useAccountQuery();
  const savedLevel: AccountPrivacyLevel = account?.profilePrivacy ?? 'public';

  const [selected, setSelected] = useState<AccountPrivacyLevel>(savedLevel);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setSelected(savedLevel);
  }, [savedLevel]);

  const isDirty = selected !== savedLevel;

  const handleSave = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const updated = await updateAccountPrivacyRequest(selected);
      queryClient.setQueryData(dashboardKeys.account(), updated);
      toast.success('隐私设置已保存');
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-br from-[#7c3e16] via-[#8e4719] to-[#a05222] px-6 py-5 text-white shadow-sm">
        <div className="flex items-center gap-1.5 text-[13px] text-white/85">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>隐私设置</span>
        </div>
        <h2 className="mt-2 text-[22px] font-bold tracking-tight">
          控制谁可以看到你的详细资料
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-white/90">
          隐私设置仅影响普通族员查看你的资料，不影响管理员编修与谱书整理。
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="个人资料可见范围"
        className="space-y-3"
      >
        {PRIVACY_OPTIONS.map((option) => {
          const Icon = option.icon;
          const isSelected = selected === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={isLoading || submitting}
              onClick={() => setSelected(option.value)}
              className={cn(
                'w-full rounded-xl border bg-card p-4 text-left transition-all cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isSelected
                  ? 'border-[#8e4719] ring-1 ring-[#8e4719]/25 shadow-xs'
                  : 'border-border hover:border-[#8e4719]/40',
              )}
            >
              <div className="flex items-start gap-3.5">
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                    isSelected
                      ? 'bg-[#8e4719]/12 text-[#8e4719]'
                      : 'bg-muted text-muted-foreground',
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[15px] font-semibold text-foreground">
                      {option.title}
                    </span>
                    <span
                      className={cn(
                        'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                        isSelected
                          ? 'border-[#8e4719] bg-[#8e4719] text-white'
                          : 'border-border bg-background',
                      )}
                      aria-hidden="true"
                    >
                      {isSelected && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                    {option.description}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="rounded-lg border border-border/80 bg-muted/40 px-4 py-3 text-[13px] text-muted-foreground">
        提示：隐私设置后期会升级为针对具体分支。
      </div>

      {formError && (
        <p role="alert" className="text-[13px] text-destructive">
          {formError}
        </p>
      )}

      <div className="pt-1">
        <Button
          type="button"
          onClick={() => void handleSave()}
          disabled={isLoading || submitting || !isDirty}
          className="h-11 w-full bg-[#8e4719] text-[15px] font-medium text-white hover:bg-[#7a3c14] disabled:opacity-50"
        >
          {submitting ? '保存中…' : '保存设置'}
        </Button>
      </div>
    </section>
  );
}
