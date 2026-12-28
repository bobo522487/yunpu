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
  InspectorHeaderBar,
  InspectorSection,
  InspectorSwitchRow,
} from '@/components/ui/inspector-primitives';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { PersonDto } from '../../lineage/api';
import {
  cloneBookWidgetInstance,
  getBookWidgetDefinition,
  isLegacyBookWidgetType,
} from '../domain/bookWidgetRegistry';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type {
  BookWidgetInstance,
  CatalogCanvasPageNode,
} from '../types';
import {
  ComponentAppearanceSection,
  ComponentBoxGeometrySection,
  ComponentImageFieldsSection,
  ComponentTextStyleSection,
  InspectorMultilineTextDrillRow,
} from './BookComponentCommonPropertySections';
import {
  BookPageCommonPropertySections,
  CANVAS_PAGE_PRESET_OPTIONS,
} from './BookPageCommonPropertySections';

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
        | 'displayTitle'
        | 'inToc'
        | 'pageBreakBefore'
        | 'gridLayout'
        | 'preset'
        | 'direction'
        | 'backgroundColor'
        | 'backgroundImage'
        | 'widgets'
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
 * 组件页（Canvas Page）右侧属性检查器（ADR-0202 / ADR-0207 / ADR-0208）：
 * - 页面态：统一三段单行页面属性（页面[预设/标题] · 布局[排向] · 样式[背景颜色/背景图片]）+ 组件清单；
 * - 单组件聚焦态：严格单行位置/尺寸/样式通用区 + 基础文本/图片个性化区；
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

    const categoryHint = isLegacy
      ? '历史组件'
      : isImageWidget
        ? '基础组件 · 图片'
        : '基础组件 · 文本';

    return (
      <div
        data-testid="book-canvas-widget-inspector"
        className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background"
      >
        <InspectorHeaderBar
          testId="book-canvas-widget-inspector-header"
          section={`${node.displayTitle} · ${categoryHint}`}
          title={def.label}
          backLabel={node.displayTitle}
          onBack={() => onSelectWidget(null)}
        />

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 flex flex-col gap-5">
          {isLegacy ? (
            <div className="rounded-[8px] border border-[#E7E7E9] dark:border-border bg-[#FAFAFB] dark:bg-muted/30 p-3 text-[12px] leading-relaxed text-[#6A7184] dark:text-muted-foreground">
              该组件为旧版历史组件，仅保留只读兼容渲染，不再支持新增或参数编辑。如需调整可先隐藏或删除后使用「基础组件（文本 / 图片）」替代。
            </div>
          ) : (
            <>
              {/* 通用属性：位置（起点 X / 起点 Y）与尺寸（宽度 / 高度） */}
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

              {/* 文本组件个性化：文本内容（单行下钻）+ 文本样式 */}
              {isTextWidget && (
                <>
                  <InspectorSection title="文本内容">
                    <InspectorMultilineTextDrillRow
                      drillId={`canvas-widget-text-${activeWidget.id}`}
                      rowLabel="内容"
                      title="文本内容"
                      testId="canvas-widget-text-body-input"
                      value={activeWidget.body ?? ''}
                      placeholder="请输入文本内容"
                      disabled={!canWrite}
                      onChange={(next) =>
                        updateWidget(activeWidget.id, { body: next })
                      }
                    />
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
          <InspectorSection title="操作">
            {isLegacy && (
              <InspectorSwitchRow
                label="隐藏"
                checked={Boolean(activeWidget.hidden)}
                disabled={!canWrite}
                onCheckedChange={(hidden) =>
                  updateWidget(activeWidget.id, { hidden })
                }
              />
            )}

            {canWrite && (
              <div className="flex items-center gap-1.5">
                {!isLegacy && (
                  <>
                    <button
                      type="button"
                      disabled={idx <= 0}
                      onClick={() => moveWidget(activeWidget.id, -1)}
                      className="yp-touch-target inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-[#E7E7E9] dark:border-border text-[12px] text-[#374151] dark:text-foreground transition-colors hover:bg-[#F5F6F8] dark:hover:bg-accent disabled:opacity-35"
                    >
                      <ArrowUp size={13} aria-hidden="true" />
                      <span>上移</span>
                    </button>
                    <button
                      type="button"
                      disabled={idx < 0 || idx >= widgets.length - 1}
                      onClick={() => moveWidget(activeWidget.id, 1)}
                      className="yp-touch-target inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-[#E7E7E9] dark:border-border text-[12px] text-[#374151] dark:text-foreground transition-colors hover:bg-[#F5F6F8] dark:hover:bg-accent disabled:opacity-35"
                    >
                      <ArrowDown size={13} aria-hidden="true" />
                      <span>下移</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCopiedWidget(activeWidget)}
                      title="复制组件以便跨页粘贴"
                      className="yp-touch-target inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-[#E7E7E9] dark:border-border px-2.5 text-[12px] text-[#374151] dark:text-foreground transition-colors hover:bg-[#F5F6F8] dark:hover:bg-accent"
                    >
                      <Copy size={13} aria-hidden="true" />
                      <span>复制</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => removeWidget(activeWidget.id)}
                  className={`yp-touch-target inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-destructive/30 px-2.5 text-[12px] text-destructive transition-colors hover:bg-destructive/10 ${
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
      className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background"
    >
      <InspectorHeaderBar
        testId="book-canvas-page-inspector-header"
        section="组件页"
        title={node.displayTitle}
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 flex flex-col gap-5">
        <BookPageCommonPropertySections
          pageId={`canvas-${node.id}`}
          projectId={projectId}
          disabled={!canWrite}
          presetOptions={CANVAS_PAGE_PRESET_OPTIONS}
          presetValue={node.preset ?? 'blank'}
          onChangePreset={(preset) => onUpdateNode({ preset })}
          titleValue={node.displayTitle}
          onChangeTitle={(displayTitle) => onUpdateNode({ displayTitle })}
          extraPageRows={
            <InspectorSwitchRow
              label="收录目录"
              checked={node.inToc !== false}
              disabled={!canWrite}
              onCheckedChange={(checked) => onUpdateNode({ inToc: checked })}
            />
          }
          directionValue={node.direction ?? 'horizontal'}
          onChangeDirection={(direction) => onUpdateNode({ direction })}
          backgroundColor={node.backgroundColor}
          onChangeBackgroundColor={(backgroundColor) =>
            onUpdateNode({ backgroundColor })
          }
          backgroundImage={node.backgroundImage}
          onChangeBackgroundImage={(backgroundImage) =>
            onUpdateNode({ backgroundImage })
          }
        />

        <InspectorSection title={`页面组件（${widgets.length}）`}>
          <div className="flex flex-col gap-1.5">
            {widgets.map((widget) => {
              const def = getBookWidgetDefinition(widget.type);
              const previewLabel =
                widget.type === 'text'
                  ? (widget.body?.trim().slice(0, 14) || def.label)
                  : widget.title || def.label;
              return (
                <div
                  key={widget.id}
                  className={`flex h-8 items-center justify-between gap-2 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 ${
                    widget.hidden ? 'opacity-55' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectWidget(widget.id)}
                    className="yp-touch-target min-w-0 flex-1 cursor-pointer truncate text-left text-[13px] font-medium text-[#1F293A] dark:text-foreground hover:text-primary"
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
                      className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#6A7184] hover:bg-[#F5F6F8] hover:text-[#1F293A] dark:hover:bg-accent"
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
                className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-primary/40 bg-primary/5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/10"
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
                className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[12px] font-medium text-[#1F293A] dark:text-foreground transition-colors hover:bg-[#F5F6F8] dark:hover:bg-accent"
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
              className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-destructive/30 text-[12px] font-medium text-destructive transition-colors hover:bg-destructive/10"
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
