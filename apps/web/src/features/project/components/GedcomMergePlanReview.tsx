import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  GitMerge,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  GedcomMergeDecision,
  GedcomMergeMatch,
  GedcomMergePreview,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type {
  MergeDecisionMap,
  MergePlanSummary,
} from '@/features/lineage/gedcomMergePlan';

type PlanTab = 'duplicates' | 'matched' | 'new';

export interface GedcomMergePlanReviewProps {
  targetLineageName: string;
  preview: GedcomMergePreview;
  decisions: MergeDecisionMap;
  summary: MergePlanSummary;
  onChangeDecision: (xref: string, decision: GedcomMergeDecision | null) => void;
  onResetDecisions: () => void;
}

function formatLifeSpanShort(
  birthYear?: number | null,
  deathYear?: number | null,
): string {
  if (birthYear && deathYear) return `${birthYear}–${deathYear}`;
  if (birthYear) return `${birthYear}–`;
  if (deathYear) return `–${deathYear}`;
  return '生卒不详';
}

function formatSexShort(sex: string): string {
  if (sex === 'male') return '男';
  if (sex === 'female') return '女';
  if (sex === 'other') return '其他';
  return '未知';
}

function formatAnchorLabel(
  anchor: GedcomMergeMatch['matchedAnchors'][number],
): string {
  if (anchor === 'uid') return 'UID 精确匹配';
  if (anchor === 'exid') return '外部标识（EXID）';
  if (anchor === 'sourceXref') return '同源标识';
  if (anchor === 'birthYear') return '出生年';
  if (anchor === 'deathYear') return '卒年';
  return '父母谱名';
}

