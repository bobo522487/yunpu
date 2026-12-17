import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { PersonDto } from '../../lineage/api';
import {
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import { getPersonGeneration } from '../../lineage/utils/personDisplay';

export interface LineageMemberPickResult {
  chartId: string;
  chartName: string;
  person: PersonDto;
  generation: number;
}

export interface LineageMemberPickerModalProps {
  open: boolean;
  title: string;
  projectId: string;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  initialChartId?: string;
  /** 仅允许在指定谱系图内选人（用于选择结束族人） */
  restrictChartId?: string;
  /** 排除的族人 ID（例如选结束族人时排除起始族人） */
  excludePersonId?: string;
  /** 当前已选中的族人 ID */
  selectedPersonId?: string;
  onClose: () => void;
  onPick: (result: LineageMemberPickResult) => void;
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

/**
 * 轻量族人选择弹窗：供谱系卡片直接更换起始族人或选择结束族人，点选即生效。
 */
export const LineageMemberPickerModal: React.FC<
  LineageMemberPickerModalProps
> = ({
  open,
  title,
  projectId,
  lineageTree,
  personsByChart,
  graphIndexByChart,
  initialChartId,
  restrictChartId,
  excludePersonId,
  selectedPersonId,
  onClose,
  onPick,
}) => {
  const allCharts = useMemo(() => collectCharts(lineageTree), [lineageTree]);
  const charts = useMemo(
    () =>
      restrictChartId
        ? allCharts.filter((c) => c.id === restrictChartId)
        : allCharts,
    [allCharts, restrictChartId],
  );

  const [selectedChartId, setSelectedChartId] = useState<string>('');
  const [keyword, setKeyword] = useState('');

  const handleClose = () => {
    setSelectedChartId('');
    setKeyword('');
    onClose();
  };

  const activeChartId =
    selectedChartId && charts.some((c) => c.id === selectedChartId)
      ? selectedChartId
      : initialChartId && charts.some((c) => c.id === initialChartId)
        ? initialChartId
        : (charts[0]?.id ?? restrictChartId ?? '');

  const activeChart =
    charts.find((c) => c.id === activeChartId) ??
    allCharts.find((c) => c.id === activeChartId) ??
    null;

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
    return [...base]
      .filter((p) => !excludePersonId || p.id !== excludePersonId)
      .sort((a, b) => {
        const genA = graphIndex ? getPersonGeneration(a.id, graphIndex) : 1;
        const genB = graphIndex ? getPersonGeneration(b.id, graphIndex) : 1;
        if (genA !== genB) return genA - genB;
        return a.displayName.localeCompare(b.displayName, 'zh-CN');
      });
  }, [rawPersons, graphIndex, excludePersonId]);

  const filteredPersons = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return selectablePersons;
    return selectablePersons.filter((p) =>
      (p.displayName || '').toLowerCase().includes(kw),
    );
  }, [selectablePersons, keyword]);

  return (
    <ModalShell
      open={open}
      onClose={handleClose}
      size="sm"
      zIndexClass="z-[95]"
      ariaLabel={title}
      className="max-h-[80vh]"
    >
      <ModalHeader title={title} onClose={handleClose} />

      <div className="p-4 space-y-3 flex-1 min-h-0 flex flex-col">
        {!restrictChartId && charts.length > 1 && (
          <FormSelect
            value={activeChartId}
            onValueChange={(nextId) => setSelectedChartId(nextId)}
            options={charts.map((c) => ({ value: c.id, label: c.name }))}
            aria-label="选择谱系图"
            className="h-8 text-[12px]"
          />
        )}

        <div className="relative">
          <Search
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          />
          <Input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索族人姓名…"
            aria-label="搜索族人姓名"
            className="h-8 pl-8 pr-7 text-[12px]"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              aria-label="清空搜索"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="flex-1 min-h-[220px] max-h-[340px] overflow-y-auto rounded-lg border border-border/80 bg-background divide-y divide-border/50">
          {filteredPersons.length === 0 ? (
            <div className="px-3 py-8 text-center text-[12px] text-muted-foreground">
              {selectablePersons.length === 0
                ? '当前谱系暂无可选族人'
                : '未找到匹配的族人'}
            </div>
          ) : (
            filteredPersons.map((person) => {
              const gen = graphIndex
                ? getPersonGeneration(person.id, graphIndex)
                : 1;
              const isSelected = person.id === selectedPersonId;
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => {
                    if (!activeChart) return;
                    onPick({
                      chartId: activeChart.id,
                      chartName: activeChart.name,
                      person,
                      generation: gen,
                    });
                    handleClose();
                  }}
                  className={`yp-touch-target w-full px-3 py-2 text-left text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-foreground hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <span className="truncate">
                    <span className="text-muted-foreground mr-1.5 tabular-nums">
                      [{gen}世]
                    </span>
                    {person.displayName || '未命名族人'}
                  </span>
                  {isSelected && <Check size={13} className="shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      </div>
    </ModalShell>
  );
};
