import React, { useMemo, useState } from 'react';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSwitchRow,
} from '@/components/ui/inspector-primitives';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { PersonDto } from '../../lineage/api';
import type { BookWidgetInstance } from '../types';

export interface BookCanvasDataWidgetFieldsProps {
  widget: BookWidgetInstance;
  canWrite: boolean;
  lineageTree: readonly TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  generationWords: readonly string[];
  onUpdate: (patch: Partial<BookWidgetInstance>) => void;
}

function flattenLineageCharts(
  nodes: readonly TreeItem[],
): Array<{ id: string; label: string }> {
  const result: Array<{ id: string; label: string }> = [];
  const walk = (list: readonly TreeItem[], depth: number) => {
    for (const item of list) {
      const name = item.data?.name?.trim() || String(item.id);
      result.push({
        id: String(item.id),
        label: depth > 0 ? `${'· '.repeat(depth)}${name}` : name,
      });
      if (item.children?.length) {
        walk(item.children, depth + 1);
      }
    }
  };
  walk(nodes, 0);
  return result;
}

/**
 * 动态数据绑定组件右侧检查器表单（ADR-0203）：
 * 支持 lineage_excerpt（世系切片卡）、person_roster（族人名录卡）、generation_poem（字辈派语卡）。
 */
export const BookCanvasDataWidgetFields: React.FC<
  BookCanvasDataWidgetFieldsProps
