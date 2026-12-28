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
  isLegacyBookWidgetType,
} from '../domain/bookWidgetRegistry';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type {
  BookCanvasGridLayout,
  BookWidgetInstance,
  CatalogCanvasPageNode,
} from '../types';
import {
  ComponentAppearanceSection,
  ComponentBoxGeometrySection,
  ComponentImageFieldsSection,
  ComponentTextStyleSection,
} from './BookComponentCommonPropertySections';

export interface BookCanvasPageInspectorProps {
  projectId?: string;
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

/**
 * 组件页（Canvas Page）右侧属性检查器（ADR-0202 / ADR-0207）：
 * - 页面态：标题、栅格布局、目录收录与基础组件清单；
 * - 单组件聚焦态：统一复用位置/尺寸/样式通用区 + 基础文本/图片个性化区；
 * - 历史存量旧微件：只读容错提示 + 隐藏/删除操作。
 */
export const BookCanvasPageInspector: React.FC<BookCanvasPageInspectorProps> = ({
  projectId,
  node,
  selectedWidgetId = null,
  canWrite,
  onSelectWidget,
  onUpdateNode,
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
    const isLegacy = isLegacyBookWidgetType(activeWidget.type);
    const isTextWidget =
      activeWidget.type === 'text' || activeWidget.type === 'rich_text';
    const isImageWidget = activeWidget.type === 'image';
    const isTwoCol =
      node.gridLayout === 'two_col' || node.gridLayout === 'hero_two_col';

    const categoryHint = isLegacy
      ? '历史组件'
      : isImageWidget
        ? '基础组件 · 图片'
        : '基础组件 · 文本';

    return (
      <div
        data-testid="book-canvas-widget-inspector"
        className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background border-l border-[#E7E7E9] dark:border-border"
      >
        <InspectorHeaderBar
          testId="book-canvas-widget-inspector-header"
          section={`${node.displayTitle} · ${categoryHint}`}
          title={def.label}
          backLabel={node.displayTitle}
          onBack={() => onSelectWidget(null)}
        />

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 space-y-5">
          {isLegacy ? (
            <div className="rounded-md border border-border/80 bg-[var(--surface-subtle)] p-3 text-[12px] leading-relaxed text-muted-foreground">
              该组件为旧版历史组件，仅保留只读兼容渲染，不再支持新增或参数编辑。如需调整可先隐藏或删除后使用「基础组件（文本 / 图片）」替代。
            </div>
          ) : (
            <>
              {/* 通用属性：位置（X/Y）与尺寸（宽/高） */}
              <ComponentBoxGeometrySection
                values={{
                  x: activeWidget.x,
                  y: activeWidget.y,
                  width: activeWidget.width,
                  height: activeWidget.height,
                }}
                disabled={!canWrite}
                onChange={(patch) => updateWidget(activeWidget.id, patch)}
              />

              {/* 通用属性：样式（隐藏、背景颜色、背景图片） */}
              <ComponentAppearanceSection
                projectId={projectId}
                values={{
                  hidden: Boolean(activeWidget.hidden),
                  backgroundColor: activeWidget.backgroundColor,
                  backgroundImage: activeWidget.backgroundImage,
                }}
                disabled={!canWrite}
                onToggleHidden={(hidden) =>
                  updateWidget(activeWidget.id, { hidden })
                }
                onChangeAppearance={(patch) =>
                  updateWidget(activeWidget.id, patch)
                }
              />

              {/* 文本组件个性化：文本内容 + 文本样式 */}
              {isTextWidget && (
                <>
                  <InspectorSection title="文本内容">
                    <InspectorPropertyRow label="内容">
                      <textarea
                        rows={4}
                        data-testid="canvas-widget-text-body-input"
                        disabled={!canWrite}
                        value={activeWidget.body ?? ''}
                        placeholder="请输入文本内容"
                        onChange={(e) =>
                          updateWidget(activeWidget.id, {
                            body: e.target.value,
                          })
                        }
                        className={`${INSPECTOR_INPUT_CLASS} h-auto py-1.5`}
                      />
                    </InspectorPropertyRow>
                  </InspectorSection>

                  <ComponentTextStyleSection
                    labelPrefix="文本"
                    values={{
                      color: activeWidget.color,
                      fontFamily: activeWidget.fontFamily ?? 'song',
                      fontSize: activeWidget.fontSize ?? 16,
                      textAlign:
                        activeWidget.textAlign ?? activeWidget.align ?? 'left',
                      fontWeight: activeWidget.fontWeight ?? 'normal',
                      fontStyle: activeWidget.fontStyle ?? 'normal',
                      letterSpacing: activeWidget.letterSpacing ?? 0,
                    }}
                    disabled={!canWrite}
                    onChange={(patch) =>
                      updateWidget(activeWidget.id, {
                        ...patch,
                        ...(patch.textAlign ? { align: patch.textAlign } : {}),
                      })
                    }
                  />
                </>
              )}

              {/* 图片组件个性化：图片来源 + 填充方式 */}
              {isImageWidget && (
                <ComponentImageFieldsSection
                  projectId={projectId}
                  imageUrl={activeWidget.imageUrl}
                  imageFit={activeWidget.imageFit ?? 'cover'}
                  disabled={!canWrite}
                  onChange={(patch) => updateWidget(activeWidget.id, patch)}
                />
              )}
            </>
          )}

          {/* 层级顺序与快捷操作 */}
          <InspectorSection title="排布与操作">
            {isLegacy && (
              <InspectorSwitchRow
                label="隐藏组件"
                checked={Boolean(activeWidget.hidden)}
                disabled={!canWrite}
                onCheckedChange={(hidden) =>
                  updateWidget(activeWidget.id, { hidden })
                }
              />
            )}

            {!isLegacy && isTwoCol && (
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

            {canWrite && (
              <div className="flex items-center gap-1.5 pt-1">
                {!isLegacy && (
                  <>
                    <button
                      type="button"
                      disabled={idx <= 0}
                      onClick={() => moveWidget(activeWidget.id, -1)}
                      className="yp-touch-target inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-border text-[12px] text-foreground transition-[background-color] duration-150 hover:bg-accent disabled:opacity-35"
                    >
                      <ArrowUp size={13} aria-hidden="true" />
                      <span>上移</span>
                    </button>
                    <button
                      type="button"
                      disabled={idx < 0 || idx >= widgets.length - 1}
                      onClick={() => moveWidget(activeWidget.id, 1)}
                      className="yp-touch-target inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-border text-[12px] text-foreground transition-[background-color] duration-150 hover:bg-accent disabled:opacity-35"
                    >
                      <ArrowDown size={13} aria-hidden="true" />
                      <span>下移</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCopiedWidget(activeWidget)}
                      title="复制组件以便跨页粘贴"
                      className="yp-touch-target inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-md border border-border px-2 text-[12px] text-foreground transition-[background-color] duration-150 hover:bg-accent"
                    >
                      <Copy size={13} aria-hidden="true" />
                      <span>复制</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => removeWidget(activeWidget.id)}
                  className={`yp-touch-target inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-md border border-destructive/30 px-2.5 text-[12px] text-destructive transition-[background-color] duration-150 hover:bg-destructive/10 ${
                    isLegacy ? 'w-full' : ''
                  }`}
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
              const previewLabel =
                widget.type === 'text'
                  ? (widget.body?.trim().slice(0, 14) || def.label)
                  : widget.title || def.label;
              return (
                <div
                  key={widget.id}
                  className={`flex items-center justify-between gap-2 rounded-md border border-border/80 bg-[var(--surface-subtle)] px-2.5 py-1.5 ${
                    widget.hidden ? 'opacity-55' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectWidget(widget.id)}
                    className="yp-touch-target min-w-0 flex-1 cursor-pointer truncate text-left text-[12px] font-medium text-foreground hover:text-primary"
                  >
                    {previewLabel}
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
                <span>添加基础组件</span>
              </button>
            )}
            {canWrite && copiedWidget && !isLegacyBookWidgetType(copiedWidget.type) && (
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
              className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-destructive/30 text-[12px] font-medium text-destructive transition-[background-color] duration-150 hover:bg-destructive/10"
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
