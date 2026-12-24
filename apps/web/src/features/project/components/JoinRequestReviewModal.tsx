import React, { useEffect, useState } from 'react';
import { Loader2, Search, UserCheck, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import {
  fetchLineageDirectory,
  fetchLineagePersonsPage,
  type LineageDto,
  type PersonDto,
} from '../../lineage/api';
import {
  approveProjectJoinRequest,
  type JoinRequestRecord,
} from '../../dashboard/api';

export interface JoinRequestReviewModalProps {
  open: boolean;
  mode: 'bind_existing' | 'create_person';
  projectId: string;
  request: JoinRequestRecord | null;
  onOpenChange: (open: boolean) => void;
  onCompleted: () => void;
}

const SEX_LABELS: Record<string, string> = {
  male: '男',
  female: '女',
  other: '其他',
  unknown: '未知',
};

// ADR-0147: join-request applicant profile sex converges to 男性/女性/未知.
const APPLICANT_SEX_LABELS: Record<string, string> = {
  male: '男性',
  female: '女性',
  unknown: '未知',
};

const RELATIVE_ROLE_OPTIONS: Array<{
  value: 'father' | 'mother' | 'spouse';
  label: string;
}> = [
  { value: 'father', label: '所选人为其父亲' },
  { value: 'mother', label: '所选人为其母亲' },
  { value: 'spouse', label: '所选人为其配偶' },
];

export const JoinRequestReviewModal: React.FC<JoinRequestReviewModalProps> = ({
  open,
  mode,
  projectId,
  request,
  onOpenChange,
  onCompleted,
}) => {
  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState<PersonDto[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [selectedPersonId, setSelectedPersonId] = useState<string>('');

  const [lineages, setLineages] = useState<LineageDto[]>([]);
  const [loadingLineages, setLoadingLineages] = useState(false);
  const [selectedLineageId, setSelectedLineageId] = useState<string>('');
  const [relativeQuery, setRelativeQuery] = useState('');
  const [relativeCandidates, setRelativeCandidates] = useState<PersonDto[]>([]);
  const [selectedRelativeId, setSelectedRelativeId] = useState<string>('');
  const [relativeRole, setRelativeRole] = useState<
    'father' | 'mother' | 'spouse'
  >('father');

  const [submitting, setSubmitting] = useState(false);

  // 打开时重置状态并预填申请人姓名作为检索词
  useEffect(() => {
    if (!open || !request) return;
    const defaultName = request.applicantProfile?.displayName ?? '';
    setQuery(defaultName);
    setSelectedPersonId('');
    setRelativeQuery('');
    setRelativeCandidates([]);
    setSelectedRelativeId('');
    setRelativeRole('father');
  }, [open, request, mode]);

  // bind_existing 模式：检索在世族人
  useEffect(() => {
    if (!open || mode !== 'bind_existing') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoadingCandidates(true);
      const trimmed = query.trim();
      void fetchLineagePersonsPage(projectId, {
        limit: 30,
        ...(trimmed ? { q: trimmed } : {}),
      })
        .then((res) => {
          if (cancelled) return;
          const living = res.persons.filter((p) => p.isLiving);
          setCandidates(living);
        })
        .catch(() => {
          if (!cancelled) setCandidates([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingCandidates(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, mode, projectId, query]);

  // create_person 模式：加载家族世系列表
  useEffect(() => {
    if (!open || mode !== 'create_person') return;
    let cancelled = false;
    setLoadingLineages(true);
    void fetchLineageDirectory(projectId)
      .then((res) => {
        if (cancelled) return;
        const list = res.lineages;
        setLineages(list);
        if (list.length > 0) {
          setSelectedLineageId((prev) =>
            list.some((l) => l.id === prev) ? prev : list[0].id,
          );
        }
      })
      .catch(() => {
        if (!cancelled) setLineages([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLineages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mode, projectId]);

  // create_person 模式：可选检索关联亲属
  useEffect(() => {
    if (!open || mode !== 'create_person' || !selectedLineageId) return;
    const trimmed = relativeQuery.trim();
    if (!trimmed) {
      setRelativeCandidates([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchLineagePersonsPage(projectId, {
        lineageId: selectedLineageId,
        q: trimmed,
        limit: 20,
      })
        .then((res) => {
          if (!cancelled) setRelativeCandidates(res.persons);
        })
        .catch(() => {
          if (!cancelled) setRelativeCandidates([]);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, mode, projectId, selectedLineageId, relativeQuery]);

  const handleConfirm = async () => {
    if (!request) return;
    if (mode === 'bind_existing' && !selectedPersonId) {
      toast.error('请先选择要绑定的已有族人');
      return;
    }
    if (mode === 'create_person' && !selectedLineageId) {
      toast.error('请先选择归属世系');
      return;
    }

    setSubmitting(true);
    try {
      await approveProjectJoinRequest(
        projectId,
        request.id,
        mode === 'bind_existing'
          ? {
              mode: 'bind_existing',
              personId: selectedPersonId,
            }
          : {
              mode: 'create_person',
              lineageId: selectedLineageId,
              ...(selectedRelativeId
                ? {
                    relativePersonId: selectedRelativeId,
                    relativeRole,
                  }
                : {}),
            },
      );
      toast.success(
        mode === 'bind_existing'
          ? '已同意入族，并绑定至所选族人（资料已覆盖更新）'
          : '已同意入族，并以申报资料新建族人完成绑定',
      );
      onOpenChange(false);
      onCompleted();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const profile = request?.applicantProfile;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            {mode === 'bind_existing' ? (
              <>
                <UserCheck className="h-4 w-4 text-primary" />
                绑定已有族人
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4 text-primary" />
                新建族人
              </>
            )}
          </DialogTitle>
        </DialogHeader>

        {request && (
          <div className="space-y-4">
            {/* 申请人资料摘要 */}
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1">
              <div className="font-medium text-foreground">
                申请人：{profile?.displayName || request.userName}
                {profile?.sex
                  ? `（${APPLICANT_SEX_LABELS[profile.sex] ?? profile.sex}）`
                  : ''}
                {profile?.generationWord ? ` · ${profile.generationWord}字辈` : ''}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
                {profile?.birthDate && <span>出生：{profile.birthDate}</span>}
                {profile?.birthPlace && <span>出生地：{profile.birthPlace}</span>}
                {(profile?.phone || request.userPhone) && (
                  <span>手机：{profile?.phone || request.userPhone}</span>
                )}
                {profile?.wechat && <span>微信：{profile.wechat}</span>}
                {profile?.education && <span>学历：{profile.education}</span>}
                {profile?.occupation && <span>职业：{profile.occupation}</span>}
                {profile?.currentResidence && (
                  <span>常住地：{profile.currentResidence}</span>
                )}
              </div>
            </div>

            {mode === 'bind_existing' ? (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索族人"
                    className="pl-8"
                  />
                </div>
                <div className="max-h-56 overflow-y-auto rounded-md border border-border divide-y divide-border">
                  {loadingCandidates ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      搜索中…
                    </div>
                  ) : candidates.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      无匹配结果
                    </div>
                  ) : (
                    candidates.map((c) => {
                      const active = selectedPersonId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedPersonId(c.id)}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                            active
                              ? 'bg-primary/10 text-primary font-medium'
                              : 'hover:bg-muted/60 text-foreground'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate">
                              {c.displayName}
                              {c.generationWord ? `（${c.generationWord}字辈）` : ''}
                            </span>
                            {c.lineageName && (
                              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">
                                {c.lineageName}
                              </span>
                            )}
                          </span>
                          <span className="text-muted-foreground">
                            {SEX_LABELS[c.sex] ?? c.sex}
                            {c.birthYear ? ` · ${c.birthYear}年生` : ''}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    归属世系 *
                  </label>
                  {loadingLineages ? (
                    <div className="text-xs text-muted-foreground">
                      加载中…
                    </div>
                  ) : (
                    <select
                      value={selectedLineageId}
                      onChange={(e) => {
                        setSelectedLineageId(e.target.value);
                        setSelectedRelativeId('');
                      }}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {lineages.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    挂接亲属（选填）
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={relativeQuery}
                      onChange={(e) => setRelativeQuery(e.target.value)}
                      placeholder="搜索亲属"
                      className="pl-8"
                    />
                  </div>
                  {relativeCandidates.length > 0 && (
                    <div className="max-h-36 overflow-y-auto rounded-md border border-border divide-y divide-border">
                      {relativeCandidates.map((c) => {
                        const active = selectedRelativeId === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setSelectedRelativeId(active ? '' : c.id)
                            }
                            className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs ${
                              active
                                ? 'bg-primary/10 text-primary font-medium'
                                : 'hover:bg-muted/60 text-foreground'
                            }`}
                          >
                            <span>{c.displayName}</span>
                            <span className="text-muted-foreground">
                              {SEX_LABELS[c.sex] ?? c.sex}
                              {c.birthYear ? ` · ${c.birthYear}年生` : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {selectedRelativeId && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {RELATIVE_ROLE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setRelativeRole(opt.value)}
                          className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                            relativeRole === opt.value
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            取消
          </Button>
          <Button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={
              submitting ||
              (mode === 'bind_existing' && !selectedPersonId) ||
              (mode === 'create_person' && !selectedLineageId)
            }
          >
            {submitting ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                处理中...
              </>
            ) : mode === 'bind_existing' ? (
              '确认绑定'
            ) : (
              '确认新建'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