> = ({
  widget,
  canWrite,
  lineageTree,
  personsByChart,
  generationWords,
  onUpdate,
}) => {
  const [personSearch, setPersonSearch] = useState('');
  const chartOptions = useMemo(
    () => flattenLineageCharts(lineageTree),
    [lineageTree],
  );

  const candidatePersons = useMemo(() => {
    const chartId = widget.chartId?.trim();
    const base: PersonDto[] = chartId
      ? (personsByChart[chartId] ?? [])
      : Object.values(personsByChart).flat();
    const q = personSearch.trim().toLowerCase();
    if (!q) return base.slice(0, 40);
    return base
      .filter((p) => {
        if (p.displayName.toLowerCase().includes(q)) return true;
        if (p.generationWord?.toLowerCase().includes(q)) return true;
        return (p.names ?? []).some((n) =>
          n.value?.toLowerCase().includes(q),
        );
      })
      .slice(0, 40);
  }, [personSearch, personsByChart, widget.chartId]);

  if (widget.type === 'lineage_excerpt') {
    const selectedChartPersons = widget.chartId
      ? (personsByChart[widget.chartId] ?? [])
      : [];
    const filteredStartPersons = personSearch.trim()
      ? selectedChartPersons.filter((p) =>
          p.displayName
            .toLowerCase()
            .includes(personSearch.trim().toLowerCase()),
        )
      : selectedChartPersons;

    return (
      <InspectorSection title="世系数据源">
        <InspectorPropertyRow label="组件标题">
          <input
            type="text"
            disabled={!canWrite}
            value={widget.title ?? ''}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="支系源流切片"
            className={INSPECTOR_INPUT_CLASS}
          />
        </InspectorPropertyRow>

        <InspectorPropertyRow label="绑定支系">
          <select
            disabled={!canWrite}
            data-testid="canvas-widget-chart-select"
            value={widget.chartId ?? ''}
            onChange={(e) => {
              const nextChartId = e.target.value || undefined;
              const firstPerson = nextChartId
                ? personsByChart[nextChartId]?.[0]?.id
                : undefined;
              onUpdate({
                chartId: nextChartId,
                startMemberId: firstPerson,
              });
            }}
            className={INSPECTOR_INPUT_CLASS}
          >
            <option value="">请选择支系…</option>
            {chartOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </InspectorPropertyRow>

        {widget.chartId && (
          <>
            <InspectorPropertyRow label="搜索先祖">
              <input
                type="text"
                disabled={!canWrite}
                value={personSearch}
                onChange={(e) => setPersonSearch(e.target.value)}
                placeholder="输入姓名快速定位"
                className={INSPECTOR_INPUT_CLASS}
              />
            </InspectorPropertyRow>

            <InspectorPropertyRow label="起始先祖">
              <select
                disabled={!canWrite}
                data-testid="canvas-widget-start-member-select"
                value={widget.startMemberId ?? ''}
                onChange={(e) =>
                  onUpdate({ startMemberId: e.target.value || undefined })
                }
                className={INSPECTOR_INPUT_CLASS}
              >
                <option value="">默认首位先祖</option>
                {filteredStartPersons.slice(0, 80).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                    {p.generationWord ? `（${p.generationWord}）` : ''}
                  </option>
                ))}
              </select>
            </InspectorPropertyRow>
          </>
        )}

        <InspectorPropertyRow label="展示代数">
          <div className="grid grid-cols-3 gap-1">
            {[2, 3, 4].map((gen) => {
              const active = (widget.maxGenerations ?? 3) === gen;
              return (
                <button
                  key={gen}
                  type="button"
                  disabled={!canWrite}
                  onClick={() => onUpdate({ maxGenerations: gen })}
                  className={`yp-touch-target h-8 cursor-pointer rounded-md border text-[12px] font-medium transition-colors ${
                    active
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-foreground hover:bg-accent'
                  }`}
                >
                  {gen} 代
                </button>
              );
            })}
          </div>
        </InspectorPropertyRow>

        <InspectorSwitchRow
          label="显示生卒年份"
          checked={widget.showLifespan !== false}
          disabled={!canWrite}
          onCheckedChange={(checked) => onUpdate({ showLifespan: checked })}
        />

        <InspectorSwitchRow
          label="显示配偶信息"
          checked={widget.showSpouse !== false}
          disabled={!canWrite}
          onCheckedChange={(checked) => onUpdate({ showSpouse: checked })}
        />
      </InspectorSection>
    );
  }

  if (widget.type === 'person_roster') {
    const selectedIds = widget.personIds ?? [];
    const selectedSet = new Set(selectedIds);
    const togglePerson = (personId: string) => {
      const next = selectedSet.has(personId)
        ? selectedIds.filter((id) => id !== personId)
        : [...selectedIds, personId].slice(0, 24);
      onUpdate({ personIds: next });
    };

    return (
      <InspectorSection title="族人名录数据源">
        <InspectorPropertyRow label="组件标题">
          <input
            type="text"
            disabled={!canWrite}
            value={widget.title ?? ''}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="先贤人物志"
            className={INSPECTOR_INPUT_CLASS}
          />
        </InspectorPropertyRow>

        <InspectorPropertyRow label="限定支系">
          <select
            disabled={!canWrite}
            value={widget.chartId ?? ''}
            onChange={(e) =>
              onUpdate({
                chartId: e.target.value || undefined,
                personIds: [],
              })
            }
            className={INSPECTOR_INPUT_CLASS}
          >
            <option value="">全族所有支系</option>
            {chartOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </InspectorPropertyRow>

        <InspectorPropertyRow label="卡片列数">
          <div className="grid grid-cols-2 gap-1.5">
            {([2, 3] as const).map((cols) => {
              const active = (widget.columns ?? 2) === cols;
              return (
                <button
                  key={cols}
                  type="button"
                  disabled={!canWrite}
                  onClick={() => onUpdate({ columns: cols })}
                  className={`yp-touch-target h-8 cursor-pointer rounded-md border text-[12px] font-medium transition-colors ${
                    active
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-foreground hover:bg-accent'
                  }`}
                >
                  {cols} 列网格
                </button>
              );
            })}
          </div>
        </InspectorPropertyRow>

        <InspectorPropertyRow label="世代区间">
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="number"
              min={1}
              max={99}
              disabled={!canWrite || selectedIds.length > 0}
              value={widget.generationStart ?? ''}
              onChange={(e) =>
                onUpdate({
                  generationStart: e.target.value
                    ? Number(e.target.value)
                    : undefined,
                })
              }
              placeholder="起始世"
              className={INSPECTOR_INPUT_CLASS}
            />
            <input
              type="number"
              min={1}
              max={99}
              disabled={!canWrite || selectedIds.length > 0}
              value={widget.generationEnd ?? ''}
              onChange={(e) =>
                onUpdate({
                  generationEnd: e.target.value
                    ? Number(e.target.value)
                    : undefined,
                })
              }
              placeholder="结束世"
              className={INSPECTOR_INPUT_CLASS}
            />
          </div>
        </InspectorPropertyRow>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-muted-foreground">
              手动勾选族人（已选 {selectedIds.length} 人）
            </span>
            {canWrite && selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdate({ personIds: [] })}
                className="yp-touch-target cursor-pointer text-[12px] text-primary hover:underline"
              >
                清空勾选
              </button>
            )}
          </div>
          <input
            type="text"
            disabled={!canWrite}
            value={personSearch}
            onChange={(e) => setPersonSearch(e.target.value)}
            placeholder="搜索姓名或字辈勾选特定先贤…"
            className={INSPECTOR_INPUT_CLASS}
          />
          <div className="max-h-36 overflow-y-auto rounded-md border border-border bg-background p-1 space-y-0.5">
            {candidatePersons.length === 0 ? (
              <div className="px-2 py-2 text-[12px] text-muted-foreground">
                暂无可勾选族人
              </div>
            ) : (
              candidatePersons.map((p) => {
                const checked = selectedSet.has(p.id);
                return (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[12px] hover:bg-accent"
                  >
                    <input
                      type="checkbox"
                      disabled={!canWrite}
                      checked={checked}
                      onChange={() => togglePerson(p.id)}
                      className="h-3.5 w-3.5 rounded border-border accent-primary"
                    />
                    <span className="min-w-0 flex-1 truncate text-foreground">
                      {p.displayName}
                    </span>
                    {p.generationWord && (
                      <span className="shrink-0 text-[12px] text-muted-foreground">
                        {p.generationWord}字辈
                      </span>
                    )}
                  </label>
                );
              })
            )}
          </div>
        </div>

        <InspectorSwitchRow
          label="显示生卒年份"
          checked={widget.showLifespan !== false}
          disabled={!canWrite}
          onCheckedChange={(checked) => onUpdate({ showLifespan: checked })}
        />

        <InspectorSwitchRow
          label="显示配偶信息"
          checked={Boolean(widget.showSpouse)}
          disabled={!canWrite}
          onCheckedChange={(checked) => onUpdate({ showSpouse: checked })}
        />
      </InspectorSection>
    );
  }

  if (widget.type === 'generation_poem') {
    return (
      <InspectorSection title="字辈派语设置">
        <InspectorPropertyRow label="组件标题">
          <input
            type="text"
            disabled={!canWrite}
            value={widget.title ?? ''}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="家族字辈派语"
            className={INSPECTOR_INPUT_CLASS}
          />
        </InspectorPropertyRow>

        <InspectorPropertyRow label="排布样式">
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { value: 'grid', label: '格律方阵' },
                { value: 'plaque', label: '匾额横排' },
              ] as const
            ).map((opt) => {
              const active = (widget.variant ?? 'grid') === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!canWrite}
                  onClick={() => onUpdate({ variant: opt.value })}
                  className={`yp-touch-target h-8 cursor-pointer rounded-md border text-[12px] font-medium transition-colors ${
                    active
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-foreground hover:bg-accent'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </InspectorPropertyRow>

        {(widget.variant ?? 'grid') === 'grid' && (
          <InspectorPropertyRow label="每行字数">
            <div className="grid grid-cols-4 gap-1">
              {([4, 5, 7, 8] as const).map((n) => {
                const active = (widget.charsPerLine ?? 5) === n;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => onUpdate({ charsPerLine: n })}
                    className={`yp-touch-target h-8 cursor-pointer rounded-md border text-[12px] font-medium transition-colors ${
                      active
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-background text-foreground hover:bg-accent'
                    }`}
                  >
                    {n}字
                  </button>
                );
              })}
            </div>
          </InspectorPropertyRow>
        )}

        <div className="rounded-md border border-border/80 bg-[var(--surface-subtle)] p-2.5 text-[12px] text-muted-foreground">
          {generationWords.length > 0 ? (
            <>
              已自动同步家族字辈共{' '}
              <span className="font-semibold text-foreground">
                {generationWords.length}
              </span>{' '}
              世：{generationWords.slice(0, 12).join('')}
              {generationWords.length > 12 ? '…' : ''}
            </>
          ) : (
            '当前家族暂未维护字辈派语，请前往家族设置补充。'
          )}
        </div>
      </InspectorSection>
    );
  }

  return null;
};
