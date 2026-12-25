import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface MeasuredStageSize {
  width: number;
  height: number;
}

/** 根据开本方向（right=古籍右开/线装, left=现代左开/精装）计算左右箭头对应的对页步进。 */
export function computeSpreadDirectionSteps(openDirection: 'right' | 'left'): {
  leftDelta: -1 | 1;
  rightDelta: -1 | 1;
} {
  return {
    leftDelta: openDirection === 'right' ? 1 : -1,
    rightDelta: openDirection === 'right' ? -1 : 1,
  };
}

/** 统一计算预览画布中双页展开的自适应缩放比例（BookLayoutStep 与 ProjectUnifiedSettingsSection 共用）。 */
export function computeBookSpreadStageMetrics(params: {
  stageWidth: number;
  stageHeight: number;
  basePageWidth: number;
  paperWidthMm: number;
  paperHeightMm: number;
  padding?: number;
  minScale?: number;
  maxScale?: number;
}): { basePageH: number; fitScale: number } {
  const padding = params.padding ?? 8;
  const minScale = params.minScale ?? 0.26;
  const maxScale = params.maxScale ?? 0.96;
  const basePageH = Math.round(
    params.basePageWidth * (params.paperHeightMm / params.paperWidthMm),
  );
  const availW = Math.max(280, params.stageWidth - padding);
  const availH = Math.max(240, params.stageHeight - padding);
  const fitScale = Math.max(
    minScale,
    Math.min(
      maxScale,
      availW / (params.basePageWidth * 2 + 2),
      availH / basePageH,
    ),
  );
  return { basePageH, fitScale };
}

/**
 * Tracks the rendered bounding box of a preview stage container via ResizeObserver.
 * Shared across BookLayoutStep and ProjectUnifiedSettingsSection so both preview
 * canvases keep identical measurement semantics.
 */
export function useMeasuredStageSize(
  initialSize: MeasuredStageSize = { width: 840, height: 620 },
): {
  stageRef: React.RefObject<HTMLDivElement | null>;
  stageSize: MeasuredStageSize;
} {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<MeasuredStageSize>(initialSize);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { stageRef, stageSize };
}

export interface ScaledBookSpreadFrameProps {
  children: React.ReactNode;
  canGoLeft: boolean;
  canGoRight: boolean;
  onGoLeft: () => void;
  onGoRight: () => void;
  leftAriaLabel: string;
  rightAriaLabel: string;
  leftTitle?: string;
  rightTitle?: string;
  leftTestId?: string;
  rightTestId?: string;
  /** Render arrows anchored to the outer stage (`stage`) or inside the bordered spread (`inner`). */
  arrowPlacement?: 'inner' | 'stage';
  /** Extra classes for the bordered spread wrapper when `arrowPlacement="inner"`. */
  frameClassName?: string;
  iconSize?: number;
}

/**
 * Shared navigation chrome for live dual-page book spread previews.
 * Preserves per-caller ARIA labels and test IDs while consolidating the
 * floating circular prev/next buttons and frame styling.
 */
export const ScaledBookSpreadFrame: React.FC<ScaledBookSpreadFrameProps> = ({
  children,
  canGoLeft,
  canGoRight,
  onGoLeft,
  onGoRight,
  leftAriaLabel,
  rightAriaLabel,
  leftTitle,
  rightTitle,
  leftTestId,
  rightTestId,
  arrowPlacement = 'inner',
  frameClassName = 'relative inline-flex items-center justify-center border-2 border-[#262626] dark:border-border bg-white overflow-hidden',
  iconSize = 18,
}) => {
  const edgeOffset = arrowPlacement === 'stage' ? 'left-3' : 'left-2.5';
  const rightEdgeOffset = arrowPlacement === 'stage' ? 'right-3' : 'right-2.5';
  const touchClass = arrowPlacement === 'inner' ? 'yp-touch-target ' : '';

  const leftButton = (
    <button
      type="button"
      disabled={!canGoLeft}
      onClick={onGoLeft}
      aria-label={leftAriaLabel}
      title={leftTitle ?? leftAriaLabel}
      data-testid={leftTestId}
      className={`${touchClass}absolute ${edgeOffset} top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-black/45 text-white inline-flex items-center justify-center transition-all ${
        canGoLeft
          ? 'hover:bg-black/65 cursor-pointer'
          : 'opacity-25 cursor-not-allowed'
      }`}
    >
      <ChevronLeft size={iconSize} />
    </button>
  );

  const rightButton = (
    <button
      type="button"
      disabled={!canGoRight}
      onClick={onGoRight}
      aria-label={rightAriaLabel}
      title={rightTitle ?? rightAriaLabel}
      data-testid={rightTestId}
      className={`${touchClass}absolute ${rightEdgeOffset} top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-black/45 text-white inline-flex items-center justify-center transition-all ${
        canGoRight
          ? 'hover:bg-black/65 cursor-pointer'
          : 'opacity-25 cursor-not-allowed'
      }`}
    >
      <ChevronRight size={iconSize} />
    </button>
  );

  if (arrowPlacement === 'stage') {
    return (
      <>
        {leftButton}
        {children}
        {rightButton}
      </>
    );
  }

  return (
    <div className={frameClassName}>
      {leftButton}
      {children}
      {rightButton}
    </div>
  );
};
