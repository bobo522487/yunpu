import { PAGINATED_SHEET_SPEC } from '../extensions/createArticleExtensions';

export type ZoomFitMode = 'custom' | 'page-width' | 'text-width' | 'whole-page';

export const MIN_ZOOM_PERCENT = 25;
export const MAX_ZOOM_PERCENT = 200;
export const ZOOM_STEP_PERCENT = 10;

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
  if (!Number.isFinite(value)) return 100;
  return Math.min(MAX_ZOOM_PERCENT, Math.max(MIN_ZOOM_PERCENT, Math.round(value)));
}

export function computeFitZoomPercent(
  mode: Exclude<ZoomFitMode, 'custom'>,
  viewport: ZoomViewportSize,
  spec: ZoomSheetSpec = PAGINATED_SHEET_SPEC,
): number {
  const usableWidth = Math.max(240, viewport.width - 64);
  const usableHeight = Math.max(240, viewport.height - 56);

  if (mode === 'page-width') {
    return clampZoomPercent((usableWidth / spec.pageWidth) * 100);
  }

  if (mode === 'text-width') {
    const textWidth = Math.max(200, spec.pageWidth - spec.marginLeft - spec.marginRight);
    return clampZoomPercent((usableWidth / textWidth) * 100);
  }

  // whole-page
  const widthRatio = usableWidth / spec.pageWidth;
  const heightRatio = usableHeight / spec.pageHeight;
  return clampZoomPercent(Math.min(widthRatio, heightRatio) * 100);
}

export function computeCurrentPageFromScroll(
  scrollTop: number,
  zoomPercent: number,
  pageCount: number,
  spec: Pick<ZoomSheetSpec, 'pageHeight' | 'pageGap'> = PAGINATED_SHEET_SPEC,
): number {
  const safeTotal = Math.max(1, Math.floor(pageCount));
  const scale = clampZoomPercent(zoomPercent) / 100;
  const stride = (spec.pageHeight + spec.pageGap) * scale;
  if (stride <= 0) return 1;
  const page = Math.floor((Math.max(0, scrollTop) + stride * 0.35) / stride) + 1;
  return Math.min(safeTotal, Math.max(1, page));
}
