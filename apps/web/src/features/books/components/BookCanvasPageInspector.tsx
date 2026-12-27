import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorHeaderBar,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSwitchRow,
} from '@/components/ui/inspector-primitives';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { PersonDto } from '../../lineage/api';
import {
  BOOK_CANVAS_GRID_LAYOUT_OPTIONS,
  cloneBookWidgetInstance,
  getBookWidgetDefinition,
} from '../domain/bookWidgetRegistry';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import { BookCanvasDataWidgetFields } from './BookCanvasDataWidgetFields';
import type {
  BookCanvasGridLayout,
  BookWidgetInstance,
  BookWidgetTimelineItem,
  CatalogCanvasPageNode,
} from '../types';

export interface BookCanvasPageInspectorProps {
  node: CatalogCanvasPageNode;
  selectedWidgetId?: string | null;
  canWrite: boolean;
  onSelectWidget: (widgetId: string | null) => void;
  onUpdateNode: (
    updates: Partial<
      Pick<
        CatalogCanvasPageNode,
        'displayTitle' | 'inToc' | 'pageBreakBefore' | 'gridLayout' | 'widgets'
      >
    >,
  ) => void;
  lineageTree?: readonly TreeItem[];
  personsByChart?: Record<string, PersonDto[]>;
  generationWords?: readonly string[];
  onRequestAddWidget: () => void;
  onRemovePage: () => void;
}

const METRIC_OPTIONS: readonly {
  key: 'members' | 'generations' | 'charts' | 'articles';
  label: string;
}[] = [
  { key: 'members', label: '入谱族人' },
  { key: 'generations', label: '传承世代' },
  { key: 'charts', label: '收录支系' },
  { key: 'articles', label: '收录谱文' },
];

/**
 * 组件页（Canvas Page）右侧属性检查器（ADR-0202）：
 * - 页面态：标题、目录收录、约束式栅格模式（single / two_col / hero_two_col）与组件清单；
 * - 单组件聚焦态：面包屑返回页面态，按组件类型呈现专属数据与样式表单。
 */
