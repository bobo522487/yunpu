import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Copy, EyeOff, Pencil, RotateCcw, X } from 'lucide-react';
import {
  CSS_PX_PER_MM,
  RESIZE_HANDLES,
  clampBoxMm,
  computeDragBoxWithSnap,
  computeResizeBoxWithSnap,
  formatDimensionPill,
  roundMm,
  type CanvasBoxMm,
  type CanvasBoxPatch,
  type ResizeHandle,
  type SnapGuideLine,
  type SnapTargets,
} from '../domain/bookCanvasBoxGeometry';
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

interface OriginMetrics {
  /** 定位父容器相对于 BookCanvasDesignOverlay 容器的偏移（屏幕 px） */
  originLeftPx: number;
  originTopPx: number;
  /** 定位父容器尺寸（换算为 CSS mm，用于中心线与页边距吸附） */
  parentWidthMm: number;
  parentHeightMm: number;
  /** 屏幕像素 / CSS 毫米换算比例 */
  pxPerMm: number;
}

interface ActiveBoxInteraction {
  mode: 'drag' | 'resize';
  handle?: ResizeHandle;
  componentId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startBoxMm: CanvasBoxMm;
  currentBoxMm: CanvasBoxMm;
  origin: OriginMetrics;
  guides: SnapGuideLine[];
  moved: boolean;
}

const DRAG_ACTIVATION_PX = 3;

const HANDLE_META: Record<
  ResizeHandle,
  { label: string; cursor: string; positionClass: string; isCorner: boolean }
> = {
  nw: {
    label: '调整左上角尺寸',
    cursor: 'nwse-resize',
    positionClass: '-left-1 -top-1',
    isCorner: true,
  },
  n: {
    label: '调整上边高度',
    cursor: 'ns-resize',
    positionClass: 'left-1/2 -top-1 -translate-x-1/2',
    isCorner: false,
  },
  ne: {
    label: '调整右上角尺寸',
    cursor: 'nesw-resize',
    positionClass: '-right-1 -top-1',
    isCorner: true,
  },
  e: {
    label: '调整右边宽度',
    cursor: 'ew-resize',
    positionClass: '-right-1 top-1/2 -translate-y-1/2',
    isCorner: false,
  },
  se: {
    label: '调整右下角尺寸',
    cursor: 'nwse-resize',
    positionClass: '-right-1 -bottom-1',
    isCorner: true,
  },
  s: {
    label: '调整下边高度',
    cursor: 'ns-resize',
    positionClass: 'left-1/2 -bottom-1 -translate-x-1/2',
    isCorner: false,
  },
  sw: {
    label: '调整左下角尺寸',
    cursor: 'nesw-resize',
    positionClass: '-left-1 -bottom-1',
    isCorner: true,
  },
  w: {
    label: '调整左边宽度',
    cursor: 'ew-resize',
    positionClass: '-left-1 top-1/2 -translate-y-1/2',
    isCorner: false,
  },
};

