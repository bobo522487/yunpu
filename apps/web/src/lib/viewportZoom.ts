/**
 * Shared document-stage viewport zoom & fit-to-viewport math.
 *
 * Used by both the Puwen Word-like article editor (`articleZoom.ts`) and the
 * unified book PDF reader (`BookUnifiedReaderStage.tsx`).
 */

export const DEFAULT_MIN_ZOOM_PERCENT = 25;
export const DEFAULT_MAX_ZOOM_PERCENT = 200;
export const DEFAULT_ZOOM_STEP_PERCENT = 10;

export interface ZoomBounds {
  min?: number;
  max?: number;
}

export interface ViewportFitZoomParams {
  mode: 'width' | 'page';
  viewportWidth: number;
  viewportHeight: number;
  contentWidth: number;
  contentHeight: number;
  paddingX?: number;
  paddingY?: number;
  minUsableWidth?: number;
  minUsableHeight?: number;
  /** Optional rounding granularity in percent: `'round'` (default 1%) or `'floor-even'` (2% floor steps). */
  rounding?: 'round' | 'floor-even';
  bounds?: ZoomBounds;
}

export function clampViewportZoomPercent(
  value: number,
  bounds?: ZoomBounds,
): number {
  const min = bounds?.min ?? DEFAULT_MIN_ZOOM_PERCENT;
  const max = bounds?.max ?? DEFAULT_MAX_ZOOM_PERCENT;
  if (!Number.isFinite(value)) return Math.min(max, Math.max(min, 100));
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function stepViewportZoomPercent(
  currentPercent: number,
  deltaSteps: number,
  stepPercent = DEFAULT_ZOOM_STEP_PERCENT,
  bounds?: ZoomBounds,
): number {
  return clampViewportZoomPercent(
    currentPercent + deltaSteps * stepPercent,
    bounds,
  );
}

export function computeViewportFitZoomPercent(
  params: ViewportFitZoomParams,
): number {
  const {
    mode,
    viewportWidth,
    viewportHeight,
    contentWidth,
    contentHeight,
    paddingX = 0,
    paddingY = 0,
    minUsableWidth = 240,
    minUsableHeight = 240,
    rounding = 'round',
    bounds,
  } = params;

  const usableWidth = Math.max(minUsableWidth, viewportWidth - paddingX);
  const usableHeight = Math.max(minUsableHeight, viewportHeight - paddingY);
  const safeContentWidth = Math.max(1, contentWidth);
  const safeContentHeight = Math.max(1, contentHeight);

  const widthRatio = usableWidth / safeContentWidth;
  const heightRatio = usableHeight / safeContentHeight;
  const ratio = mode === 'width' ? widthRatio : Math.min(widthRatio, heightRatio);
  const rawPct =
    rounding === 'floor-even'
      ? Math.floor((ratio * 100) / 2) * 2
      : Math.round(ratio * 100);

  return clampViewportZoomPercent(rawPct, bounds);
}
