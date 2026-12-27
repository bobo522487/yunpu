import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Copy, EyeOff, Pencil, RotateCcw, X } from 'lucide-react';
import {
  hasCanvasComponentStyleOverride,
  isCanvasComponentHideable,
  readCanvasComponentText,
  resolveCanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import { getBookWidgetDefinition } from '../domain/bookWidgetRegistry';
import { BookCanvasWidgetDndContext } from './CompiledCanvasPageBody';
import type { BookLayoutConfig, BookRecord, BookWidgetType } from '../types';

interface OverlayRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BookCanvasDesignOverlayProps {
  /** 是否开启编辑态画布交互（预览/只读模式下为 false，完全不渲染辅助框线） */
  enabled: boolean;
  canWrite: boolean;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  selectedComponentId: string | null;
  onSelectComponent: (componentId: string | null) => void;
  onCommitText?: (componentId: string, nextValue: string) => void;
  onHideComponent?: (componentId: string) => void;
  onResetStyle?: (componentId: string) => void;
  onReorderCanvasWidgets?: (
    nodeId: string,
    activeWidgetId: string,
    overWidgetId: string,
  ) => void;
  onCopyCanvasWidget?: (widgetId: string) => void;
  children: React.ReactNode;
}

function findCanvasTargetElement(
  eventTarget: EventTarget | null,
  root: HTMLElement | null,
): { element: HTMLElement; componentId: string } | null {
  if (!(eventTarget instanceof HTMLElement) || !root) return null;
  const widgetEl = eventTarget.closest<HTMLElement>('[data-canvas-widget]');
  if (widgetEl && root.contains(widgetEl)) {
    const widgetId = widgetEl.getAttribute('data-canvas-widget');
    if (widgetId) {
      return { element: widgetEl, componentId: `widget:${widgetId}` };
    }
  }
  const fieldEl = eventTarget.closest<HTMLElement>('[data-field]');
  if (fieldEl && root.contains(fieldEl)) {
    const id = fieldEl.getAttribute('data-field');
    if (id && resolveCanvasComponentSpec(id)) {
      return { element: fieldEl, componentId: id };
    }
  }
  const blockEl = eventTarget.closest<HTMLElement>('[data-canvas-block]');
  if (blockEl && root.contains(blockEl)) {
    const id = blockEl.getAttribute('data-canvas-block');
    if (id && resolveCanvasComponentSpec(id)) {
      return { element: blockEl, componentId: id };
    }
  }
  return null;
}

function measureRelativeRect(
  el: HTMLElement,
  container: HTMLElement,
): OverlayRect | null {
  const elRect = el.getBoundingClientRect();
  const cRect = container.getBoundingClientRect();
  if (elRect.width <= 0 || elRect.height <= 0) return null;
  return {
    left: elRect.left - cRect.left,
    top: elRect.top - cRect.top,
    width: elRect.width,
    height: elRect.height,
  };
}

function queryComponentElement(
  container: HTMLElement,
  componentId: string,
): HTMLElement | null {
  if (componentId.startsWith('widget:')) {
    const widgetId = componentId.slice('widget:'.length).replace(/"/g, '\\"');
    return container.querySelector<HTMLElement>(
      `[data-canvas-widget="${widgetId}"]`,
    );
  }
  const safeId = componentId.replace(/"/g, '\\"');
  return (
    container.querySelector<HTMLElement>(`[data-field="${safeId}"]`) ??
    container.querySelector<HTMLElement>(`[data-canvas-block="${safeId}"]`)
  );
}

function resolveCanvasWidgetLabel(
  container: HTMLElement | null,
  componentId: string | null,
): string | null {
  if (!container || !componentId || !componentId.startsWith('widget:')) {
    return null;
  }
  const el = queryComponentElement(container, componentId);
  const wType = el?.getAttribute('data-canvas-widget-type') as BookWidgetType | null;
  if (wType) {
    return getBookWidgetDefinition(wType).label;
  }
  return '画布组件';
}

/**
 * 编辑态画布非侵入覆层（ADR-0201）：
 * - Hover：1px 品牌主色虚线框 + 左上角组件名小签；
 * - Selected：1.5px 实线框 + 组件上方悬浮微工具条；
 * - Double-click / 点「编辑文字」：弹出轻量化就地输入浮层，不破坏古籍竖排几何。
 */
export const BookCanvasDesignOverlay: React.FC<BookCanvasDesignOverlayProps> = ({
  enabled,
  canWrite,
  book,
  layout,
  resolvedHall,
  selectedComponentId,
  onSelectComponent,
  onCommitText,
  onHideComponent,
  onResetStyle,
  onReorderCanvasWidgets,
  onCopyCanvasWidget,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoverRect, setHoverRect] = useState<OverlayRect | null>(null);
  const [selectedRect, setSelectedRect] = useState<OverlayRect | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const inlineInputRef = useRef<HTMLInputElement>(null);

  const refreshSelectedRect = useCallback(() => {
    const container = containerRef.current;
    if (!enabled || !container || !selectedComponentId) {
      setSelectedRect(null);
      return;
    }
    const targetEl = queryComponentElement(container, selectedComponentId);
    if (!targetEl) {
      setSelectedRect(null);
      return;
    }
    setSelectedRect(measureRelativeRect(targetEl, container));
  }, [enabled, selectedComponentId]);

  useLayoutEffect(() => {
    refreshSelectedRect();
  }, [refreshSelectedRect, book, layout]);

  useEffect(() => {
    if (!enabled || !selectedComponentId) return;
    const onResize = () => refreshSelectedRect();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [enabled, selectedComponentId, refreshSelectedRect]);

  useEffect(() => {
    if (!enabled) {
      setHoveredId(null);
      setHoverRect(null);
      setEditingId(null);
    }
  }, [enabled]);

  useEffect(() => {
    if (editingId && editingId !== selectedComponentId) {
      setEditingId(null);
    }
  }, [editingId, selectedComponentId]);

  useEffect(() => {
    if (editingId) {
      inlineInputRef.current?.focus();
      inlineInputRef.current?.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (!enabled || !selectedComponentId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (editingId) {
          setEditingId(null);
        } else {
          onSelectComponent(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, selectedComponentId, editingId, onSelectComponent]);

  const openInlineEdit = useCallback(
    (componentId: string) => {
      if (!canWrite || !onCommitText) return;
      const spec = resolveCanvasComponentSpec(componentId);
      if (!spec?.textBinding) return;
      const initial = readCanvasComponentText(spec, book, layout, resolvedHall);
      setDraftValue(initial);
      setEditingId(componentId);
    },
    [book, canWrite, layout, onCommitText, resolvedHall],
  );

  const commitInlineEdit = useCallback(() => {
    if (!editingId || !onCommitText) {
      setEditingId(null);
      return;
    }
    onCommitText(editingId, draftValue.trim());
    setEditingId(null);
  }, [draftValue, editingId, onCommitText]);

  if (!enabled) {
    return <>{children}</>;
  }

  const hoveredSpec = resolveCanvasComponentSpec(hoveredId);
  const selectedSpec = resolveCanvasComponentSpec(selectedComponentId);
  const editingSpec = resolveCanvasComponentSpec(editingId);
  const hoveredWidgetLabel = hoveredSpec
    ? null
    : resolveCanvasWidgetLabel(containerRef.current, hoveredId);
  const selectedWidgetLabel = selectedSpec
    ? null
    : resolveCanvasWidgetLabel(containerRef.current, selectedComponentId);
  const hoveredLabel = hoveredSpec?.label ?? hoveredWidgetLabel;
  const selectedLabel = selectedSpec?.label ?? selectedWidgetLabel;
  const toolbarBelow = selectedRect ? selectedRect.top < 44 : false;

  return (
    <div
      ref={containerRef}
      data-testid="book-canvas-design-overlay"
      className="relative h-full w-full"
      onMouseMove={(event) => {
        if (editingId) return;
        const container = containerRef.current;
        const found = findCanvasTargetElement(event.target, container);
        if (!found || !container) {
          if (hoveredId !== null) {
            setHoveredId(null);
            setHoverRect(null);
          }
          return;
        }
        if (found.componentId === selectedComponentId) {
          setHoveredId(null);
          setHoverRect(null);
          return;
        }
        setHoveredId(found.componentId);
        setHoverRect(measureRelativeRect(found.element, container));
      }}
      onMouseLeave={() => {
        setHoveredId(null);
        setHoverRect(null);
      }}
      onClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('[data-canvas-chrome-ui="true"]')) {
          return;
        }
        const container = containerRef.current;
        const found = findCanvasTargetElement(event.target, container);
        if (found) {
          event.stopPropagation();
          onSelectComponent(found.componentId);
        } else if (selectedComponentId) {
          onSelectComponent(null);
        }
      }}
      onDoubleClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('[data-canvas-chrome-ui="true"]')) {
          return;
        }
        const container = containerRef.current;
        const found = findCanvasTargetElement(event.target, container);
        if (!found) return;
        event.stopPropagation();
        onSelectComponent(found.componentId);
        openInlineEdit(found.componentId);
      }}
    >
      <BookCanvasWidgetDndContext.Provider
        value={{
          enabled: enabled && canWrite,
          onReorderWidgets: onReorderCanvasWidgets,
        }}
      >
        {children}
      </BookCanvasWidgetDndContext.Provider>

      {/* Hover dashed frame + component label */}
      {hoveredLabel && hoveredId && hoverRect && (
        <div
          aria-hidden="true"
          data-testid={`canvas-hover-frame-${hoveredId}`}
          className="pointer-events-none absolute z-20 rounded-[2px] border border-dashed border-primary/75"
          style={{
            left: `${hoverRect.left - 2}px`,
            top: `${hoverRect.top - 2}px`,
            width: `${hoverRect.width + 4}px`,
            height: `${hoverRect.height + 4}px`,
          }}
        >
          <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-primary px-1.5 py-0.5 text-[12px] leading-none font-medium text-primary-foreground shadow-xs">
            {hoveredLabel}
          </span>
        </div>
      )}

      {/* Selected solid frame + floating micro-toolbar */}
      {selectedLabel && selectedComponentId && selectedRect && (
        <>
          <div
            aria-hidden="true"
            data-testid={`canvas-selected-frame-${selectedComponentId}`}
            className="pointer-events-none absolute z-20 rounded-[2px] border-[1.5px] border-primary shadow-[0_0_0_2px_rgba(37,99,235,0.12)]"
            style={{
              left: `${selectedRect.left - 2}px`,
              top: `${selectedRect.top - 2}px`,
              width: `${selectedRect.width + 4}px`,
              height: `${selectedRect.height + 4}px`,
            }}
          />

          <div
            data-canvas-chrome-ui="true"
            data-testid="canvas-component-floating-toolbar"
            className="absolute z-30 flex items-center gap-1 rounded-md border border-border bg-card/95 px-1.5 py-1 text-[12px] text-foreground shadow-md backdrop-blur-xs"
            style={{
              left: `${Math.max(8, Math.min(selectedRect.left, (containerRef.current?.clientWidth ?? 400) - 240))}px`,
              top: toolbarBelow
                ? `${selectedRect.top + selectedRect.height + 8}px`
                : `${Math.max(6, selectedRect.top - 36)}px`,
            }}
          >
            <span className="px-1 font-medium text-primary whitespace-nowrap">
              {selectedLabel}
            </span>

            {canWrite &&
              selectedComponentId.startsWith('widget:') &&
              onCopyCanvasWidget && (
                <button
                  type="button"
                  data-testid="canvas-toolbar-copy-widget-btn"
                  onClick={() =>
                    onCopyCanvasWidget(
                      selectedComponentId.slice('widget:'.length),
                    )
                  }
                  title="复制组件以便跨页粘贴"
                  className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[12px] text-foreground transition-[background-color,color] duration-150 hover:bg-accent hover:text-primary"
                >
                  <Copy size={12} aria-hidden="true" />
                  <span>复制组件</span>
                </button>
              )}

            {canWrite && selectedSpec?.textBinding && onCommitText && (
              <button
                type="button"
                data-testid="canvas-toolbar-inline-edit-btn"
                onClick={() => openInlineEdit(selectedSpec.id)}
                className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[12px] text-foreground transition-[background-color,color] duration-150 hover:bg-accent hover:text-primary"
              >
                <Pencil size={12} aria-hidden="true" />
                <span>编辑文字</span>
              </button>
            )}

            {canWrite && selectedSpec && isCanvasComponentHideable(selectedSpec) && onHideComponent && (
              <button
                type="button"
                data-testid="canvas-toolbar-hide-btn"
                onClick={() => onHideComponent(selectedSpec.id)}
                title="在当前书页隐藏"
                className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[12px] text-muted-foreground transition-[background-color,color] duration-150 hover:bg-accent hover:text-foreground"
              >
                <EyeOff size={12} aria-hidden="true" />
                <span>隐藏</span>
              </button>
            )}

            {canWrite &&
              selectedSpec &&
              hasCanvasComponentStyleOverride(selectedSpec, layout) &&
              onResetStyle && (
                <button
                  type="button"
                  data-testid="canvas-toolbar-reset-style-btn"
                  onClick={() => onResetStyle(selectedSpec.id)}
                  title="恢复跟随全书默认样式"
                  className="yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-[12px] text-muted-foreground transition-[background-color,color] duration-150 hover:bg-accent hover:text-foreground"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>重置样式</span>
                </button>
              )}

            <button
              type="button"
              data-testid="canvas-toolbar-close-btn"
              onClick={() => onSelectComponent(null)}
              aria-label="取消选中"
              title="取消选中 (Esc)"
              className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground transition-[background-color,color] duration-150 hover:bg-accent hover:text-foreground"
            >
              <X size={12} aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      {/* Lightweight Inline Edit Popover (safe for vertical-rl classical text) */}
      {editingSpec && selectedRect && (
        <div
          data-canvas-chrome-ui="true"
          data-testid="canvas-inline-edit-popover"
          className="absolute z-40 w-[260px] rounded-lg border border-primary/40 bg-card p-2.5 shadow-lg"
          style={{
            left: `${Math.max(8, Math.min(selectedRect.left, (containerRef.current?.clientWidth ?? 400) - 270))}px`,
            top: `${Math.max(8, selectedRect.top + selectedRect.height + 10)}px`,
          }}
        >
          <div className="mb-1.5 flex items-center justify-between text-[12px]">
            <span className="font-medium text-foreground">
              编辑{editingSpec.label}
            </span>
            <span className="text-muted-foreground">回车保存</span>
          </div>
          <input
            ref={inlineInputRef}
            type="text"
            data-testid="canvas-inline-edit-input"
            value={draftValue}
            placeholder={editingSpec.placeholder ?? `请输入${editingSpec.label}`}
            onChange={(e) => setDraftValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineEdit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setEditingId(null);
              }
            }}
            onBlur={commitInlineEdit}
            className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-[13px] text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
      )}
    </div>
  );
};