export const BookCanvasPageInspector: React.FC<BookCanvasPageInspectorProps> = ({
  node,
  selectedWidgetId = null,
  canWrite,
  onSelectWidget,
  onUpdateNode,
  lineageTree = [],
  personsByChart = {},
  generationWords = [],
  onRequestAddWidget,
  onRemovePage,
}) => {
  const copiedWidget = useBookSidebarSlotStore((s) => s.copiedWidget);
  const setCopiedWidget = useBookSidebarSlotStore((s) => s.setCopiedWidget);
  const widgets = node.widgets ?? [];
  const activeWidget = selectedWidgetId
    ? widgets.find((w) => w.id === selectedWidgetId) ?? null
    : null;

  const updateWidget = (
    widgetId: string,
    patch: Partial<BookWidgetInstance>,
  ) => {
    onUpdateNode({
      widgets: widgets.map((w) => (w.id === widgetId ? { ...w, ...patch } : w)),
    });
  };

  const moveWidget = (widgetId: string, dir: -1 | 1) => {
    const idx = widgets.findIndex((w) => w.id === widgetId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= widgets.length) return;
    const next = [...widgets];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved!);
    onUpdateNode({ widgets: next });
  };

  const removeWidget = (widgetId: string) => {
    onUpdateNode({ widgets: widgets.filter((w) => w.id !== widgetId) });
    if (selectedWidgetId === widgetId) {
      onSelectWidget(null);
    }
  };

  if (activeWidget) {
    const def = getBookWidgetDefinition(activeWidget.type);
    const idx = widgets.findIndex((w) => w.id === activeWidget.id);
    const isTwoCol =
      node.gridLayout === 'two_col' || node.gridLayout === 'hero_two_col';

    return (
      <div
        data-testid="book-canvas-widget-inspector"
        className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background border-l border-[#E7E7E9] dark:border-border"
      >
        <InspectorHeaderBar
          testId="book-canvas-widget-inspector-header"
          section={node.displayTitle}
          title={def.label}
          backLabel={node.displayTitle}
          onBack={() => onSelectWidget(null)}
        />

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 space-y-5">
          {/* 内容配置 */}
          <InspectorSection title="组件内容">
            {(activeWidget.type === 'heading_plaque' ||
              activeWidget.type === 'rich_text' ||
              activeWidget.type === 'family_stats' ||
              activeWidget.type === 'timeline' ||
              activeWidget.type === 'qr_card') && (
              <InspectorPropertyRow label="标题">
                <input
                  type="text"
                  disabled={!canWrite}
                  value={activeWidget.title ?? ''}
                  onChange={(e) =>
                    updateWidget(activeWidget.id, { title: e.target.value })
                  }
                  className={INSPECTOR_INPUT_CLASS}
                />
              </InspectorPropertyRow>
            )}

            {activeWidget.type === 'heading_plaque' && (
              <>
                <InspectorPropertyRow label="副标题">
                  <input
                    type="text"
                    disabled={!canWrite}
                    value={activeWidget.subtitle ?? ''}
                    onChange={(e) =>
                      updateWidget(activeWidget.id, { subtitle: e.target.value })
                    }
                    className={INSPECTOR_INPUT_CLASS}
                  />
                </InspectorPropertyRow>
                <InspectorPropertyRow label="装饰样式">
                  <select
                    disabled={!canWrite}
                    value={activeWidget.variant ?? 'ornament'}
                    onChange={(e) =>
                      updateWidget(activeWidget.id, { variant: e.target.value })
                    }
                    className={INSPECTOR_INPUT_CLASS}
                  >
                    <option value="ornament">古籍装饰线</option>
                    <option value="plain">素雅无装饰</option>
                  </select>
                </InspectorPropertyRow>
              </>
            )}

            {activeWidget.type === 'rich_text' && (
              <>
                <InspectorPropertyRow label="正文内容">
                  <textarea
                    rows={4}
                    disabled={!canWrite}
                    value={activeWidget.body ?? ''}
                    onChange={(e) =>
                      updateWidget(activeWidget.id, { body: e.target.value })
                    }
                    className={`${INSPECTOR_INPUT_CLASS} h-auto py-1.5`}
                  />
                </InspectorPropertyRow>
                <InspectorPropertyRow label="卡片风格">
                  <select
                    disabled={!canWrite}
                    value={activeWidget.variant ?? 'quote'}
                    onChange={(e) =>
                      updateWidget(activeWidget.id, { variant: e.target.value })
                    }
                    className={INSPECTOR_INPUT_CLASS}
                  >
                    <option value="quote">题词引文框</option>
                    <option value="plain">素白边框</option>
                  </select>
                </InspectorPropertyRow>
              </>
            )}

            {activeWidget.type === 'family_stats' && (
              <div className="space-y-1.5">
                <div className="text-[12px] text-muted-foreground">展示指标</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {METRIC_OPTIONS.map((opt) => {
                    const current = activeWidget.metrics ?? [
                      'members',
                      'generations',
                      'charts',
                      'articles',
                    ];
                    const checked = current.includes(opt.key);
                    return (
                      <label
                        key={opt.key}
                        className="flex items-center gap-1.5 rounded border border-border/80 px-2 py-1.5 text-[12px] text-foreground cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          disabled={!canWrite}
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...current, opt.key]
                              : current.filter((k) => k !== opt.key);
                            if (next.length > 0) {
                              updateWidget(activeWidget.id, { metrics: next });
                            }
                          }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {activeWidget.type === 'timeline' && (
              <div className="space-y-2">
                {(activeWidget.items ?? []).map((item, itemIdx) => {
                  const updateItem = (patch: Partial<BookWidgetTimelineItem>) => {
                    const nextItems = (activeWidget.items ?? []).map((it) =>
                      it.id === item.id ? { ...it, ...patch } : it,
                    );
                    updateWidget(activeWidget.id, { items: nextItems });
                  };
                  return (
                    <div
                      key={item.id}
                      className="space-y-1.5 rounded-md border border-border/80 bg-[var(--surface-subtle)] p-2"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={item.year}
                          placeholder="年代"
                          onChange={(e) => updateItem({ year: e.target.value })}
                          className="h-7 w-24 rounded border border-input bg-background px-2 text-[12px]"
                        />
                        <input
                          type="text"
                          disabled={!canWrite}
                          value={item.title}
                          placeholder="事件标题"
                          onChange={(e) => updateItem({ title: e.target.value })}
                          className="h-7 flex-1 rounded border border-input bg-background px-2 text-[12px]"
                        />
                        {canWrite && (
                          <button
                            type="button"
                            aria-label={`删除条目 ${itemIdx + 1}`}
                            onClick={() =>
                              updateWidget(activeWidget.id, {
                                items: (activeWidget.items ?? []).filter(
                                  (it) => it.id !== item.id,
                                ),
                              })
                            }
                            className="yp-touch-target inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        disabled={!canWrite}
                        value={item.description ?? ''}
                        placeholder="简述（可选）"
                        onChange={(e) =>
                          updateItem({ description: e.target.value })
                        }
                        className="h-7 w-full rounded border border-input bg-background px-2 text-[12px]"
                      />
                    </div>
                  );
                })}
                {canWrite && (
                  <button
                    type="button"
                    onClick={() =>
                      updateWidget(activeWidget.id, {
                        items: [
                          ...(activeWidget.items ?? []),
                          {
                            id: `tl_${Date.now().toString(36)}`,
                            year: '2026 年',
                            title: '新增大事记',
                            description: '',
                          },
                        ],
                      })
                    }
                    className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed border-border text-[12px] font-medium text-muted-foreground hover:border-primary/50 hover:text-primary"
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>新增大事记条目</span>
                  </button>
                )}
              </div>
            )}

            {activeWidget.type === 'qr_card' && (
              <InspectorPropertyRow label="引导文案">
                <input
                  type="text"
                  disabled={!canWrite}
                  value={activeWidget.caption ?? ''}
                  onChange={(e) =>
                    updateWidget(activeWidget.id, { caption: e.target.value })
                  }
                  className={INSPECTOR_INPUT_CLASS}
                />
              </InspectorPropertyRow>
            )}

            {activeWidget.type === 'seal_divider' && (
              <>
                <InspectorPropertyRow label="样式">
                  <select
                    disabled={!canWrite}
                    value={activeWidget.variant ?? 'seal'}
                    onChange={(e) =>
                      updateWidget(activeWidget.id, { variant: e.target.value })
                    }
                    className={INSPECTOR_INPUT_CLASS}
                  >
                    <option value="seal">朱文方印</option>
                    <option value="line">古籍分割线</option>
                  </select>
                </InspectorPropertyRow>
                {(activeWidget.variant ?? 'seal') === 'seal' && (
                  <InspectorPropertyRow label="印文（4字内）">
                    <input
                      type="text"
                      maxLength={4}
                      disabled={!canWrite}
                      value={activeWidget.sealText ?? ''}
                      onChange={(e) =>
                        updateWidget(activeWidget.id, {
                          sealText: e.target.value,
                        })
                      }
                      className={INSPECTOR_INPUT_CLASS}
                    />
                  </InspectorPropertyRow>
                )}
              </>
            )}
          </InspectorSection>

          {/* 排布与显隐 */}
          {(activeWidget.type === 'lineage_excerpt' ||
            activeWidget.type === 'person_roster' ||
            activeWidget.type === 'generation_poem') && (
            <BookCanvasDataWidgetFields
              widget={activeWidget}
              canWrite={canWrite}
              lineageTree={lineageTree}
              personsByChart={personsByChart}
              generationWords={generationWords}
              onUpdate={(patch) => updateWidget(activeWidget.id, patch)}
            />
          )}

          <InspectorSection title="排布与显示">
            {(activeWidget.type === 'heading_plaque' ||
              activeWidget.type === 'rich_text' ||
              activeWidget.type === 'seal_divider') && (
              <InspectorPropertyRow label="对齐方式">
                <select
                  disabled={!canWrite}
                  value={activeWidget.align ?? 'center'}
                  onChange={(e) =>
                    updateWidget(activeWidget.id, {
                      align: e.target.value as 'left' | 'center' | 'right',
                    })
                  }
                  className={INSPECTOR_INPUT_CLASS}
                >
                  <option value="left">左对齐</option>
                  <option value="center">居中</option>
                  <option value="right">右对齐</option>
                </select>
              </InspectorPropertyRow>
            )}

            {isTwoCol && (
              <InspectorPropertyRow label="栅格跨度">
                <select
                  disabled={!canWrite}
                  value={String(activeWidget.span ?? 1)}
                  onChange={(e) =>
                    updateWidget(activeWidget.id, {
                      span: e.target.value === '2' ? 2 : 1,
                    })
                  }
                  className={INSPECTOR_INPUT_CLASS}
                >
                  <option value="1">单列（半宽）</option>
                  <option value="2">通栏（全宽）</option>
                </select>
              </InspectorPropertyRow>
            )}

            <InspectorSwitchRow
              label="在书页中显示"
              checked={!activeWidget.hidden}
              disabled={!canWrite}
              onCheckedChange={(checked) =>
                updateWidget(activeWidget.id, { hidden: !checked })
              }
            />

            {canWrite && (
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={idx <= 0}
                  onClick={() => moveWidget(activeWidget.id, -1)}
                  className="yp-touch-target inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-border text-[12px] text-foreground hover:bg-accent disabled:opacity-35"
                >
                  <ArrowUp size={13} aria-hidden="true" />
                  <span>上移</span>
                </button>
                <button
                  type="button"
                  disabled={idx < 0 || idx >= widgets.length - 1}
                  onClick={() => moveWidget(activeWidget.id, 1)}
                  className="yp-touch-target inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-border text-[12px] text-foreground hover:bg-accent disabled:opacity-35"
                >
                  <ArrowDown size={13} aria-hidden="true" />
                  <span>下移</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCopiedWidget(activeWidget)}
                  title="复制组件以便跨页粘贴"
                  className="yp-touch-target inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-md border border-border px-2 text-[12px] text-foreground hover:bg-accent"
                >
                  <Copy size={13} aria-hidden="true" />
                  <span>复制</span>
                </button>
                <button
                  type="button"
                  onClick={() => removeWidget(activeWidget.id)}
                  className="yp-touch-target inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-md border border-destructive/30 px-2.5 text-[12px] text-destructive hover:bg-destructive/10"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>删除</span>
                </button>
              </div>
            )}
          </InspectorSection>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="book-canvas-page-inspector"
      className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background border-l border-[#E7E7E9] dark:border-border"
    >
      <InspectorHeaderBar
        testId="book-canvas-page-inspector-header"
        section="组件页"
        title={node.displayTitle}
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 space-y-5">
        <InspectorSection title="页面属性">
          <InspectorPropertyRow label="页面标题">
            <input
              type="text"
              disabled={!canWrite}
              value={node.displayTitle}
              onChange={(e) => onUpdateNode({ displayTitle: e.target.value })}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>

          <InspectorPropertyRow label="栅格布局">
            <select
              disabled={!canWrite}
              value={node.gridLayout ?? 'single'}
              onChange={(e) =>
                onUpdateNode({
                  gridLayout: e.target.value as BookCanvasGridLayout,
                })
              }
              className={INSPECTOR_INPUT_CLASS}
            >
              {BOOK_CANVAS_GRID_LAYOUT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </InspectorPropertyRow>

          <InspectorSwitchRow
            label="收录到总目录"
            checked={node.inToc !== false}
            disabled={!canWrite}
            onCheckedChange={(checked) => onUpdateNode({ inToc: checked })}
          />
        </InspectorSection>

        <InspectorSection title={`页面组件（${widgets.length}）`}>
          <div className="space-y-1.5">
            {widgets.map((widget) => {
              const def = getBookWidgetDefinition(widget.type);
              return (
                <div
                  key={widget.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/80 bg-[var(--surface-subtle)] px-2.5 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => onSelectWidget(widget.id)}
                    className="yp-touch-target min-w-0 flex-1 cursor-pointer truncate text-left text-[12px] font-medium text-foreground hover:text-primary"
                  >
                    {widget.title || def.label}
                  </button>
                  {canWrite && (
                    <button
                      type="button"
                      aria-label={widget.hidden ? '显示组件' : '隐藏组件'}
                      onClick={() =>
                        updateWidget(widget.id, { hidden: !widget.hidden })
                      }
                      className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      {widget.hidden ? (
                        <EyeOff size={12} aria-hidden="true" />
                      ) : (
                        <Eye size={12} aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}

            {canWrite && (
              <button
                type="button"
                data-testid="canvas-inspector-add-widget-btn"
                onClick={onRequestAddWidget}
                className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-primary/40 bg-primary/5 text-[12px] font-medium text-primary transition-[background-color] duration-150 hover:bg-primary/10"
              >
                <Plus size={13} aria-hidden="true" />
                <span>添加组件</span>
              </button>
            )}
            {canWrite && copiedWidget && (
              <button
                type="button"
                data-testid="canvas-inspector-paste-widget-btn"
                onClick={() => {
                  const cloned = cloneBookWidgetInstance(copiedWidget);
                  onUpdateNode({ widgets: [...widgets, cloned] });
                  onSelectWidget(cloned.id);
                }}
                className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-background text-[12px] font-medium text-foreground transition-[background-color] duration-150 hover:bg-accent"
              >
                <ClipboardPaste size={13} aria-hidden="true" />
                <span>
                  粘贴「{copiedWidget.title || getBookWidgetDefinition(copiedWidget.type).label}」
                </span>
              </button>
            )}
          </div>
        </InspectorSection>

        {canWrite && (
          <InspectorSection title="页面操作">
            <button
              type="button"
              onClick={onRemovePage}
              className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-destructive/30 text-[12px] font-medium text-destructive hover:bg-destructive/10"
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>删除此组件页</span>
            </button>
          </InspectorSection>
        )}
      </div>
    </div>
  );
};
