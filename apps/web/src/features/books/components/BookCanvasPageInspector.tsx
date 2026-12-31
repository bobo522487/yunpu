import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Plus,
  RotateCcw,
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
import { useBookEditSession } from '../context/BookEditSessionContext';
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
 * 组件页（Canvas Page）右侧属性检查器（ADR-0202 / ADR-0207 / ADR-0208 / ADR-0211）：
 * - 页面态：极简双段页面属性（预设缩略图网格 + Figma 背景胶囊）+ 页面操作；
 * - 单组件聚焦态：Figma 紧凑 2 列几何网格（X/Y · W/H · 横排/竖排）+ 图层 + 文本/图片个性化 + 填充；
 * - 历史存量旧微件：只读容错提示 + 隐藏/删除操作。
 */
export interface BookStandardWidgetInspectorProps {
  projectId?: string;
  widgets: readonly BookWidgetInstance[];
  activeWidget: BookWidgetInstance;
  canWrite: boolean;
  onUpdateWidgets: (nextWidgets: BookWidgetInstance[]) => void;
  onClearSelection: () => void;
}

/** 独立可复用的标准组件（文本 / 图片）右侧属性检查器，供自由组件页与装帧页共用。 */
export const BookStandardWidgetInspector: React.FC<BookStandardWidgetInspectorProps> = ({
  projectId,
  widgets,
  activeWidget,
  canWrite,
  onUpdateWidgets,
  onClearSelection,
}) => {
  const editSession = useBookEditSession();
  const setCopiedWidget = editSession?.setCopiedWidget;

  const updateWidget = (
    widgetId: string,
    patch: Partial<BookWidgetInstance>,
  ) => {
    onUpdateWidgets(
      widgets.map((w) => (w.id === widgetId ? { ...w, ...patch } : w)),
    );
  };

  const moveWidget = (widgetId: string, dir: -1 | 1) => {
    const idx = widgets.findIndex((w) => w.id === widgetId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= widgets.length) return;
    const next = [...widgets];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved!);
    onUpdateWidgets(next);
  };

  const removeWidget = (widgetId: string) => {
    onUpdateWidgets(widgets.filter((w) => w.id !== widgetId));
    onClearSelection();
  };

  const def = getBookWidgetDefinition(activeWidget.type);
  const idx = widgets.findIndex((w) => w.id === activeWidget.id);
  const isLegacy = isLegacyBookWidgetType(activeWidget.type);
  const isTextWidget =
    activeWidget.type === 'text' || activeWidget.type === 'rich_text';
  const isImageWidget = activeWidget.type === 'image';
  const widgetTitle = activeWidget.title?.trim() || def.label;
  const defaultWidget = def.createDefault(activeWidget.id);
  const hasStyleOverride =
    !isLegacy &&
    (activeWidget.fontFamily !== defaultWidget.fontFamily ||
      activeWidget.fontSize !== defaultWidget.fontSize ||
      activeWidget.color !== defaultWidget.color ||
      (activeWidget.textAlign ?? activeWidget.align) !==
        (defaultWidget.textAlign ?? defaultWidget.align) ||
      activeWidget.fontWeight !== defaultWidget.fontWeight ||
      activeWidget.fontStyle !== defaultWidget.fontStyle ||
      (activeWidget.letterSpacing ?? 0) !== (defaultWidget.letterSpacing ?? 0) ||
      activeWidget.opacity !== defaultWidget.opacity ||
      activeWidget.backgroundColor !== defaultWidget.backgroundColor ||
      activeWidget.backgroundImage !== defaultWidget.backgroundImage ||
      activeWidget.writingMode !== defaultWidget.writingMode);

  const handleResetStyle = () => {
    updateWidget(activeWidget.id, {
      fontFamily: defaultWidget.fontFamily,
      fontSize: defaultWidget.fontSize,
      color: undefined,
      textAlign: defaultWidget.textAlign,
      align: defaultWidget.textAlign,
      fontWeight: defaultWidget.fontWeight,
      fontStyle: defaultWidget.fontStyle,
      letterSpacing: defaultWidget.letterSpacing ?? 0,
      opacity: undefined,
      backgroundColor: undefined,
      backgroundImage: undefined,
      writingMode: undefined,
    });
  };

  return (
    <div
      data-testid="book-canvas-widget-inspector"
      className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background"
    >
      <InspectorHeaderBar
        testId="book-canvas-widget-inspector-header"
        title={widgetTitle}
        action={
          hasStyleOverride && canWrite ? (
            <button
              type="button"
              data-testid="canvas-widget-style-reset-btn"
              onClick={handleResetStyle}
              className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded-[6px] px-1.5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/10"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>恢复默认</span>
            </button>
          ) : undefined
        }
      />

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 flex flex-col gap-5">
        {isLegacy ? (
          <div className="rounded-[8px] border border-[#E7E7E9] dark:border-border bg-[#FAFAFB] dark:bg-muted/30 p-3 text-[12px] leading-relaxed text-[#6A7184] dark:text-muted-foreground">
            该组件为旧版历史组件，仅保留只读兼容渲染，不再支持新增或参数编辑。如需调整可先隐藏或删除后使用「标准组件（文本 / 图片）」替代。
          </div>
        ) : (
          <>
            <ComponentBoxGeometrySection
              values={{
                x: activeWidget.x,
                y: activeWidget.y,
                width: activeWidget.width,
                height: activeWidget.height,
                writingMode: activeWidget.writingMode,
              }}
              disabled={!canWrite}
              onChange={(patch) => updateWidget(activeWidget.id, patch)}
            />

            <ComponentAppearanceSection
              projectId={projectId}
              values={{
                hidden: Boolean(activeWidget.hidden),
                opacity: activeWidget.opacity,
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

            {isTextWidget && (
              <>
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
              </>
            )}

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
                    onClick={() => setCopiedWidget?.(activeWidget)}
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
};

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
  const editSession = useBookEditSession();
  const copiedWidget = editSession?.copiedWidget ?? null;
  const widgets = node.widgets ?? [];
  const activeWidget = selectedWidgetId
    ? widgets.find((w) => w.id === selectedWidgetId) ?? null
    : null;

  if (activeWidget) {
    return (
      <BookStandardWidgetInspector
        projectId={projectId}
        widgets={widgets}
        activeWidget={activeWidget}
        canWrite={canWrite}
        onUpdateWidgets={(nextWidgets) => onUpdateNode({ widgets: nextWidgets })}
        onClearSelection={() => onSelectWidget(null)}
      />
    );
  }

  return (
    <div
      data-testid="book-canvas-page-inspector"
      className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-background"
    >
      <InspectorHeaderBar
        testId="book-canvas-page-inspector-header"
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

        {canWrite && (
          <InspectorSection title="页面操作">
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                data-testid="canvas-inspector-add-widget-btn"
                onClick={onRequestAddWidget}
                className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-primary/40 bg-primary/5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/10"
              >
                <Plus size={13} aria-hidden="true" />
                <span>添加标准组件</span>
              </button>
              {copiedWidget && !isLegacyBookWidgetType(copiedWidget.type) && (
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
              <button
                type="button"
                onClick={onRemovePage}
                className="yp-touch-target inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-destructive/30 text-[12px] font-medium text-destructive transition-colors hover:bg-destructive/10"
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>删除此组件页</span>
              </button>
            </div>
          </InspectorSection>
        )}
      </div>
    </div>
  );
};