export const GedcomMergePlanReview: React.FC<GedcomMergePlanReviewProps> = ({
  targetLineageName,
  preview,
  decisions,
  summary,
  onChangeDecision,
  onResetDecisions,
}) => {
  const defaultTab: PlanTab =
    preview.possibleDuplicates.length > 0
      ? 'duplicates'
      : preview.matchedPersons.length > 0
        ? 'matched'
        : 'new';

  const [activeTab, setActiveTab] = useState<PlanTab>(defaultTab);
  const [searchQuery, setSearchQuery] = useState('');

  const conflictXrefs = useMemo(() => {
    const set = new Set<string>();
    for (const c of summary.duplicateTargetConflicts) {
      for (const xref of c.xrefs) set.add(xref);
    }
    return set;
  }, [summary.duplicateTargetConflicts]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredDuplicates = useMemo(
    () =>
      preview.possibleDuplicates.filter(
        (d) =>
          !normalizedQuery ||
          d.displayName.toLowerCase().includes(normalizedQuery) ||
          d.xref.toLowerCase().includes(normalizedQuery),
      ),
    [preview.possibleDuplicates, normalizedQuery],
  );

  const filteredMatched = useMemo(
    () =>
      preview.matchedPersons.filter(
        (m) =>
          !normalizedQuery ||
          m.displayName.toLowerCase().includes(normalizedQuery) ||
          m.existingDisplayName.toLowerCase().includes(normalizedQuery) ||
          m.xref.toLowerCase().includes(normalizedQuery),
      ),
    [preview.matchedPersons, normalizedQuery],
  );

  const filteredNew = useMemo(
    () =>
      preview.newPersons.filter(
        (n) =>
          !normalizedQuery ||
          n.displayName.toLowerCase().includes(normalizedQuery) ||
          n.xref.toLowerCase().includes(normalizedQuery),
      ),
    [preview.newPersons, normalizedQuery],
  );

  const pureNewTotal = Math.max(
    0,
    preview.newPersonCount - preview.possibleDuplicateCount,
  );

  return (
    <div className="space-y-3.5">
      {/* 顶部方案汇总栏 */}
      <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
            <GitMerge size={15} className="shrink-0 text-primary" />
            <span>
              合并方案 · 目标谱系「{targetLineageName}」
            </span>
          </div>
          {summary.overrideCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={onResetDecisions}
            >
              <RotateCcw size={12} className="mr-1" />
              恢复默认
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-md border border-border bg-background px-2.5 py-2">
            <div className="text-[11px] text-muted-foreground">目标既有族人</div>
            <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-foreground">
              {preview.existingPersonCount}
            </div>
          </div>
          <div className="rounded-md border border-border bg-background px-2.5 py-2">
            <div className="text-[11px] text-muted-foreground">预计新增族人</div>
            <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-primary">
              +{summary.finalNewCount}
            </div>
          </div>
          <div className="rounded-md border border-border bg-background px-2.5 py-2">
            <div className="text-[11px] text-muted-foreground">合并复用（只补空）</div>
            <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-foreground">
              {summary.finalMatchedCount}
            </div>
          </div>
          <div className="rounded-md border border-border bg-background px-2.5 py-2">
            <div className="text-[11px] text-muted-foreground">已跳过（不导入）</div>
            <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-muted-foreground">
              {summary.finalSkippedCount}
            </div>
          </div>
        </div>

        <p className="text-[12px] leading-relaxed text-muted-foreground">
          只增不删，100% 保留既有族人档案、传记与账号绑定；基础新增关系约{' '}
          {preview.newRelationCount} 条
          {preview.duplicateRelationCount > 0
            ? `（已去重 ${preview.duplicateRelationCount} 条）`
            : ''}
          {preview.cycleSkippedCount > 0
            ? `，已拦截 ${preview.cycleSkippedCount} 条跨图成环边`
            : ''}
          {summary.finalSkippedCount > 0
            ? `；已跳过 ${summary.finalSkippedCount} 人（将连带忽略约 ${summary.estimatedSkippedRelationCount} 条关联关系）`
            : ''}
          。
        </p>
      </div>

      {/* 目标互斥冲突阻断提示 */}
      {summary.duplicateTargetConflicts.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-[12px] text-destructive"
        >
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">
              存在目标族人冲突，请调整后再确认合并：
            </p>
            {summary.duplicateTargetConflicts.map((c) => (
              <p key={c.targetPersonId}>
                导入人物 {c.xrefs.join('、')} 同时指向已有族人「
                {c.targetDisplayName}」，同一已有族人仅可合并一次。
              </p>
            ))}
          </div>
        </div>
      )}

      {/* 三组 Tab + 搜索栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="合并方案分组"
          className="inline-flex rounded-lg border border-border bg-[var(--surface-subtle)] p-0.5 text-[12px]"
        >
          <button
            type="button"
            role="tab"
            id="merge-plan-tab-duplicates"
            aria-controls="merge-plan-panel-duplicates"
            aria-selected={activeTab === 'duplicates'}
            onClick={() => setActiveTab('duplicates')}
            className={`cursor-pointer rounded-md px-2.5 py-1.5 font-medium transition-colors ${
              activeTab === 'duplicates'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            需核对（{preview.possibleDuplicateCount}）
          </button>
          <button
            type="button"
            role="tab"
            id="merge-plan-tab-matched"
            aria-controls="merge-plan-panel-matched"
            aria-selected={activeTab === 'matched'}
            onClick={() => setActiveTab('matched')}
            className={`cursor-pointer rounded-md px-2.5 py-1.5 font-medium transition-colors ${
              activeTab === 'matched'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            自动复用（{preview.matchedPersonCount}）
          </button>
          <button
            type="button"
            role="tab"
            id="merge-plan-tab-new"
            aria-controls="merge-plan-panel-new"
            aria-selected={activeTab === 'new'}
            onClick={() => setActiveTab('new')}
            className={`cursor-pointer rounded-md px-2.5 py-1.5 font-medium transition-colors ${
              activeTab === 'new'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            纯新增（{pureNewTotal}）
          </button>
        </div>

        <div className="relative w-full sm:w-56">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索族人"
            aria-label="按谱名或标识筛选合并方案"
            className="h-8 pl-8 text-[12px]"
          />
        </div>
      </div>

      {/* Tab 1: 需核对（疑似重名） */}
      {activeTab === 'duplicates' && (
        <div id="merge-plan-panel-duplicates" role="tabpanel" aria-labelledby="merge-plan-tab-duplicates" className="space-y-1.5">
          {preview.possibleDuplicatesTruncated && (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <AlertTriangle size={12} className="shrink-0" />
              仅展示前 {preview.possibleDuplicates.length} 条疑似重名明细（共{' '}
              {preview.possibleDuplicateCount} 条），其余将按默认策略作为新人追加。
            </p>
          )}
          {filteredDuplicates.length === 0 ? (
            <div className="rounded-lg border border-border bg-[var(--surface-subtle)] px-4 py-6 text-center text-[12px] text-muted-foreground">
              {preview.possibleDuplicates.length === 0
                ? '无疑似重名'
                : '无匹配条目'}
            </div>
          ) : (
            <div className="max-h-[300px] overflow-auto rounded-lg border border-border bg-background">
              <table className="w-full text-left text-[12px]">
                <thead className="sticky top-0 z-10 border-b border-border bg-[var(--surface-subtle)] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">导入人物</th>
                    <th className="px-3 py-2 font-medium">说明</th>
                    <th className="px-3 py-2 font-medium w-[230px]">处置方案</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filteredDuplicates.map((dup) => {
                    const dec = decisions[dup.xref];
                    const selectValue =
                      dec?.action === 'skip'
                        ? 'skip'
                        : dec?.action === 'merge' && dec.targetPersonId
                          ? `merge:${dec.targetPersonId}`
                          : 'default';
                    const hasConflict = conflictXrefs.has(dup.xref);
                    return (
                      <tr
                        key={dup.xref}
                        className={hasConflict ? 'bg-destructive/5' : undefined}
                      >
                        <td className="px-3 py-2 align-top">
                          <div className="font-medium text-foreground">
                            {dup.displayName}{' '}
                            <span className="font-mono text-[11px] font-normal text-muted-foreground">
                              {dup.xref}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {formatSexShort(dup.sex)} ·{' '}
                            {formatLifeSpanShort(dup.birthYear, dup.deathYear)}
                            {dup.parentNames.length > 0
                              ? ` · 父母：${dup.parentNames.join('、')}`
                              : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 align-top text-[11px] leading-relaxed text-muted-foreground">
                          {dup.reason}
                        </td>
                        <td className="px-3 py-2 align-top">
                          <select
                            aria-label={`${dup.displayName} 处置方案`}
                            value={selectValue}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === 'default') {
                                onChangeDecision(dup.xref, null);
                              } else if (val === 'skip') {
                                onChangeDecision(dup.xref, {
                                  xref: dup.xref,
                                  action: 'skip',
                                });
                              } else if (val.startsWith('merge:')) {
                                onChangeDecision(dup.xref, {
                                  xref: dup.xref,
                                  action: 'merge',
                                  targetPersonId: val.slice(6),
                                });
                              }
                            }}
                            className={`h-8 w-full rounded-md border bg-background px-2 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                              hasConflict
                                ? 'border-destructive'
                                : 'border-input'
                            }`}
                          >
                            <option value="default">作为新人追加（默认）</option>
                            {dup.candidates.map((c) => (
                              <option
                                key={c.existingPersonId}
                                value={`merge:${c.existingPersonId}`}
                              >
                                合并到：{c.displayName}（
                                {formatLifeSpanShort(c.birthYear, c.deathYear)}
                                {c.parentNames.length > 0
                                  ? ` / 父:${c.parentNames[0]}`
                                  : ''}
                                ）
                              </option>
                            ))}
                            <option value="skip">
                              跳过（不导入，忽略 {dup.relationCount} 条关联边）
                            </option>
                          </select>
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

      {/* Tab 2: 高置信度自动复用 */}
      {activeTab === 'matched' && (
        <div id="merge-plan-panel-matched" role="tabpanel" aria-labelledby="merge-plan-tab-matched" className="space-y-1.5">
          {preview.matchedPersonsTruncated && (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <AlertTriangle size={12} className="shrink-0" />
              仅展示前 {preview.matchedPersons.length} 条自动复用明细（共{' '}
              {preview.matchedPersonCount} 人），其余将按默认策略只补空复用。
            </p>
          )}
          {filteredMatched.length === 0 ? (
            <div className="rounded-lg border border-border bg-[var(--surface-subtle)] px-4 py-6 text-center text-[12px] text-muted-foreground">
              {preview.matchedPersons.length === 0
                ? '暂无自动复用'
                : '无匹配条目'}
            </div>
          ) : (
            <div className="max-h-[300px] overflow-auto rounded-lg border border-border bg-background">
              <table className="w-full text-left text-[12px]">
                <thead className="sticky top-0 z-10 border-b border-border bg-[var(--surface-subtle)] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">复用族人</th>
                    <th className="px-3 py-2 font-medium">命中锚点与预计补齐</th>
                    <th className="px-3 py-2 font-medium w-[200px]">处置方案</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filteredMatched.map((m) => {
                    const dec = decisions[m.xref];
                    const selectValue =
                      dec?.action === 'create'
                        ? 'create'
                        : dec?.action === 'skip'
                          ? 'skip'
                          : 'default';
                    const hasConflict = conflictXrefs.has(m.xref);
                    const enrichParts: string[] = [];
                    if (m.fillFields.length > 0) {
                      enrichParts.push(`补齐：${m.fillFields.join('、')}`);
                    }
                    if (m.addedNameCount > 0) {
                      enrichParts.push(`+${m.addedNameCount} 称谓`);
                    }
                    if (m.addedEventCount > 0) {
                      enrichParts.push(`+${m.addedEventCount} 事件`);
                    }

                    return (
                      <tr
                        key={`${m.xref}-${m.existingPersonId}`}
                        className={hasConflict ? 'bg-destructive/5' : undefined}
                      >
                        <td className="px-3 py-2 align-top">
                          <div className="font-medium text-foreground">
                            {m.existingDisplayName}{' '}
                            <span className="font-mono text-[11px] font-normal text-muted-foreground">
                              {m.xref}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {formatLifeSpanShort(m.birthYear, m.deathYear)}
                          </div>
                        </td>
                        <td className="px-3 py-2 align-top text-[11px] leading-relaxed text-muted-foreground">
                          <div>
                            锚点：
                            {m.matchedAnchors.map(formatAnchorLabel).join('、')}
                          </div>
                          <div>
                            {enrichParts.length > 0
                              ? enrichParts.join(' · ')
                              : '无空字段需补齐（仅复用关系锚点）'}
                          </div>
                        </td>
                        <td className="px-3 py-2 align-top">
                          <select
                            aria-label={`${m.existingDisplayName} 处置方案`}
                            value={selectValue}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === 'default') {
                                onChangeDecision(m.xref, null);
                              } else if (val === 'create') {
                                onChangeDecision(m.xref, {
                                  xref: m.xref,
                                  action: 'create',
                                });
                              } else if (val === 'skip') {
                                onChangeDecision(m.xref, {
                                  xref: m.xref,
                                  action: 'skip',
                                });
                              }
                            }}
                            className={`h-8 w-full rounded-md border bg-background px-2 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                              hasConflict
                                ? 'border-destructive'
                                : 'border-input'
                            }`}
                          >
                            <option value="default">合并复用（默认）</option>
                            <option value="create">改作新人追加</option>
                            <option value="skip">
                              跳过（不导入，忽略 {m.relationCount} 条关联边）
                            </option>
                          </select>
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

      {/* Tab 3: 纯新增 */}
      {activeTab === 'new' && (
        <div id="merge-plan-panel-new" role="tabpanel" aria-labelledby="merge-plan-tab-new" className="space-y-1.5">
          {preview.newPersonsTruncated && (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <AlertTriangle size={12} className="shrink-0" />
              仅预览前 {preview.newPersons.length} 位纯新增族人（共{' '}
              {pureNewTotal} 位），其余将一并追加写入。
            </p>
          )}
          {filteredNew.length === 0 ? (
            <div className="rounded-lg border border-border bg-[var(--surface-subtle)] px-4 py-6 text-center text-[12px] text-muted-foreground">
              {preview.newPersons.length === 0
                ? '无纯新增族人'
                : '无匹配条目'}
            </div>
          ) : (
            <div className="max-h-[300px] overflow-auto rounded-lg border border-border bg-background">
              <table className="w-full text-left text-[12px]">
                <thead className="sticky top-0 z-10 border-b border-border bg-[var(--surface-subtle)] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">谱名</th>
                    <th className="px-3 py-2 font-medium">信息</th>
                    <th className="px-3 py-2 font-medium w-[190px]">处置方案</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filteredNew.map((np) => {
                    const dec = decisions[np.xref];
                    const selectValue = dec?.action === 'skip' ? 'skip' : 'default';
                    return (
                      <tr key={np.xref}>
                        <td className="px-3 py-2 align-top">
                          <div className="font-medium text-foreground">
                            {np.displayName}{' '}
                            <span className="font-mono text-[11px] font-normal text-muted-foreground">
                              {np.xref}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2 align-top text-[11px] text-muted-foreground">
                          {formatSexShort(np.sex)} ·{' '}
                          {formatLifeSpanShort(np.birthYear, np.deathYear)} ·{' '}
                          {np.relationCount} 条关系 · {np.eventCount} 条事件
                        </td>
                        <td className="px-3 py-2 align-top">
                          <select
                            aria-label={`${np.displayName} 处置方案`}
                            value={selectValue}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === 'default') {
                                onChangeDecision(np.xref, null);
                              } else if (val === 'skip') {
                                onChangeDecision(np.xref, {
                                  xref: np.xref,
                                  action: 'skip',
                                });
                              }
                            }}
                            className="h-8 w-full rounded-md border border-input bg-background px-2 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <option value="default">作为新人追加（默认）</option>
                            <option value="skip">
                              跳过（不导入，忽略 {np.relationCount} 条关联边）
                            </option>
                          </select>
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
};