export interface BookCanvasDesignOverlayProps {
  /** 是否开启编辑态画布交互（预览/只读模式下为 false，完全不渲染辅助框线） */
  enabled: boolean;
  canWrite: boolean;
  /** 画布缩放比例（用于毫米与屏幕像素精确 1:1 换算，ADR-0211 PR 2） */
  scale?: number;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  selectedComponentId: string | null;
  onSelectComponent: (componentId: string | null) => void;
  onCommitText?: (componentId: string, nextValue: string) => void;
  onHideComponent?: (componentId: string) => void;
  onResetStyle?: (componentId: string) => void;
  onUpdateComponentBox?: (componentId: string, boxPatch: CanvasBoxPatch) => void;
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

function resolvePositioningParent(
  targetEl: HTMLElement,
  container: HTMLElement,
): HTMLElement {
  const offsetParent = targetEl.offsetParent;
  if (offsetParent instanceof HTMLElement && container.contains(offsetParent)) {
    return offsetParent;
  }
  const canvasBody = targetEl.closest<HTMLElement>(
    '[data-testid="compiled-canvas-page-body"]',
  );
  if (canvasBody && container.contains(canvasBody)) {
    return canvasBody;
  }
  return container;
}

function measureElementBoxAndOrigin(
  targetEl: HTMLElement,
  container: HTMLElement,
  scale: number,
): { boxMm: CanvasBoxMm; origin: OriginMetrics } | null {
  const elRect = targetEl.getBoundingClientRect();
  const cRect = container.getBoundingClientRect();
  if (elRect.width <= 0 || elRect.height <= 0) return null;

  const posParent = resolvePositioningParent(targetEl, container);
  const pRect = posParent.getBoundingClientRect();
  const safeScale = scale > 0.05 ? scale : 1;
  const pxPerMm = CSS_PX_PER_MM * safeScale;

  const origin: OriginMetrics = {
    originLeftPx: pRect.left - cRect.left,
    originTopPx: pRect.top - cRect.top,
    parentWidthMm: Math.max(20, pRect.width / pxPerMm),
    parentHeightMm: Math.max(20, pRect.height / pxPerMm),
    pxPerMm,
  };

  const boxMm = clampBoxMm({
    x: (elRect.left - pRect.left) / pxPerMm,
    y: (elRect.top - pRect.top) / pxPerMm,
    width: elRect.width / pxPerMm,
    height: elRect.height / pxPerMm,
  });

  return { boxMm, origin };
}

function boxMmToOverlayRect(
  box: CanvasBoxMm,
  origin: OriginMetrics,
): OverlayRect {
  return {
    left: origin.originLeftPx + box.x * origin.pxPerMm,
    top: origin.originTopPx + box.y * origin.pxPerMm,
    width: box.width * origin.pxPerMm,
    height: box.height * origin.pxPerMm,
  };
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

function isEditableFormFocus(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

/**
 * 编辑态画布非侵入覆层（ADR-0201 / ADR-0211 PR 2）：
 * - Hover：1px 品牌主色虚线框 + 左上角组件名小签；
 * - Selected：1.5px 实线框 + 四角/边中点八向缩放手柄 + 组件上方悬浮微工具条；
 * - Direct Manipulation：画布直接拖拽定位 X/Y、八向拖拽缩放 W/H、实时蓝色毫米尺寸胶囊、居中/页边距磁性吸附辅助线；
 * - Double-click / 点「编辑文字」：弹出轻量化就地输入浮层，不破坏古籍竖排几何。
 */
export const BookCanvasDesignOverlay: React.FC<BookCanvasDesignOverlayProps> = ({
  enabled,
  canWrite,
  scale = 1,
  book,
  layout,
  resolvedHall,
  selectedComponentId,
  onSelectComponent,
  onCommitText,
  onHideComponent,
  onResetStyle,
  onUpdateComponentBox,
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
  const [interaction, setInteraction] = useState<ActiveBoxInteraction | null>(
    null,
  );
  const interactionRef = useRef<ActiveBoxInteraction | null>(null);
  const suppressNextClickRef = useRef(false);
  const inlineInputRef = useRef<HTMLInputElement>(null);

  const selectedSpec = resolveCanvasComponentSpec(selectedComponentId);
  const canManipulateBox = Boolean(
    enabled &&
      canWrite &&
      onUpdateComponentBox &&
      selectedComponentId &&
      (selectedComponentId.startsWith('widget:') ||
        (selectedSpec && selectedSpec.category !== 'interior_block')),
  );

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
  }, [refreshSelectedRect, book, layout, scale]);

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
      setInteraction(null);
      interactionRef.current = null;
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

  // Keyboard Escape + Arrow key 1mm / 5mm nudge
  useEffect(() => {
    if (!enabled || !selectedComponentId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (interactionRef.current) {
          interactionRef.current = null;
          setInteraction(null);
        } else if (editingId) {
          setEditingId(null);
        } else {
          onSelectComponent(null);
        }
        return;
      }

      if (
        !canManipulateBox ||
        editingId ||
        !onUpdateComponentBox ||
        isEditableFormFocus(event.target)
      ) {
        return;
      }

      let dx = 0;
      let dy = 0;
      const step = event.shiftKey ? 5 : 1;
      if (event.key === 'ArrowLeft') dx = -step;
      else if (event.key === 'ArrowRight') dx = step;
      else if (event.key === 'ArrowUp') dy = -step;
      else if (event.key === 'ArrowDown') dy = step;
      else return;

      const container = containerRef.current;
      if (!container) return;
      const targetEl = queryComponentElement(container, selectedComponentId);
      if (!targetEl) return;
      const measured = measureElementBoxAndOrigin(targetEl, container, scale);
      if (!measured) return;

      event.preventDefault();
      const nextBox = clampBoxMm({
        ...measured.boxMm,
        x: measured.boxMm.x + dx,
        y: measured.boxMm.y + dy,
      });
      onUpdateComponentBox(selectedComponentId, {
        x: nextBox.x,
        y: nextBox.y,
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canManipulateBox,
    editingId,
    enabled,
    onSelectComponent,
    onUpdateComponentBox,
    scale,
    selectedComponentId,
  ]);

  const hasActiveInteraction = interaction !== null;

  // Global pointermove / pointerup listeners during drag or resize
  useEffect(() => {
    if (!hasActiveInteraction) return;

    const handlePointerMove = (event: PointerEvent) => {
      const current = interactionRef.current;
      if (!current || event.pointerId !== current.pointerId) return;

      const dxScreen = event.clientX - current.startClientX;
      const dyScreen = event.clientY - current.startClientY;

      if (
        !current.moved &&
        Math.hypot(dxScreen, dyScreen) < DRAG_ACTIVATION_PX
      ) {
        return;
      }

      const deltaXMm = dxScreen / current.origin.pxPerMm;
      const deltaYMm = dyScreen / current.origin.pxPerMm;
      const snapTargets: SnapTargets = {
        pageWidthMm: current.origin.parentWidthMm,
        pageHeightMm: current.origin.parentHeightMm,
      };
      const snapEnabled = !event.altKey;

      const computed =
        current.mode === 'resize' && current.handle
          ? computeResizeBoxWithSnap(
              current.startBoxMm,
              current.handle,
              deltaXMm,
              deltaYMm,
              snapTargets,
              { snapEnabled, lockAspect: event.shiftKey },
            )
          : computeDragBoxWithSnap(
              current.startBoxMm,
              deltaXMm,
              deltaYMm,
              snapTargets,
              { snapEnabled },
            );

      const next: ActiveBoxInteraction = {
        ...current,
        currentBoxMm: computed.box,
        guides: computed.guides,
        moved: true,
      };
      interactionRef.current = next;
      setInteraction(next);
    };

    const finishInteraction = (event: PointerEvent, cancelled: boolean) => {
      const current = interactionRef.current;
      if (!current || event.pointerId !== current.pointerId) return;

      interactionRef.current = null;
      setInteraction(null);

      if (!cancelled && current.moved && onUpdateComponentBox) {
        suppressNextClickRef.current = true;
        const { x, y, width, height } = current.currentBoxMm;
        const patch: CanvasBoxPatch =
          current.mode === 'drag'
            ? { x: roundMm(x), y: roundMm(y) }
            : {
                x: roundMm(x),
                y: roundMm(y),
                width: roundMm(width),
                height: roundMm(height),
              };
        onUpdateComponentBox(current.componentId, patch);
      }
    };

    const onPointerUp = (e: PointerEvent) => finishInteraction(e, false);
    const onPointerCancel = (e: PointerEvent) => finishInteraction(e, true);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [hasActiveInteraction, onUpdateComponentBox]);

  const startBoxInteraction = useCallback(
    (
      event: React.PointerEvent,
      mode: 'drag' | 'resize',
      handle?: ResizeHandle,
    ) => {
      if (event.button !== 0) return;
      if (!canManipulateBox || !selectedComponentId || editingId) return;
      const container = containerRef.current;
      if (!container) return;
      const targetEl = queryComponentElement(container, selectedComponentId);
      if (!targetEl) return;
      const measured = measureElementBoxAndOrigin(targetEl, container, scale);
      if (!measured) return;

      event.stopPropagation();
      if (mode === 'resize') {
        event.preventDefault();
      }

      const next: ActiveBoxInteraction = {
        mode,
        handle,
        componentId: selectedComponentId,
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startBoxMm: measured.boxMm,
        currentBoxMm: measured.boxMm,
        origin: measured.origin,
        guides: [],
        moved: false,
      };
      interactionRef.current = next;
      setInteraction(next);
    },
    [canManipulateBox, editingId, scale, selectedComponentId],
  );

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
  const editingSpec = resolveCanvasComponentSpec(editingId);
  const hoveredWidgetLabel = hoveredSpec
    ? null
    : resolveCanvasWidgetLabel(containerRef.current, hoveredId);
  const selectedWidgetLabel = selectedSpec
    ? null
    : resolveCanvasWidgetLabel(containerRef.current, selectedComponentId);
  const hoveredLabel = hoveredSpec?.label ?? hoveredWidgetLabel;
  const selectedLabel = selectedSpec?.label ?? selectedWidgetLabel;

  const isManipulating = Boolean(interaction?.moved);
  const activeSelectedRect =
    interaction?.moved
      ? boxMmToOverlayRect(interaction.currentBoxMm, interaction.origin)
      : selectedRect;
  const toolbarBelow = activeSelectedRect ? activeSelectedRect.top < 44 : false;

  return (
    <div
      ref={containerRef}
      data-testid="book-canvas-design-overlay"
      className="relative h-full w-full"
      onMouseMove={(event) => {
        if (editingId || interactionRef.current) return;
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
        if (interactionRef.current) return;
        setHoveredId(null);
        setHoverRect(null);
      }}
      onClick={(event) => {
        if (suppressNextClickRef.current) {
          suppressNextClickRef.current = false;
          return;
        }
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
      {!isManipulating && hoveredLabel && hoveredId && hoverRect && (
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

      {/* Figma-style magnetic snap guide lines (center / margin / edge) */}
      {isManipulating &&
        interaction &&
        interaction.guides.map((guide, idx) =>
          guide.axis === 'x' ? (
            <div
              key={`guide-x-${idx}-${guide.positionMm}`}
              aria-hidden="true"
              data-testid={`canvas-snap-guide-x-${guide.kind}`}
              className="pointer-events-none absolute inset-y-0 z-30 w-px bg-[#F43F5E]"
              style={{
                left: `${interaction.origin.originLeftPx + guide.positionMm * interaction.origin.pxPerMm}px`,
              }}
            />
          ) : (
            <div
              key={`guide-y-${idx}-${guide.positionMm}`}
              aria-hidden="true"
              data-testid={`canvas-snap-guide-y-${guide.kind}`}
              className="pointer-events-none absolute inset-x-0 z-30 h-px bg-[#F43F5E]"
              style={{
                top: `${interaction.origin.originTopPx + guide.positionMm * interaction.origin.pxPerMm}px`,
              }}
            />
          ),
        )}

      {/* Selected solid frame + 8-handle resize + live dimension pill + floating micro-toolbar */}
      {selectedLabel && selectedComponentId && activeSelectedRect && (
        <>
          <div
            data-testid={`canvas-selected-frame-${selectedComponentId}`}
            onPointerDown={
              canManipulateBox
                ? (e) => startBoxInteraction(e, 'drag')
                : undefined
            }
            onDoubleClick={
              selectedSpec?.textBinding
                ? (e) => {
                    e.stopPropagation();
                    openInlineEdit(selectedSpec.id);
                  }
                : undefined
            }
            className={`absolute z-20 rounded-[2px] border-[1.5px] border-primary shadow-[0_0_0_2px_rgba(37,99,235,0.12)] ${
              canManipulateBox
                ? isManipulating
                  ? 'pointer-events-auto cursor-grabbing bg-primary/[0.06]'
                  : 'pointer-events-auto cursor-move'
                : 'pointer-events-none'
            }`}
            style={{
              left: `${activeSelectedRect.left - 2}px`,
              top: `${activeSelectedRect.top - 2}px`,
              width: `${activeSelectedRect.width + 4}px`,
              height: `${activeSelectedRect.height + 4}px`,
            }}
          >
            {/* 4-corner & 4-edge midpoint resize handles (ADR-0211 PR 2) */}
            {canManipulateBox &&
              RESIZE_HANDLES.map((handle) => {
                const meta = HANDLE_META[handle];
                return (
                  <button
                    key={handle}
                    type="button"
                    aria-label={meta.label}
                    data-canvas-chrome-ui="true"
                    data-testid={`canvas-resize-handle-${handle}`}
                    onPointerDown={(e) => startBoxInteraction(e, 'resize', handle)}
                    style={{ cursor: meta.cursor }}
                    className={`absolute z-30 border-[1.5px] border-primary bg-white shadow-xs transition-transform hover:scale-125 focus:outline-none ${
                      meta.isCorner
                        ? 'h-2.5 w-2.5 rounded-[2px]'
                        : 'h-2 w-2 rounded-full'
                    } ${meta.positionClass}`}
                  />
                );
              })}

            {/* Live blue mm dimension / coordinate pill while dragging or resizing */}
            {isManipulating && interaction && (
              <div
                aria-live="polite"
                data-canvas-chrome-ui="true"
                data-testid="canvas-live-dimension-pill"
                className="pointer-events-none absolute left-1/2 -bottom-7 z-40 -translate-x-1/2 whitespace-nowrap rounded bg-[#2563EB] px-2 py-0.5 text-[12px] font-medium leading-tight text-white shadow-sm tabular-nums"
              >
                {formatDimensionPill(interaction.currentBoxMm, interaction.mode)}
              </div>
            )}
          </div>

          {!isManipulating && (
            <div
              data-canvas-chrome-ui="true"
              data-testid="canvas-component-floating-toolbar"
              className="absolute z-30 flex items-center gap-1 rounded-md border border-border bg-card/95 px-1.5 py-1 text-[12px] text-foreground shadow-md backdrop-blur-xs"
              style={{
                left: `${Math.max(8, Math.min(activeSelectedRect.left, (containerRef.current?.clientWidth ?? 400) - 240))}px`,
                top: toolbarBelow
                  ? `${activeSelectedRect.top + activeSelectedRect.height + 8}px`
                  : `${Math.max(6, activeSelectedRect.top - 36)}px`,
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
          )}
        </>
      )}

      {/* Lightweight Inline Edit Popover (safe for vertical-rl classical text) */}
      {editingSpec && activeSelectedRect && (
        <div
          data-canvas-chrome-ui="true"
          data-testid="canvas-inline-edit-popover"
          className="absolute z-40 w-[260px] rounded-lg border border-primary/40 bg-card p-2.5 shadow-lg"
          style={{
            left: `${Math.max(8, Math.min(activeSelectedRect.left, (containerRef.current?.clientWidth ?? 400) - 270))}px`,
            top: `${Math.max(8, activeSelectedRect.top + activeSelectedRect.height + 10)}px`,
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
