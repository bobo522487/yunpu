import type {
  BoundPersonSummary,
  PersonBindingCandidate,
} from '@yunpu/shared';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  GitBranch,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { fetchPersonBindingCandidates } from './api';
import {
  buildAdminContactCopyText,
  buildUnlistedProfileCopyText,
  formatCandidateRelationsLine,
  loadSelfBindDraft,
  markSkippedSelfBindWizard,
  parseOptionalBirthYear,
  type SelfBindProfileDraft,
  type SelfBindWizardStep,
  saveSelfBindDraft,
} from './selfBindWizard';
import { usePersonBindingMutations } from './useMyPersonBinding';

export interface SelfBindWizardModalProps {
  open: boolean;
  projectId: string;
  canDirectBind: boolean;
  accountPhone?: string | null;
  suggestedBindPerson?: { personId: string; displayName: string; lineageId?: string } | null;
  onClose: () => void;
  onBound: (bound: BoundPersonSummary) => void;
  onLocateInLineage: (lineageId: string, personId: string) => void;
}

function maskPhone(phone: string): string {
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

async function copyTextWithToast(text: string, successMessage: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(successMessage);
  } catch {
    toast.info(text);
  }
}

export function SelfBindWizardModal(props: SelfBindWizardModalProps) {
  if (!props.open) return null;
  return (
    <SelfBindWizardModalBody
      key={`${props.projectId}:${props.suggestedBindPerson?.personId ?? 'manual'}`}
      {...props}
    />
  );
}

