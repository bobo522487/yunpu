import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import { ModalFooter, ModalHeader, ModalShell } from '@/components/ui/modal';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { PersonDto } from '../../lineage/api';
import {
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';
import type { CatalogLineageNode, DescendantScope } from '../types';

export interface AddLineageModalProps {
  open: boolean;
  projectId: string;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  onClose: () => void;
  onConfirm: (payload: Omit<CatalogLineageNode, 'id' | 'nodeType'>) => void;
}

interface FlatChartOption {
  id: string;
  name: string;
}

function collectCharts(
  items: TreeItem[],
  acc: FlatChartOption[] = [],
): FlatChartOption[] {
  for (const item of items) {
    if (item.type === 'chart') {
      acc.push({
        id: String(item.id),
        name: String(item.data?.name ?? '未命名谱系'),
      });
    }
    if (item.children?.length) {
      collectCharts(item.children, acc);
    }
  }
  return acc;
}

const SCOPE_OPTIONS: ReadonlyArray<{ value: DescendantScope; label: string }> =
  [
    { value: 'all', label: '全部后代' },
    { value: 'member', label: '指定结束族丁（不含）' },
    { value: 'member_inclusive', label: '指定结束族丁（含）' },
    { value: 'generations', label: '指定结束世数' },
  ];

/**
 * 添加谱系弹窗（ADR-0108）：单栏精简表单，聚焦起始族丁、支派后裔范围与支系名称。
 */
export const AddLineageModal: React.FC<AddLineageModalProps> = ({
  open,
  projectId,
  lineageTree,
  personsByChart,
  graphIndexByChart,
  onClose,
  onConfirm,
}) => {
  const charts = useMemo(() => collectCharts(lineageTree), [lineageTree]);
  const [selectedChartId, setSelectedChartId] = useState<string>('');
  const [startKeyword, setStartKeyword] = useState('');
  const [startMemberId, setStartMemberId] = useState<string>('');
  const [scope, setScope] = useState<DescendantScope>('all');
  const [endKeyword, setEndKeyword] = useState('');
  const [endMemberId, setEndMemberId] = useState<string>('');
  const [maxGenerations, setMaxGenerations] = useState<number>(5);
  const [branchTitle, setBranchTitle] = useState('');

  const handleClose = () => {
    setSelectedChartId(charts[0]?.id ?? '');
    setStartKeyword('');
    setStartMemberId('');
    setScope('all');
    setEndKeyword('');
    setEndMemberId('');
    setMaxGenerations(5);
    setBranchTitle('');
    onClose();
  };

  const activeChartId =
    selectedChartId && charts.some((c) => c.id === selectedChartId)
      ? selectedChartId
      : (charts[0]?.id ?? '');
  const activeChart = charts.find((c) => c.id === activeChartId) ?? null;

  const chartKey = `${projectId}::${activeChartId}`;
  const rawPersons = useMemo(
    () => personsByChart[chartKey] ?? personsByChart[activeChartId] ?? [],
    [personsByChart, chartKey, activeChartId],
  );
  const graphIndex =
    graphIndexByChart[chartKey] ?? graphIndexByChart[activeChartId];

  const selectablePersons = useMemo(() => {
    const base = graphIndex
      ? rawPersons.filter((p) => !resolveAttachedSpouseAnchorId(graphIndex, p.id))
      : rawPersons;
    return [...base].sort((a, b) => {
      const genA = graphIndex ? getPersonGeneration(a.id, graphIndex) : 1;
      const genB = graphIndex ? getPersonGeneration(b.id, graphIndex) : 1;
      if (genA !== genB) return genA - genB;
      return a.displayName.localeCompare(b.displayName, 'zh-CN');
    });
  }, [rawPersons, graphIndex]);

  const filteredStartPersons = useMemo(() => {
    const kw = startKeyword.trim().toLowerCase();
    if (!kw) return selectablePersons;
    return selectablePersons.filter((p) =>
      p.displayName.toLowerCase().includes(kw),
    );
  }, [selectablePersons, startKeyword]);

  const filteredEndPersons = useMemo(() => {
    const kw = endKeyword.trim().toLowerCase();
    const list = selectablePersons.filter((p) => p.id !== startMemberId);
    if (!kw) return list;
    return list.filter((p) => p.displayName.toLowerCase().includes(kw));
  }, [selectablePersons, startMemberId, endKeyword]);

  const startPerson = useMemo(
    () => selectablePersons.find((p) => p.id === startMemberId) ?? null,
    [selectablePersons, startMemberId],
  );
  const endPerson = useMemo(
    () => selectablePersons.find((p) => p.id === endMemberId) ?? null,
    [selectablePersons, endMemberId],
  );

  const needsEndMember = scope === 'member' || scope === 'member_inclusive';
  const canSubmit =
    Boolean(activeChart && startPerson) &&
    (!needsEndMember || Boolean(endPerson));

  const formatMemberLabel = (person: PersonDto) => {
    const gen = graphIndex ? getPersonGeneration(person.id, graphIndex) : 1;
    return `[${gen}世] ${person.displayName || '未命名族人'}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChart || !startPerson || !canSubmit) return;
    const startName = startPerson.displayName || '未命名族人';
    const resolvedTitle = branchTitle.trim() || `${startName}支系`;
    onConfirm({
      chartId: activeChart.id,
      chartName: activeChart.name,
      startMemberId: startPerson.id,
      startMemberName: startName,
      descendantScope: scope,
      ...(needsEndMember && endPerson
        ? {
            endMemberId: endPerson.id,
            endMemberName: endPerson.displayName || '未命名族人',
          }
        : {}),
      ...(scope === 'generations' ? { maxGenerations } : {}),
      totalTitle: resolvedTitle,
      eyebrowTitle: resolvedTitle,
      indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
    });
    handleClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={handleClose}
      size="md"
      zIndexClass="z-[95]"
      ariaLabel="添加谱系"
      className="max-h-[88vh] flex flex-col"
    >
      <ModalHeader title="添加谱系" onClose={handleClose} />

      <form
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
          {/* 1. 起始族丁 * */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[13px] font-medium text-foreground">
                起始族丁 <span className="text-destructive">*</span>
              </label>
              {startPerson && (
                <span className="text-[12px] text-primary font-medium truncate">
                  已选：{formatMemberLabel(startPerson)}
                </span>
              )}
            </div>

            {charts.length > 1 && (
              <FormSelect
                size="sm"
                value={activeChartId}
                onValueChange={(nextId) => {
                  setSelectedChartId(nextId);
                  setStartMemberId('');
                  setEndMemberId('');
                }}
                options={charts.map((c) => ({ value: c.id, label: c.name }))}
                className="w-full bg-background"
              />
            )}

            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="text"
                value={startKeyword}
                onChange={(e) => setStartKeyword(e.target.value)}
                placeholder="搜索并选择起始族丁"
                aria-label="搜索起始族丁"
                data-modal-autofocus="true"
                className="yp-touch-target h-9 pl-8 pr-8 text-[13px]"
              />
              {startKeyword && (
                <button
                  type="button"
                  onClick={() => setStartKeyword('')}
                  aria-label="清空起始族丁搜索"
                  className="yp-touch-target absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="max-h-40 overflow-y-auto rounded-lg border border-border bg-background divide-y divide-border/50">
              {!activeChart || selectablePersons.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-muted-foreground">
                  当前谱系暂无可选族人
                </div>
              ) : filteredStartPersons.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-muted-foreground">
                  未找到匹配的族人
                </div>
              ) : (
                filteredStartPersons.map((person) => {
                  const selected = person.id === startMemberId;
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => {
                        setStartMemberId(person.id);
                        if (endMemberId === person.id) setEndMemberId('');
                      }}
                      className={`yp-touch-target w-full px-3 py-2 text-left text-[13px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-primary/10 text-primary font-medium'
                          : 'hover:bg-[var(--surface-hover)] text-foreground'
                      }`}
                    >
                      <span className="truncate">
                        {formatMemberLabel(person)}
                      </span>
                      {selected && <Check size={14} className="shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* 2. 支派后裔范围 */}
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-medium text-foreground">
              支派后裔范围
            </legend>
            <div className="space-y-1.5">
              {SCOPE_OPTIONS.map((opt) => {
                const checked = scope === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`yp-touch-target flex items-center gap-2.5 px-3 py-2 rounded-lg border text-[13px] cursor-pointer transition-colors ${
                      checked
                        ? 'border-primary/60 bg-primary/[0.05] text-foreground font-medium'
                        : 'border-border bg-background text-foreground hover:bg-[var(--surface-hover)]/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="lineage-descendant-scope"
                      value={opt.value}
                      checked={checked}
                      onChange={() => setScope(opt.value)}
                      className="h-4 w-4 accent-primary cursor-pointer shrink-0"
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>

            {needsEndMember && (
              <div className="pt-1 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] text-muted-foreground">
                    选择结束族丁 <span className="text-destructive">*</span>
                  </span>
                  {endPerson && (
                    <span className="text-[12px] text-primary font-medium truncate">
                      已选：{formatMemberLabel(endPerson)}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Search
                    size={13}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    type="text"
                    value={endKeyword}
                    onChange={(e) => setEndKeyword(e.target.value)}
                    placeholder="搜索结束族丁"
                    aria-label="搜索结束族丁"
                    className="yp-touch-target h-8 pl-8 pr-8 text-[12px]"
                  />
                </div>
                <div className="max-h-32 overflow-y-auto rounded-lg border border-border bg-background divide-y divide-border/50">
                  {filteredEndPersons.length === 0 ? (
                    <div className="py-4 text-center text-[12px] text-muted-foreground">
                      暂无可选结束族丁
                    </div>
                  ) : (
                    filteredEndPersons.map((person) => {
                      const selected = person.id === endMemberId;
                      return (
                        <button
                          key={person.id}
                          type="button"
                          onClick={() => setEndMemberId(person.id)}
                          className={`yp-touch-target w-full px-3 py-1.5 text-left text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            selected
                              ? 'bg-primary/10 text-primary font-medium'
                              : 'hover:bg-[var(--surface-hover)] text-foreground'
                          }`}
                        >
                          <span className="truncate">
                            {formatMemberLabel(person)}
                          </span>
                          {selected && <Check size={13} className="shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {scope === 'generations' && (
              <div className="pt-1 flex items-center gap-2 text-[13px]">
                <span className="text-muted-foreground">最多显示</span>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={maxGenerations}
                  onChange={(e) => {
                    const n = Math.max(
                      1,
                      Math.min(50, Number(e.target.value) || 1),
                    );
                    setMaxGenerations(n);
                  }}
                  aria-label="结束世数"
                  className="yp-touch-target w-20 h-8 px-2.5 text-[13px] tabular-nums"
                />
                <span className="text-muted-foreground">世（1–50）</span>
              </div>
            )}
          </fieldset>

          {/* 3. 支系名称（选填） */}
          <div className="space-y-1.5">
            <label
              htmlFor="add-lineage-branch-title"
              className="text-[13px] font-medium text-foreground block"
            >
              支系名称
              <span className="text-[12px] text-muted-foreground font-normal ml-1">
                （选填）
              </span>
            </label>
            <Input
              id="add-lineage-branch-title"
              type="text"
              maxLength={40}
              value={branchTitle}
              onChange={(e) => setBranchTitle(e.target.value)}
              placeholder={
                startPerson
                  ? `默认：${startPerson.displayName}支系`
                  : '留空则默认以起始族丁命名'
              }
              className="yp-touch-target h-9 text-[13px]"
            />
          </div>
        </div>

        <ModalFooter className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClose}
            className="yp-touch-target h-8 px-3 text-[12px]"
          >
            取消
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={!canSubmit}
            className="yp-touch-target h-8 px-3.5 text-[12px]"
          >
            添加至谱书
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};
