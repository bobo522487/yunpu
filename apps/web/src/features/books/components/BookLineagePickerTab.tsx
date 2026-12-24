import { Input } from '@/components/ui/input';
import { FormSelect } from '@/components/ui/form-select';
import React, { useEffect, useMemo } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { PersonDto } from '../../lineage/api';
import {
  getChildren,
  getParents,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';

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
        name: String(item.data?.name ?? '未命名世系'),
      });
    }
    if (item.children?.length) {
      collectCharts(item.children, acc);
    }
  }
  return acc;
}

interface MemberTreeRowProps {
  person: PersonDto;
  depth: number;
  graphIndex: LineageGraphIndex;
  personById: ReadonlyMap<string, PersonDto>;
  expandedIds: ReadonlySet<string>;
  onToggleExpand: (personId: string) => void;
  actionLabel: string;
  onPick: (person: PersonDto, generation: number) => void;
}

const MemberTreeRow: React.FC<MemberTreeRowProps> = ({
  person,
  depth,
  graphIndex,
  personById,
  expandedIds,
  onToggleExpand,
  actionLabel,
  onPick,
}) => {
  const generation = getPersonGeneration(person.id, graphIndex);
  const childPersons = getChildren(graphIndex, person.id)
    .map((edge) => personById.get(edge.childId))
    .filter((p): p is PersonDto => Boolean(p))
    .filter((p) => !resolveAttachedSpouseAnchorId(graphIndex, p.id));

  const hasChildren = childPersons.length > 0;
  const isExpanded = expandedIds.has(person.id);

  return (
    <div>
      <div
        className="group flex items-center gap-1.5 py-1.5 pr-2 rounded-md hover:bg-[var(--surface-hover)] transition-colors"
        style={{ paddingLeft: `${8 + depth * 16}px` }}
      >
        <button
          type="button"
          onClick={() => hasChildren && onToggleExpand(person.id)}
          aria-label={isExpanded ? '收起子代' : '展开子代'}
          className={`w-4 h-4 flex items-center justify-center shrink-0 rounded text-muted-foreground ${
            hasChildren
              ? 'hover:text-foreground cursor-pointer'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>

        <span className="truncate text-[13px] text-foreground flex-1 min-w-0">
          {person.displayName}
        </span>

        <span className="text-[12px] text-muted-foreground tabular-nums shrink-0">
          [{generation}世]
        </span>

        <button
          type="button"
          onClick={() => onPick(person, generation)}
          className="yp-touch-target ml-1 h-6 px-2 rounded text-[12px] font-medium text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
        >
          <Plus size={11} />
          <span>{actionLabel}</span>
        </button>
      </div>

      {hasChildren && isExpanded && (
        <div>
          {childPersons.map((child) => (
            <MemberTreeRow
              key={child.id}
              person={child}
              depth={depth + 1}
              graphIndex={graphIndex}
              personById={personById}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
              actionLabel={actionLabel}
              onPick={onPick}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export interface BookLineagePickerTabProps {
  projectId: string;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  actionLabel: string;
  selectedChartId: string;
  onSelectedChartIdChange: (value: string) => void;
  generationFilter: string;
  onGenerationFilterChange: (value: string) => void;
  memberKeyword: string;
  onMemberKeywordChange: (value: string) => void;
  expandedIds: Set<string>;
  onExpandedIdsChange: React.Dispatch<React.SetStateAction<Set<string>>>;
  expandedRootSig: string;
  onExpandedRootSigChange: (sig: string) => void;
  onPickLineageMember: (payload: {
    chartId: string;
    chartName: string;
    person: PersonDto;
    generation: number;
  }) => void;
}

export const BookLineagePickerTab: React.FC<BookLineagePickerTabProps> = ({
  projectId,
  lineageTree,
  personsByChart,
  graphIndexByChart,
  actionLabel,
  selectedChartId,
  onSelectedChartIdChange,
  generationFilter,
  onGenerationFilterChange,
  memberKeyword,
  onMemberKeywordChange,
  expandedIds,
  onExpandedIdsChange,
  expandedRootSig,
  onExpandedRootSigChange,
  onPickLineageMember,
}) => {
  const chartOptions = useMemo(() => collectCharts(lineageTree), [lineageTree]);

  const effectiveChartId = useMemo(() => {
    if (selectedChartId && chartOptions.some((c) => c.id === selectedChartId)) {
      return selectedChartId;
    }
    return chartOptions[0]?.id ?? '';
  }, [selectedChartId, chartOptions]);

  const activeChart = useMemo(
    () => chartOptions.find((c) => c.id === effectiveChartId) ?? null,
    [chartOptions, effectiveChartId],
  );

  const chartKey = `${projectId}::${effectiveChartId}`;
  const chartPersons = useMemo(
    () => personsByChart[chartKey] ?? personsByChart[effectiveChartId] ?? [],
    [personsByChart, chartKey, effectiveChartId],
  );
  const chartGraphIndex =
    graphIndexByChart[chartKey] ?? graphIndexByChart[effectiveChartId];

  const mainPersons = useMemo(() => {
    if (!chartGraphIndex) return chartPersons;
    return chartPersons.filter(
      (p) => !resolveAttachedSpouseAnchorId(chartGraphIndex, p.id),
    );
  }, [chartPersons, chartGraphIndex]);

  const personById = useMemo(
    () => new Map(chartPersons.map((p) => [p.id, p])),
    [chartPersons],
  );

  const rootPersons = useMemo(() => {
    if (!chartGraphIndex) return mainPersons;
    const roots = mainPersons.filter(
      (p) => getParents(chartGraphIndex, p.id).length === 0,
    );
    return roots.length > 0 ? roots : mainPersons.slice(0, 1);
  }, [mainPersons, chartGraphIndex]);

  // 默认展开当前世系根节点，方便一眼看到前两代（用 signature 避免切换 Tab 重挂载时覆盖手动展开态）
  const rootSig = `${effectiveChartId}::${rootPersons.map((p) => p.id).join(',')}`;
  useEffect(() => {
    if (rootPersons.length === 0 || expandedRootSig === rootSig) return;
    onExpandedRootSigChange(rootSig);
    onExpandedIdsChange(new Set(rootPersons.map((p) => p.id)));
  }, [
    rootPersons,
    rootSig,
    expandedRootSig,
    onExpandedRootSigChange,
    onExpandedIdsChange,
  ]);

  const generationOptions = useMemo(() => {
    if (!chartGraphIndex || mainPersons.length === 0) {
      return [{ value: 'all', label: '全部世代' }];
    }
    const gens = new Set<number>();
    for (const p of mainPersons) {
      gens.add(getPersonGeneration(p.id, chartGraphIndex));
    }
    const sorted = Array.from(gens).sort((a, b) => a - b);
    return [
      { value: 'all', label: '全部世代' },
      ...sorted.map((g) => ({ value: String(g), label: `${g}世` })),
    ];
  }, [mainPersons, chartGraphIndex]);

  const isFilteredListMode =
    generationFilter !== 'all' || memberKeyword.trim().length > 0;

  const filteredMembers = useMemo(() => {
    if (!chartGraphIndex) return [];
    const kw = memberKeyword.trim().toLowerCase();
    const targetGen =
      generationFilter === 'all' ? null : Number(generationFilter);
    return mainPersons
      .filter((p) => {
        if (
          targetGen !== null &&
          getPersonGeneration(p.id, chartGraphIndex) !== targetGen
        ) {
          return false;
        }
        if (kw && !p.displayName.toLowerCase().includes(kw)) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          getPersonGeneration(a.id, chartGraphIndex) -
          getPersonGeneration(b.id, chartGraphIndex),
      );
  }, [mainPersons, chartGraphIndex, memberKeyword, generationFilter]);

  const toggleExpand = (personId: string) => {
    onExpandedIdsChange((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) {
        next.delete(personId);
      } else {
        next.add(personId);
      }
      return next;
    });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="p-3 space-y-2 border-b border-border/70 shrink-0">
        <div className="grid grid-cols-12 gap-2">
          <div className="col-span-7">
            <FormSelect
              size="sm"
              value={effectiveChartId}
              onValueChange={(val) => {
                onSelectedChartIdChange(val);
                onGenerationFilterChange('all');
              }}
              className="w-full bg-background"
              options={
                chartOptions.length > 0
                  ? chartOptions.map((c) => ({ value: c.id, label: c.name }))
                  : [{ value: '', label: '暂无世系' }]
              }
            />
          </div>
          <div className="col-span-5">
            <FormSelect
              size="sm"
              value={generationFilter}
              onValueChange={onGenerationFilterChange}
              className="w-full bg-background"
              options={generationOptions}
            />
          </div>
        </div>

        <div className="relative">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="text"
            value={memberKeyword}
            onChange={(e) => onMemberKeywordChange(e.target.value)}
            placeholder="搜索族人姓名"
            aria-label="搜索族人姓名"
            className="yp-touch-target w-full h-8 pl-7 pr-7 rounded-md border border-border bg-background text-[12px] text-foreground placeholder:text-muted-foreground/75 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/15 transition-colors"
          />
          {memberKeyword && (
            <button
              type="button"
              onClick={() => onMemberKeywordChange('')}
              aria-label="清空族人搜索"
              className="yp-touch-target absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5">
        {!activeChart || !chartGraphIndex || mainPersons.length === 0 ? (
          <div className="py-12 text-center text-[12px] text-muted-foreground">
            当前世系暂无可选族人
          </div>
        ) : isFilteredListMode ? (
          filteredMembers.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-muted-foreground">
              未找到匹配的族人
            </div>
          ) : (
            filteredMembers.map((person) => {
              const gen = getPersonGeneration(person.id, chartGraphIndex);
              return (
                <div
                  key={person.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--surface-hover)] transition-colors"
                >
                  <span className="truncate text-[13px] text-foreground flex-1 min-w-0">
                    {person.displayName}
                  </span>
                  <span className="text-[12px] text-muted-foreground tabular-nums shrink-0">
                    [{gen}世]
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onPickLineageMember({
                        chartId: activeChart.id,
                        chartName: activeChart.name,
                        person,
                        generation: gen,
                      })
                    }
                    className="yp-touch-target h-6 px-2 rounded text-[12px] font-medium text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                  >
                    <Plus size={11} />
                    <span>{actionLabel}</span>
                  </button>
                </div>
              );
            })
          )
        ) : (
          rootPersons.map((root) => (
            <MemberTreeRow
              key={root.id}
              person={root}
              depth={0}
              graphIndex={chartGraphIndex}
              personById={personById}
              expandedIds={expandedIds}
              onToggleExpand={toggleExpand}
              actionLabel={actionLabel}
              onPick={(person, generation) =>
                onPickLineageMember({
                  chartId: activeChart.id,
                  chartName: activeChart.name,
                  person,
                  generation,
                })
              }
            />
          ))
        )}
      </div>
    </div>
  );
};
