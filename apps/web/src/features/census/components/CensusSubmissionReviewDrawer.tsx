import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  GitMerge,
  Loader2,
  Phone,
  Sparkles,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  CensusAnchorRelation,
  CensusDuplicateCandidate,
  CensusMergeableField,
  CensusReviewMemberDto,
  LineageParentRelationKind,
} from '@yunpu/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import {
  approveCensusSubmission,
  rejectCensusSubmission,
} from '../api';
import {
  invalidateCensusReviewData,
  useCensusSubmissionDetailQuery,
} from '../queries';

interface CensusSubmissionReviewDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  submissionId: string | null;
}

interface MemberDecisionState {
  action: 'create' | 'merge' | 'skip';
  targetPersonId: string | null;
  overrideFields: CensusMergeableField[];
}

const RELATION_LABELS: Record<CensusAnchorRelation, string> = {
  child: '锚点子女',
  grandchild: '锚点孙辈',
  sibling: '锚点同辈/兄弟姐妹',
  parent: '锚点父辈',
  self: '锚点本人',
  other: '其他亲属关系',
};

const SEX_LABELS: Record<string, string> = {
  male: '男',
  female: '女',
  other: '其他',
  unknown: '未知',
};

const PARENT_KIND_LABELS: Record<LineageParentRelationKind, string> = {
  biological_parent: '血缘亲子',
  adoptive_parent: '收养关系',
  ritual_heir: '过继嗣子',
};

const MERGE_FIELD_DEFS: Array<{
  field: CensusMergeableField;
  label: string;
  getIncoming: (m: CensusReviewMemberDto) => string | null;
  getExisting: (c: CensusDuplicateCandidate) => string | null;
}> = [
  {
    field: 'displayName',
    label: '姓名',
    getIncoming: (m) => m.displayName,
    getExisting: (c) => c.displayName,
  },
  {
    field: 'sex',
    label: '性别',
    getIncoming: (m) => (m.sex === 'unknown' ? null : (SEX_LABELS[m.sex] ?? m.sex)),
    getExisting: (c) => (c.sex === 'unknown' ? null : (SEX_LABELS[c.sex] ?? c.sex)),
  },
  {
    field: 'generationWord',
    label: '字辈',
    getIncoming: (m) => m.generationWord,
    getExisting: (c) => c.generationWord,
  },
  {
    field: 'courtesyName',
    label: '字',
    getIncoming: (m) => m.courtesyName,
    getExisting: (c) => c.courtesyName,
  },
  {
    field: 'artName',
    label: '号',
    getIncoming: (m) => m.artName,
    getExisting: (c) => c.artName,
  },
  {
    field: 'isLiving',
    label: '在世状态',
    getIncoming: (m) => (m.isLiving ? '在世' : '已故'),
    getExisting: (c) => (c.isLiving ? '在世' : '已故'),
  },
  {
    field: 'birthDate',
    label: '出生日期/年份',
    getIncoming: (m) => m.birthDate,
    getExisting: (c) => (c.birthYear !== null ? `${c.birthYear}年` : null),
  },
  {
    field: 'deathDate',
    label: '卒年/日期',
    getIncoming: (m) => m.deathDate,
    getExisting: (c) => (c.deathYear !== null ? `${c.deathYear}年` : null),
  },
  {
    field: 'education',
    label: '学历',
    getIncoming: (m) => m.education,
    getExisting: (c) => c.education,
  },
  {
    field: 'occupation',
    label: '职业',
    getIncoming: (m) => m.occupation,
    getExisting: (c) => c.occupation,
  },
  {
    field: 'currentResidence',
    label: '现居地',
    getIncoming: (m) => m.currentResidence,
    getExisting: (c) => c.currentResidence,
  },
  {
    field: 'phone',
    label: '手机号',
    getIncoming: (m) => m.phone ?? m.phoneMasked,
    getExisting: (c) => c.phoneMasked,
  },
  {
    field: 'idCard',
    label: '身份证号',
    getIncoming: (m) => m.idCard ?? m.idCardMasked,
    getExisting: (c) => c.idCardMasked,
  },
  {
    field: 'biography',
    label: '生平简介',
    getIncoming: (m) => m.biography,
    getExisting: (c) => c.biography,
  },
  {
    field: 'avatarMediaId',
    label: '头像照片',
    getIncoming: (m) => (m.avatarMediaId ? '已上传暂存头像' : null),
    getExisting: (c) => (c.avatarAssetId ? '已有头像' : null),
  },
];