function SelfBindWizardModalBody({
  open,
  projectId,
  canDirectBind,
  accountPhone,
  suggestedBindPerson,
  onClose,
  onBound,
  onLocateInLineage,
}: SelfBindWizardModalProps) {
  const initialSuggestedCandidate: PersonBindingCandidate | null =
    suggestedBindPerson
      ? {
          personId: suggestedBindPerson.personId,
          lineageId: suggestedBindPerson.lineageId ?? '',
          lineageName: '已匹配谱系',
          displayName: suggestedBindPerson.displayName,
          secondaryNames: [],
          sex: 'unknown',
          isLiving: true,
          birthYear: null,
          deathYear: null,
          generationWord: null,
          generation: null,
          fatherName: null,
          motherName: null,
          spouseNames: [],
          childrenCount: 0,
          isBound: false,
          score: 200,
          matchReasons: ['预留手机号唯一命中'],
        }
      : null;

  const [step, setStep] = useState<SelfBindWizardStep>(
    initialSuggestedCandidate ? 'confirm' : 'profile',
  );
  const [draft, setDraft] = useState<SelfBindProfileDraft>(() =>
    loadSelfBindDraft(),
  );
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchModeLabel, setSearchModeLabel] = useState<string>('');
  const [lastSearchOpts, setLastSearchOpts] = useState<{
    overrideQuery?: string;
    label?: string;
  }>({});
  const [candidates, setCandidates] = useState<PersonBindingCandidate[]>([]);
  const [lineageFacets, setLineageFacets] = useState<
    Array<{ id: string; name: string; count: number }>
  >([]);
  const [activeLineageId, setActiveLineageId] = useState<string>('');

  // 卡片内联逐代展开子女缓存
  const [expandedChildrenByParent, setExpandedChildrenByParent] = useState<
    Record<string, PersonBindingCandidate[]>
  >({});
  const [loadingChildrenIds, setLoadingChildrenIds] = useState<
    Record<string, boolean>
  >({});

  // Step 3 确认与短信核验状态
  const [selectedCandidate, setSelectedCandidate] =
    useState<PersonBindingCandidate | null>(initialSuggestedCandidate);
  const [usesAccountPhone, setUsesAccountPhone] = useState<boolean>(
    Boolean(initialSuggestedCandidate && accountPhone),
  );
  const [phoneInput, setPhoneInput] = useState<string>(accountPhone ?? '');
  const [smsCode, setSmsCode] = useState<string>('');
  const [cooldown, setCooldown] = useState<number>(0);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [bindError, setBindError] = useState<string | null>(null);
  const [phoneMismatch, setPhoneMismatch] = useState<boolean>(false);

  const { bindSelfDirectMutation, sendSmsMutation, verifySmsMutation } =
    usePersonBindingMutations(projectId);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(
      () => setCooldown((c) => Math.max(0, c - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const visibleCandidates = useMemo(() => {
    if (!activeLineageId) return candidates;
    return candidates.filter((c) => c.lineageId === activeLineageId);
  }, [candidates, activeLineageId]);

  const handleSkip = () => {
    markSkippedSelfBindWizard(projectId);
    onClose();
  };

  const runCandidateSearch = async (opts?: {
    overrideQuery?: string;
    label?: string;
    lineageId?: string;
  }) => {
    const nameQuery = (opts?.overrideQuery ?? draft.name).trim();
    if (!nameQuery) {
      setSearchError('请先输入姓名');
      return;
    }
    saveSelfBindDraft(draft);
    const nextLineageId = opts?.lineageId ?? '';
    setLastSearchOpts({
      overrideQuery: opts?.overrideQuery,
      label: opts?.label,
    });
    setSearching(true);
    setSearchError(null);
    setActiveLineageId(nextLineageId);
    setExpandedChildrenByParent({});
    try {
      const isElderLookup = Boolean(opts?.overrideQuery);
      const data = await fetchPersonBindingCandidates(projectId, {
        q: nameQuery,
        sex: !isElderLookup && draft.sex ? draft.sex : undefined,
        birthYear: !isElderLookup
          ? parseOptionalBirthYear(draft.birthYear)
          : undefined,
        fatherName: !isElderLookup
          ? draft.fatherName.trim() || undefined
          : undefined,
        lineageId: nextLineageId || undefined,
        limit: 20,
      });
      setCandidates(data.candidates);
      if (!nextLineageId) {
        setLineageFacets(data.lineages);
      }
      setSearchModeLabel(
        opts?.label ??
          `跨全家族检索「${nameQuery}」共找到 ${data.candidates.length} 位候选族人`,
      );
      setStep('candidates');
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : '检索候选族人失败，请稍后重试',
      );
    } finally {
      setSearching(false);
    }
  };

  const handleToggleChildren = async (parentId: string) => {
    if (expandedChildrenByParent[parentId]) {
      setExpandedChildrenByParent((prev) => {
        const next = { ...prev };
        delete next[parentId];
        return next;
      });
      return;
    }
    setLoadingChildrenIds((prev) => ({ ...prev, [parentId]: true }));
    try {
      const data = await fetchPersonBindingCandidates(projectId, {
        parentId,
        limit: 20,
      });
      setExpandedChildrenByParent((prev) => ({
        ...prev,
        [parentId]: data.candidates,
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '加载子女列表失败');
    } finally {
      setLoadingChildrenIds((prev) => ({ ...prev, [parentId]: false }));
    }
  };

  const handlePickCandidate = (candidate: PersonBindingCandidate) => {
    setSelectedCandidate(candidate);
    setUsesAccountPhone(
      Boolean(
        accountPhone &&
          suggestedBindPerson &&
          suggestedBindPerson.personId === candidate.personId,
      ),
    );
    setPhoneInput(accountPhone ?? '');
    setSmsCode('');
    setBindError(null);
    setPhoneMismatch(false);
    setDevCode(null);
    setStep('confirm');
  };

  const handleDirectBind = async () => {
    if (!selectedCandidate) return;
    setBindError(null);
    try {
      const res = await bindSelfDirectMutation.mutateAsync(
        selectedCandidate.personId,
      );
      onBound(res.boundPerson);
    } catch (err) {
      setBindError(err instanceof Error ? err.message : '绑定失败，请稍后重试');
    }
  };

  const handleSendSms = async () => {
    if (!selectedCandidate) return;
    setBindError(null);
    setPhoneMismatch(false);
    setDevCode(null);
    const trimmedPhone = phoneInput.trim();
    if (!usesAccountPhone && !trimmedPhone) {
      setBindError('请输入谱系中为您预留的手机号');
      return;
    }
    try {
      const res = await sendSmsMutation.mutateAsync({
        personId: selectedCandidate.personId,
        ...(trimmedPhone ? { phone: trimmedPhone } : {}),
      });
      setCooldown(res.cooldownSeconds ?? 60);
      if (res.devCode) setDevCode(res.devCode);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '发送验证码失败，请稍后重试';
      setBindError(msg);
      if (msg.includes('不匹配') || msg.includes('预留')) {
        setPhoneMismatch(true);
      }
    }
  };

  const handleVerifySms = async () => {
    if (!selectedCandidate) return;
    setBindError(null);
    const trimmedCode = smsCode.trim();
    if (!/^\d{6}$/.test(trimmedCode)) {
      setBindError('请输入 6 位数字短信验证码');
      return;
    }
    const trimmedPhone = phoneInput.trim();
    try {
      const res = await verifySmsMutation.mutateAsync({
        personId: selectedCandidate.personId,
        code: trimmedCode,
        ...(trimmedPhone ? { phone: trimmedPhone } : {}),
      });
      onBound(res.boundPerson);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '验证失败，请核对验证码';
      setBindError(msg);
      if (msg.includes('不匹配') || msg.includes('预留')) {
        setPhoneMismatch(true);
      }
    }
  };

  const renderCandidateCard = (
    candidate: PersonBindingCandidate,
    depth = 0,
  ) => {
    const relationsLine = formatCandidateRelationsLine(candidate);
    const canBindThis = candidate.isLiving && !candidate.isBound;
    const expandedChildren = expandedChildrenByParent[candidate.personId];
    const isLoadingChildren = Boolean(loadingChildrenIds[candidate.personId]);

    return (
      <div
        key={candidate.personId}
        className={cn(
          'rounded-xl border border-border bg-card p-3.5 transition-colors',
          depth > 0 && 'ml-4 mt-2 border-dashed bg-muted/30',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-base font-semibold text-foreground">
                {candidate.displayName}
              </span>
              {candidate.generation !== null && (
                <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                  第 {candidate.generation} 世
                </span>
              )}
              {candidate.birthYear !== null && (
                <span className="text-xs text-muted-foreground">
                  {candidate.birthYear}年生
                </span>
              )}
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[11px] font-medium',
                  canBindThis
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                {!candidate.isLiving
                  ? '已故'
                  : candidate.isBound
                    ? '已被绑定'
                    : '在世可绑'}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                <GitBranch className="h-3 w-3" />
                {candidate.lineageName}
              </span>
              {candidate.matchReasons.map((reason) => (
                <span
                  key={reason}
                  className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[11px] text-amber-800 dark:text-amber-300"
                >
                  {reason}
                </span>
              ))}
            </div>

            {relationsLine && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                {relationsLine}
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {canBindThis && (
              <Button
                type="button"
                size="sm"
                onClick={() => handlePickCandidate(candidate)}
              >
                这就是我
              </Button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onLocateInLineage(candidate.lineageId, candidate.personId);
              }}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
            >
              <MapPin className="h-3 w-3" />
              在谱系中查看
            </button>
          </div>
        </div>

        {candidate.childrenCount > 0 && (
          <div className="mt-2.5 border-t border-border/60 pt-2">
            <button
              type="button"
              onClick={() => void handleToggleChildren(candidate.personId)}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              {isLoadingChildren ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : expandedChildren ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <Users className="h-3.5 w-3.5" />
              {expandedChildren
                ? '收起子女'
                : `展开子女（${candidate.childrenCount} 位，可顺藤摸瓜找自己）`}
            </button>
            {expandedChildren && (
              <div className="mt-2 space-y-2">
                {expandedChildren.length > 0 ? (
                  expandedChildren.map((child) =>
                    renderCandidateCard(child, depth + 1),
                  )
                ) : (
                  <p className="text-xs text-muted-foreground">暂无子女记录</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-[540px]">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <UserCheck className="h-5 w-5 text-primary" />
              在谱系中找到并绑定自己
            </DialogTitle>
            <button
              type="button"
              onClick={handleSkip}
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              先逛逛
            </button>
          </div>
          <DialogDescription>
            {step === 'profile' &&
              '填写个人基本资料，系统将跨家族全部谱系为您智能筛选候选族人。'}
            {step === 'candidates' &&
              '请核对所属谱系与父母/配偶信息，确认后点击「这就是我」。'}
            {step === 'confirm' &&
              '核对身份摘要并完成验证，绑定后自动定位到所在谱系并开启亲属称谓。'}
          </DialogDescription>
        </DialogHeader>

        {/* 三步进度条 */}
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-1.5 text-xs">
          {(
            [
              { id: 'profile', label: '1. 个人资料' },
              { id: 'candidates', label: '2. 筛选本人' },
              { id: 'confirm', label: '3. 确认绑定' },
            ] as const
          ).map((item) => {
            const active = step === item.id;
            return (
              <div
                key={item.id}
                className={cn(
                  'rounded-md py-1.5 text-center font-medium transition-colors',
                  active
                    ? 'bg-card text-primary shadow-xs'
                    : 'text-muted-foreground',
                )}
              >
                {item.label}
              </div>
            );
          })}
        </div>

        {/* Step 1: 填写个人基本资料 */}
        {step === 'profile' && (
          <form
            className="space-y-4 pt-1"
            onSubmit={(e) => {
              e.preventDefault();
              void runCandidateSearch();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="self-bind-name">
                姓名 <span className="text-destructive">*</span>
              </Label>
              <Input
                id="self-bind-name"
                autoFocus
                placeholder="请输入您的真实姓名或常用字号"
                value={draft.name}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, name: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label>性别（选填）</Label>
              <div className="flex gap-2">
                {(
                  [
                    { value: '', label: '不限' },
                    { value: 'male', label: '男' },
                    { value: 'female', label: '女' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value || 'any'}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, sex: opt.value }))
                    }
                    className={cn(
                      'min-h-9 flex-1 rounded-lg border px-3 text-sm font-medium transition-colors',
                      draft.sex === opt.value
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-card text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="self-bind-birth-year">出生年份（选填）</Label>
                <Input
                  id="self-bind-birth-year"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="如 1992（自动容错 ±2 岁）"
                  value={draft.birthYear}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      birthYear: e.target.value.replace(/\D/g, '').slice(0, 4),
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="self-bind-father">父亲姓名（选填）</Label>
                <Input
                  id="self-bind-father"
                  placeholder="重名多时可精准锁定支系"
                  value={draft.fatherName}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      fatherName: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            {searchError && (
              <p className="text-xs text-destructive">{searchError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={handleSkip}>
                先逛逛
              </Button>
              <Button type="submit" disabled={searching}>
                {searching ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Search className="mr-1.5 h-4 w-4" />
                )}
                开始跨谱系查找
              </Button>
            </div>
          </form>
        )}

        {/* Step 2: 跨多谱系智能筛选候选列表 */}
        {step === 'candidates' && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{searchModeLabel}</span>
              <button
                type="button"
                onClick={() => setStep('profile')}
                className="inline-flex shrink-0 items-center gap-1 font-medium text-primary hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                修改资料
              </button>
            </div>

            {/* 多谱系筛选芯片（≥2 个谱系命中时展示） */}
            {lineageFacets.length >= 2 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => void runCandidateSearch({ ...lastSearchOpts, lineageId: '' })}
                  className={cn(
                    'shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    !activeLineageId
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  全部谱系 ({candidates.length})
                </button>
                {lineageFacets.map((lin) => (
                  <button
                    key={lin.id}
                    type="button"
                    onClick={() => setActiveLineageId(lin.id)}
                    className={cn(
                      'shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      activeLineageId === lin.id
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {lin.name} ({lin.count})
                  </button>
                ))}
              </div>
            )}

            {visibleCandidates.length > 0 ? (
              <div className="max-h-[44vh] space-y-2.5 overflow-y-auto pr-1">
                {visibleCandidates.map((c) => renderCandidateCard(c, 0))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-muted/30 p-5 text-center">
                <p className="text-sm font-medium text-foreground">
                  暂未在全部谱系中找到完全匹配的族人
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  可能谱系中使用了字号/谱名，或您尚未录入家谱。
                </p>
              </div>
            )}

            {/* 兜底捷径：搜父亲顺藤摸瓜 + 复制资料联系管理员 */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 p-3 text-xs">
              {draft.fatherName.trim() ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={searching}
                  onClick={() =>
                    void runCandidateSearch({
                      overrideQuery: draft.fatherName.trim(),
                      label: `正在通过父亲「${draft.fatherName.trim()}」查找所在支系`,
                    })
                  }
                >
                  <Sparkles className="mr-1.5 h-3.5 w-3.5 text-primary" />
                  用父亲「{draft.fatherName.trim()}」查所在支系
                </Button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStep('profile')}
                  className="font-medium text-primary hover:underline"
                >
                  没找到自己？去填父亲姓名顺藤摸瓜
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  void copyTextWithToast(
                    buildUnlistedProfileCopyText(draft),
                    '已复制个人基本资料，可直接发送给家族管理员录入',
                  )
                }
                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
              >
                <Copy className="h-3.5 w-3.5" />
                复制资料联系管理员
              </button>
            </div>
          </div>
        )}

        {/* Step 3: 身份摘要确认与核验绑定 */}
        {step === 'confirm' && selectedCandidate && (
          <div className="space-y-4 pt-1">
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-foreground">
                    {selectedCandidate.displayName}
                  </span>
                  {selectedCandidate.generation !== null && (
                    <span className="rounded bg-card px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                      第 {selectedCandidate.generation} 世
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 rounded-md bg-card px-2 py-0.5 text-xs font-medium text-primary">
                  <GitBranch className="h-3 w-3" />
                  {selectedCandidate.lineageName}
                </span>
              </div>
              {formatCandidateRelationsLine(selectedCandidate) && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {formatCandidateRelationsLine(selectedCandidate)}
                </p>
              )}
              {selectedCandidate.birthYear !== null && (
                <p className="mt-1 text-xs text-muted-foreground">
                  出生年份：{selectedCandidate.birthYear}年
                </p>
              )}
            </div>

            {canDirectBind ? (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  您当前拥有编辑/管理权限，确认信息无误后可直接绑定为本人，无需短信核验。
                </p>
                {bindError && (
                  <p className="text-xs text-destructive">{bindError}</p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setStep(candidates.length > 0 ? 'candidates' : 'profile')
                    }
                  >
                    <ArrowLeft className="mr-1 h-4 w-4" />
                    重新选择
                  </Button>
                  <Button
                    type="button"
                    disabled={bindSelfDirectMutation.isPending}
                    onClick={() => void handleDirectBind()}
                  >
                    {bindSelfDirectMutation.isPending ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="mr-1.5 h-4 w-4" />
                    )}
                    确认绑定为我
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="self-bind-sms-phone">
                    谱系中预留的手机号
                  </Label>
                  {usesAccountPhone && accountPhone && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      已自动匹配您当前账号手机号 {maskPhone(accountPhone)}，直接获取验证码即可。
                    </p>
                  )}
                  <Input
                    id="self-bind-sms-phone"
                    type="tel"
                    placeholder="请输入谱系中为您预留的手机号"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      setUsesAccountPhone(false);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="self-bind-sms-code">6 位短信验证码</Label>
                  <div className="flex gap-2">
                    <Input
                      id="self-bind-sms-code"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="请输入 6 位验证码"
                      value={smsCode}
                      onChange={(e) =>
                        setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0"
                      disabled={cooldown > 0 || sendSmsMutation.isPending}
                      onClick={() => void handleSendSms()}
                    >
                      {cooldown > 0 ? `${cooldown}s 后重试` : '发送验证码'}
                    </Button>
                  </div>
                  {devCode && (
                    <p className="text-xs text-amber-600">
                      开发模式验证码：{devCode}
                    </p>
                  )}
                </div>

                {bindError && (
                  <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                    <p>{bindError}</p>
                    {phoneMismatch && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            onClose();
                            onLocateInLineage(
                              selectedCandidate.lineageId,
                              selectedCandidate.personId,
                            );
                          }}
                        >
                          先定位到该位置看谱
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            void copyTextWithToast(
                              buildAdminContactCopyText(selectedCandidate),
                              '已复制身份信息，发给家族管理员即可补录手机号或直接绑定',
                            )
                          }
                        >
                          <Copy className="mr-1 h-3.5 w-3.5" />
                          复制信息发给管理员
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setStep(candidates.length > 0 ? 'candidates' : 'profile')
                    }
                  >
                    <ArrowLeft className="mr-1 h-4 w-4" />
                    重新选择
                  </Button>
                  <Button
                    type="button"
                    disabled={verifySmsMutation.isPending}
                    onClick={() => void handleVerifySms()}
                  >
                    {verifySmsMutation.isPending ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="mr-1.5 h-4 w-4" />
                    )}
                    验证并绑定为我
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
