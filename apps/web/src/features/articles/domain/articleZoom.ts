import {
  clampViewportZoomPercent,
  computeViewportFitZoomPercent,
  DEFAULT_MAX_ZOOM_PERCENT,
  DEFAULT_MIN_ZOOM_PERCENT,
  DEFAULT_ZOOM_STEP_PERCENT,
} from '../../../lib/viewportZoom';
import { DEFAULT_ARTICLE_SHEET_SPEC } from './articleBookLayout';

export type ZoomFitMode = 'custom' | 'page-width' | 'text-width' | 'whole-page';

export const MIN_ZOOM_PERCENT = DEFAULT_MIN_ZOOM_PERCENT;
export const MAX_ZOOM_PERCENT = DEFAULT_MAX_ZOOM_PERCENT;
export const ZOOM_STEP_PERCENT = DEFAULT_ZOOM_STEP_PERCENT;

export interface ZoomViewportSize {
  width: number;
  height: number;
}

export interface ZoomSheetSpec {
  pageWidth: number;
  pageHeight: number;
  pageGap: number;
  marginLeft: number;
  marginRight: number;
}

export function clampZoomPercent(value: number): number {
  return clampViewportZoomPercent(value);
}

export function computeFitZoomPercent(
  mode: Exclude<ZoomFitMode, 'custom'>,
  viewport: ZoomViewportSize,
  spec: ZoomSheetSpec = DEFAULT_ARTICLE_SHEET_SPEC,
): number {
  const contentWidth =
    mode === 'text-width'
      ? Math.max(200, spec.pageWidth - spec.marginLeft - spec.marginRight)
      : spec.pageWidth;

  return computeViewportFitZoomPercent({
    mode: mode === 'whole-page' ? 'page' : 'width',
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    contentWidth,
    contentHeight: spec.pageHeight,
    paddingX: 64,
    paddingY: 56,
    minUsableWidth: 240,
    minUsableHeight: 240,
  });
}

export function computeCurrentPageFromScroll(
  scrollTop: number,
  zoomPercent: number,
  pageCount: number,
  spec: Pick<ZoomSheetSpec, 'pageHeight' | 'pageGap'> = DEFAULT_ARTICLE_SHEET_SPEC,
): number {
  const safeTotal = Math.max(1, Math.floor(pageCount));
  const scale = clampZoomPercent(zoomPercent) / 100;
  const stride = (spec.pageHeight + spec.pageGap) * scale;
  if (stride <= 0) return 1;
  const page = Math.floor((Math.max(0, scrollTop) + stride * 0.35) / stride) + 1;
  return Math.min(safeTotal, Math.max(1, page));
}