const NO_PARENT_VALUE = '__none__';

export const CensusSubmissionReviewDrawer: React.FC<
  CensusSubmissionReviewDrawerProps
> = ({ open, onOpenChange, projectId, submissionId }) => {
  const queryClient = useQueryClient();
  const detailQuery = useCensusSubmissionDetailQuery(
    projectId,
    submissionId,
    open && Boolean(submissionId),
  );
  const detail = detailQuery.data;

  const [attachParentId, setAttachParentId] = useState<string>(NO_PARENT_VALUE);
  const [attachRelationKind, setAttachRelationKind] =
    useState<LineageParentRelationKind>('biological_parent');
  const [decisions, setDecisions] = useState<Record<string, MemberDecisionState>>(
    {},
  );
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [submitting, setSubmitting] = useState<'approve' | 'reject' | null>(
    null,
  );

  useEffect(() => {
    if (!detail) return;
    setAttachParentId(detail.defaultAttachParentPersonId ?? NO_PARENT_VALUE);
    setAttachRelationKind('biological_parent');
    setRejectMode(false);
    setRejectReason('');

    const initial: Record<string, MemberDecisionState> = {};
    for (const member of detail.members) {
      const topDup = member.duplicateCandidates[0];
      if (topDup && topDup.matchScore >= 100) {
        initial[member.memberKey] = {
          action: 'merge',
          targetPersonId: topDup.id,
          overrideFields: [],
        };
      } else {
        initial[member.memberKey] = {
          action: 'create',
          targetPersonId: topDup?.id ?? null,
          overrideFields: [],
        };
      }
    }
    setDecisions(initial);
  }, [detail]);

  const isPending = detail?.status === 'pending';

  const statusBadge = useMemo(() => {
    if (!detail) return null;
    if (detail.status === 'pending') {
      return <Badge variant='default'>待审核</Badge>;
    }
    if (detail.status === 'approved') {
      return <Badge variant='secondary'>已入谱</Badge>;
    }
    if (detail.status === 'rejected') {
      return <Badge variant='destructive'>已驳回</Badge>;
    }
    return <Badge variant='outline'>已撤回</Badge>;
  }, [detail]);

  const updateDecision = (
    memberKey: string,
    patch: Partial<MemberDecisionState>,
  ) => {
    setDecisions((prev) => {
      const existing = prev[memberKey] ?? {
        action: 'create' as const,
        targetPersonId: null,
        overrideFields: [],
      };
      return {
        ...prev,
        [memberKey]: {
          ...existing,
          ...patch,
        },
      };
    });
  };

  const toggleOverrideField = (
    memberKey: string,
    field: CensusMergeableField,
    checked: boolean,
  ) => {
    setDecisions((prev) => {
      const cur = prev[memberKey] ?? {
        action: 'merge' as const,
        targetPersonId: null,
        overrideFields: [],
      };
      const next = checked
        ? Array.from(new Set([...cur.overrideFields, field]))
        : cur.overrideFields.filter((f) => f !== field);
      return {
        ...prev,
        [memberKey]: { ...cur, overrideFields: next },
      };
    });
  };

  const handleApprove = async () => {
    if (!detail || !submissionId) return;
    const payloadDecisions = detail.members.map((m) => {
      const state = decisions[m.memberKey] ?? {
        action: 'create' as const,
        targetPersonId: null,
        overrideFields: [],
      };
      return {
        memberKey: m.memberKey,
        action: state.action,
        targetPersonId:
          state.action === 'merge' ? state.targetPersonId : null,
        overrideFields: state.action === 'merge' ? state.overrideFields : [],
      };
    });

    const missingTarget = payloadDecisions.find(
      (d) => d.action === 'merge' && !d.targetPersonId,
    );
    if (missingTarget) {
      toast.error('请为选择「合并至已有族人」的成员指定合并目标');
      return;
    }

    setSubmitting('approve');
    try {
      const result = await approveCensusSubmission(projectId, submissionId, {
        attachParentPersonId:
          attachParentId === NO_PARENT_VALUE ? null : attachParentId,
        attachRelationKind,
        decisions: payloadDecisions,
      });
      await invalidateCensusReviewData(queryClient, projectId);
      await queryClient.invalidateQueries({
        queryKey: ['lineages', projectId],
      });
      toast.success(
        `审核入谱成功：新建 ${result.createdCount} 人，合并 ${result.mergedCount} 人`,
      );
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err) || '审核入谱失败');
    } finally {
      setSubmitting(null);
    }
  };

  const handleReject = async () => {
    if (!detail || !submissionId) return;
    const reason = rejectReason.trim();
    if (!reason) {
      toast.error('请填写驳回原因，便于宗亲修改后重新提交');
      return;
    }
    setSubmitting('reject');
    try {
      await rejectCensusSubmission(projectId, submissionId, { reason });
      await invalidateCensusReviewData(queryClient, projectId);
      toast.success('已驳回该采丁申报');
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err) || '驳回申报失败');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side='right'
        className='flex w-full flex-col gap-0 p-0 sm:max-w-2xl'
        data-testid='census-review-drawer'
      >
        <SheetHeader className='border-b border-border px-6 py-4'>
          <div className='flex items-center gap-2'>
            <SheetTitle className='text-lg'>采丁申报审核</SheetTitle>
            {statusBadge}
          </div>
          <SheetDescription>
            核对整户成员信息与疑似重复族人，确认挂接父节点后一键原子写入谱系图。
          </SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-5 overflow-y-auto px-6 py-5'>
          {detailQuery.isPending && (
            <div className='flex items-center justify-center py-16 text-sm text-muted-foreground'>
              <Loader2 className='mr-2 h-4 w-4 animate-spin' />
              正在加载申报详情与同谱系图查重结果...
            </div>
          )}

          {detailQuery.isError && (
            <Alert variant='destructive'>
              <AlertTriangle className='h-4 w-4' />
              <AlertTitle>加载失败</AlertTitle>
              <AlertDescription>
                {errorMessage(detailQuery.error) || '无法获取采丁申报详情'}
              </AlertDescription>
            </Alert>
          )}

          {detail && (
            <>
              {/* 任务与申报摘要 */}
              <div className='rounded-lg border border-border bg-muted/30 p-4 space-y-2 text-sm'>
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <span className='font-medium text-foreground'>
                    {detail.taskTitle}
                  </span>
                  <span className='text-xs text-muted-foreground'>
                    提交时间：{new Date(detail.createdAt).toLocaleString('zh-CN')}
                  </span>
                </div>
                <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground'>
                  <span className='inline-flex items-center gap-1'>
                    <GitBranch className='h-3.5 w-3.5' />
                    谱系图：{detail.lineageName}
                  </span>
                  {detail.anchorPersonName && (
                    <span>锚点人物：{detail.anchorPersonName}</span>
                  )}
                  <span>
                    与锚点关系：
                    {RELATION_LABELS[detail.relationToAnchor] ??
                      detail.relationToAnchor}
                  </span>
                  {detail.submitterPhone && (
                    <span className='inline-flex items-center gap-1 text-foreground'>
                      <Phone className='h-3.5 w-3.5' />
                      填报人联系：{detail.submitterPhone}
                    </span>
                  )}
                </div>
                {detail.relationNote && (
                  <p className='rounded bg-background px-2.5 py-1.5 text-xs text-foreground border border-border/60'>
                    挂接线索备注：{detail.relationNote}
                  </p>
                )}
              </div>

              {detail.status === 'rejected' && detail.rejectReason && (
                <Alert variant='destructive'>
                  <XCircle className='h-4 w-4' />
                  <AlertTitle>已驳回原因</AlertTitle>
                  <AlertDescription>{detail.rejectReason}</AlertDescription>
                </Alert>
              )}

              {detail.status === 'approved' && (
                <Alert>
                  <CheckCircle2 className='h-4 w-4' />
                  <AlertTitle>该申报已完成审核入谱</AlertTitle>
                  <AlertDescription>
                    已锁定只读，共入谱映射{' '}
                    {Object.keys(detail.resolvedPersonMap).length}{' '}
                    位谱系人物，不可重复审核。
                  </AlertDescription>
                </Alert>
              )}

              {/* 挂接父节点选择 */}
              {isPending && (
                <div className='rounded-lg border border-border p-4 space-y-3'>
                  <div className='flex items-center gap-2 text-sm font-medium text-foreground'>
                    <Users className='h-4 w-4 text-primary' />
                    主申报人挂接父节点
                  </div>
                  <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
                    <div className='sm:col-span-2 space-y-1.5'>
                      <Label className='text-xs text-muted-foreground'>
                        挂接至谱系人物（可留空独立入谱）
                      </Label>
                      <Select
                        value={attachParentId}
                        onValueChange={setAttachParentId}
                      >
                        <SelectTrigger data-testid='census-attach-parent-select'>
                          <SelectValue placeholder='选择挂接父节点' />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_PARENT_VALUE}>
                            不挂接父节点（独立入谱）
                          </SelectItem>
                          {detail.parentOptions.map((opt) => (
                            <SelectItem key={opt.id} value={opt.id}>
                              {opt.displayName}
                              {opt.generationWord ? ` · ${opt.generationWord}字辈` : ''}
                              {opt.birthYear ? ` (${opt.birthYear})` : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className='space-y-1.5'>
                      <Label className='text-xs text-muted-foreground'>
                        亲子关系类型
                      </Label>
                      <Select
                        value={attachRelationKind}
                        onValueChange={(v) =>
                          setAttachRelationKind(v as LineageParentRelationKind)
                        }
                        disabled={attachParentId === NO_PARENT_VALUE}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(
                            Object.keys(
                              PARENT_KIND_LABELS,
                            ) as LineageParentRelationKind[]
                          ).map((kind) => (
                            <SelectItem key={kind} value={kind}>
                              {PARENT_KIND_LABELS[kind]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              )}

              {/* 整户成员逐人决策卡片 */}
              <div className='space-y-4'>
                <h3 className='text-sm font-medium text-foreground'>
                  整户成员核对（共 {detail.members.length} 人）
                </h3>

                {detail.members.map((member) => {
                  const decision = decisions[member.memberKey] ?? {
                    action: 'create' as const,
                    targetPersonId: null,
                    overrideFields: [],
                  };
                  const matchedCandidate =
                    decision.action === 'merge' && decision.targetPersonId
                      ? member.duplicateCandidates.find(
                          (c) => c.id === decision.targetPersonId,
                        )
                      : undefined;

                  return (
                    <div
                      key={member.memberKey}
                      className='rounded-lg border border-border p-4 space-y-3'
                      data-testid={`census-member-card-${member.memberKey}`}
                    >
                      <div className='flex flex-wrap items-center justify-between gap-2'>
                        <div className='flex items-center gap-2.5'>
                          {member.avatarPreviewUrl && (
                            <a
                              href={member.avatarPreviewUrl}
                              target='_blank'
                              rel='noreferrer'
                              title='点击查看大图'
                              className='shrink-0 overflow-hidden rounded-full border border-border bg-muted'
                              data-testid={`census-member-avatar-${member.memberKey}`}
                            >
                              <img
                                src={member.avatarPreviewUrl}
                                alt={`${member.displayName} 暂存头像`}
                                className='h-10 w-10 object-cover'
                              />
                            </a>
                          )}
                          <Badge variant='outline'>{member.roleLabel}</Badge>
                          <span className='text-base font-semibold text-foreground'>
                            {member.displayName}
                          </span>
                          <span className='text-xs text-muted-foreground'>
                            {SEX_LABELS[member.sex] ?? member.sex} ·{' '}
                            {member.isLiving ? '在世' : '已故'}
                            {member.generationWord
                              ? ` · ${member.generationWord}字辈`
                              : ''}
                          </span>
                        </div>

                        {isPending && (
                          <div className='flex items-center gap-1.5'>
                            <Button
                              type='button'
                              size='sm'
                              variant={
                                decision.action === 'create'
                                  ? 'default'
                                  : 'outline'
                              }
                              className='h-7 gap-1 px-2.5 text-xs'
                              onClick={() =>
                                updateDecision(member.memberKey, {
                                  action: 'create',
                                })
                              }
                            >
                              <UserPlus className='h-3.5 w-3.5' />
                              新建族人
                            </Button>
                            <Button
                              type='button'
                              size='sm'
                              variant={
                                decision.action === 'merge'
                                  ? 'default'
                                  : 'outline'
                              }
                              className='h-7 gap-1 px-2.5 text-xs'
                              onClick={() =>
                                updateDecision(member.memberKey, {
                                  action: 'merge',
                                  targetPersonId:
                                    decision.targetPersonId ??
                                    member.duplicateCandidates[0]?.id ??
                                    detail.parentOptions[0]?.id ??
                                    null,
                                })
                              }
                            >
                              <GitMerge className='h-3.5 w-3.5' />
                              合并已有
                            </Button>
                            {member.role !== 'main' && (
                              <Button
                                type='button'
                                size='sm'
                                variant={
                                  decision.action === 'skip'
                                    ? 'secondary'
                                    : 'ghost'
                                }
                                className='h-7 px-2 text-xs text-muted-foreground'
                                onClick={() =>
                                  updateDecision(member.memberKey, {
                                    action: 'skip',
                                  })
                                }
                              >
                                跳过
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 疑似重复提示 */}
                      {member.duplicateCandidates.length > 0 && isPending && (
                        <div className='rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs space-y-1.5'>
                          <div className='flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300'>
                            <Sparkles className='h-3.5 w-3.5' />
                            检测到 {member.duplicateCandidates.length}{' '}
                            位同谱系图疑似已有族人：
                          </div>
                          <div className='flex flex-wrap gap-2'>
                            {member.duplicateCandidates.map((cand) => (
                              <button
                                key={cand.id}
                                type='button'
                                onClick={() =>
                                  updateDecision(member.memberKey, {
                                    action: 'merge',
                                    targetPersonId: cand.id,
                                  })
                                }
                                className='inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-background px-2 py-1 text-left transition-colors hover:bg-amber-500/10'
                              >
                                <span className='font-medium text-foreground'>
                                  {cand.displayName}
                                </span>
                                {cand.birthYear && (
                                  <span className='text-muted-foreground'>
                                    ({cand.birthYear})
                                  </span>
                                )}
                                <span className='text-amber-700 dark:text-amber-300'>
                                  {cand.matchReasons.join(' · ')}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 成员基本信息一览 */}
                      {decision.action !== 'merge' && (
                        <div className='grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground'>
                          {member.courtesyName && (
                            <div>字：{member.courtesyName}</div>
                          )}
                          {member.artName && <div>号：{member.artName}</div>}
                          {member.birthDate && (
                            <div>出生：{member.birthDate}</div>
                          )}
                          {member.deathDate && (
                            <div>卒日：{member.deathDate}</div>
                          )}
                          {member.education && (
                            <div>学历：{member.education}</div>
                          )}
                          {member.occupation && (
                            <div>职业：{member.occupation}</div>
                          )}
                          {member.phone && <div>手机：{member.phone}</div>}
                          {member.idCard && <div>身份证：{member.idCard}</div>}
                          {member.currentResidence && (
                            <div className='col-span-2'>
                              现居地：{member.currentResidence}
                            </div>
                          )}
                          {member.biography && (
                            <div className='col-span-2'>
                              简介：{member.biography}
                            </div>
                          )}
                        </div>
                      )}

                      {/* 合并目标选择与字段级对比表 */}
                      {isPending && decision.action === 'merge' && (
                        <div className='space-y-3 rounded-md border border-border/80 bg-muted/20 p-3'>
                          <div className='space-y-1.5'>
                            <Label className='text-xs text-muted-foreground'>
                              合并目标谱系人物（默认空白补全优先，冲突字段需手动勾选覆盖）
                            </Label>
                            <Select
                              value={decision.targetPersonId ?? ''}
                              onValueChange={(val) =>
                                updateDecision(member.memberKey, {
                                  targetPersonId: val,
                                  overrideFields: [],
                                })
                              }
                            >
                              <SelectTrigger>
                                <SelectValue placeholder='请选择已有族人' />
                              </SelectTrigger>
                              <SelectContent>
                                {detail.parentOptions.map((opt) => (
                                  <SelectItem key={opt.id} value={opt.id}>
                                    {opt.displayName}
                                    {opt.generationWord
                                      ? ` · ${opt.generationWord}字辈`
                                      : ''}
                                    {opt.birthYear ? ` (${opt.birthYear})` : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          {matchedCandidate && (
                            <div className='overflow-x-auto rounded border border-border bg-background'>
                              <table className='w-full text-xs'>
                                <thead>
                                  <tr className='border-b border-border bg-muted/40 text-left text-muted-foreground'>
                                    <th className='px-2.5 py-1.5 font-medium'>
                                      字段
                                    </th>
                                    <th className='px-2.5 py-1.5 font-medium'>
                                      已有值
                                    </th>
                                    <th className='px-2.5 py-1.5 font-medium'>
                                      申报值
                                    </th>
                                    <th className='px-2.5 py-1.5 font-medium text-right'>
                                      策略
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className='divide-y divide-border/60'>
                                  {MERGE_FIELD_DEFS.map((def) => {
                                    const inc = def.getIncoming(member);
                                    if (!inc) return null;
                                    const ext = def.getExisting(matchedCandidate);
                                    const isBlankFill = !ext;
                                    const isSame = ext === inc;
                                    const isConflict = Boolean(ext && !isSame);
                                    const checked =
                                      decision.overrideFields.includes(
                                        def.field,
                                      );

                                    return (
                                      <tr key={def.field}>
                                        <td className='px-2.5 py-1.5 text-muted-foreground'>
                                          {def.label}
                                        </td>
                                        <td className='px-2.5 py-1.5 text-foreground'>
                                          {ext ?? (
                                            <span className='text-muted-foreground/60'>
                                              （空）
                                            </span>
                                          )}
                                        </td>
                                        <td className='px-2.5 py-1.5 font-medium text-foreground'>
                                          {inc}
                                        </td>
                                        <td className='px-2.5 py-1.5 text-right'>
                                          {isBlankFill && (
                                            <Badge
                                              variant='secondary'
                                              className='text-[10px]'
                                            >
                                              空白补全
                                            </Badge>
                                          )}
                                          {isSame && (
                                            <span className='text-muted-foreground'>
                                              一致
                                            </span>
                                          )}
                                          {isConflict && (
                                            <label className='inline-flex cursor-pointer items-center gap-1.5'>
                                              <Checkbox
                                                checked={checked}
                                                onCheckedChange={(v) =>
                                                  toggleOverrideField(
                                                    member.memberKey,
                                                    def.field,
                                                    Boolean(v),
                                                  )
                                                }
                                              />
                                              <span>覆盖</span>
                                            </label>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 驳回原因输入区 */}
              {isPending && rejectMode && (
                <div className='rounded-lg border border-destructive/40 bg-destructive/5 p-4 space-y-2.5'>
                  <Label htmlFor='census-reject-reason' className='text-sm font-medium text-destructive'>
                    填写驳回原因（将同步展示给小程序端宗亲）
                  </Label>
                  <Textarea
                    id='census-reject-reason'
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder='例如：请补充本人出生年份，或确认父亲姓名是否与谱系一致'
                    rows={3}
                    maxLength={500}
                  />
                  <div className='flex items-center justify-end gap-2'>
                    <Button
                      type='button'
                      size='sm'
                      variant='ghost'
                      disabled={submitting !== null}
                      onClick={() => setRejectMode(false)}
                    >
                      取消
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      variant='destructive'
                      disabled={submitting !== null}
                      onClick={() => void handleReject()}
                      data-testid='census-confirm-reject-btn'
                    >
                      {submitting === 'reject' && (
                        <Loader2 className='mr-1.5 h-3.5 w-3.5 animate-spin' />
                      )}
                      确认驳回
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {isPending && (
          <SheetFooter className='border-t border-border px-6 py-4 flex-row items-center justify-between gap-3'>
            <Button
              type='button'
              variant='outline'
              className='text-destructive hover:text-destructive'
              disabled={submitting !== null}
              onClick={() => setRejectMode((prev) => !prev)}
              data-testid='census-reject-toggle-btn'
            >
              <XCircle className='mr-1.5 h-4 w-4' />
              驳回修改
            </Button>
            <Button
              type='button'
              disabled={submitting !== null || detailQuery.isPending}
              onClick={() => void handleApprove()}
              data-testid='census-confirm-approve-btn'
            >
              {submitting === 'approve' ? (
                <Loader2 className='mr-1.5 h-4 w-4 animate-spin' />
              ) : (
                <CheckCircle2 className='mr-1.5 h-4 w-4' />
              )}
              确认入谱
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
};
