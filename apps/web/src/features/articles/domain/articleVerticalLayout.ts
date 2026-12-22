import {
  DEFAULT_ARTICLE_SHEET_SPEC,
  type PaginatedSheetDimensions,
} from './articleBookLayout';

export interface VerticalLayoutMetrics {
  prosePageWidth: number;
  topInset: number;
  bottomInset: number;
  contentHeight: number;
  columnGap: number;
  stride: number;
}

/**
 * Derives vertical-rl CSS Multi-column metrics from any PaginatedSheetDimensions
 * using the true single-page physical content width (`pageWidth - oddLeft - oddRight`)
 * so vertical pagination stays 1:1 aligned with Preview and PDF (ADR-0134 Rev 3).
 */
export function computeVerticalLayoutMetrics(
  spec: PaginatedSheetDimensions = DEFAULT_ARTICLE_SHEET_SPEC,
): VerticalLayoutMetrics {
  const oddLeft = spec.marginLeft + (spec.oddExtraMarginLeft ?? 0);
  const oddRight = spec.marginRight + (spec.oddExtraMarginRight ?? 0);
  const prosePageWidth = Math.max(180, spec.pageWidth - oddLeft - oddRight);
  const topInset = spec.marginTop + spec.contentMarginTop;
  const bottomInset = spec.marginBottom + spec.contentMarginBottom;
  const contentHeight = Math.max(240, spec.pageHeight - topInset - bottomInset);
  const columnGap = bottomInset + spec.pageGap + topInset;
  const stride = spec.pageHeight + spec.pageGap;
  return {
    prosePageWidth,
    topInset,
    bottomInset,
    contentHeight,
    columnGap,
    stride,
  };
}

const DEFAULT_VERTICAL_METRICS = computeVerticalLayoutMetrics(
  DEFAULT_ARTICLE_SHEET_SPEC,
);

/**
 * Pure geometry helpers for traditional Chinese right-to-left vertical
 * typesetting (`writing-mode: vertical-rl`) with top-to-bottom sheet
 * pagination via CSS Multi-column along the vertical inline axis (ADR-0067 rev3).
 */
export const VERTICAL_PROSE_PAGE_WIDTH = DEFAULT_VERTICAL_METRICS.prosePageWidth;

export const VERTICAL_PAGE_TOP_INSET = DEFAULT_VERTICAL_METRICS.topInset;

export const VERTICAL_PAGE_BOTTOM_INSET = DEFAULT_VERTICAL_METRICS.bottomInset;

export const VERTICAL_PAGE_CONTENT_HEIGHT = DEFAULT_VERTICAL_METRICS.contentHeight;

export const VERTICAL_PAGE_COLUMN_GAP = DEFAULT_VERTICAL_METRICS.columnGap;

export const VERTICAL_PAGE_STRIDE = DEFAULT_VERTICAL_METRICS.stride;

/** Legacy alias preserved for compatibility */
export const VERTICAL_PROSE_PAGE_HEIGHT =
  DEFAULT_ARTICLE_SHEET_SPEC.pageHeight -
  DEFAULT_ARTICLE_SHEET_SPEC.marginTop -
  DEFAULT_ARTICLE_SHEET_SPEC.marginBottom;

/**
 * Computes the number of stacked top-to-bottom pages occupied by a
 * `vertical-rl` multi-column editor whose columns advance vertically along
 * the inline axis.
 */
export function computeVerticalStackedPageCount(
  editorScrollHeight: number,
  contentHeight = VERTICAL_PAGE_CONTENT_HEIGHT,
  columnGap = VERTICAL_PAGE_COLUMN_GAP,
): number {
  if (!Number.isFinite(editorScrollHeight) || editorScrollHeight <= contentHeight + 8) {
    return 1;
  }
  const stride = contentHeight + columnGap;
  if (stride <= 0) return 1;
  return Math.max(1, Math.ceil((editorScrollHeight + columnGap - 8) / stride));
}

/**
 * Computes the exact stage height (in unzoomed px) for `pageCount` stacked
 * sheets separated by `spec.pageGap`.
 */
export function computeVerticalStageHeight(
  pageCount: number,
  spec: Pick<PaginatedSheetDimensions, 'pageHeight' | 'pageGap'> = DEFAULT_ARTICLE_SHEET_SPEC,
): number {
  const safeCount = Math.max(1, Math.floor(pageCount));
  return safeCount * spec.pageHeight + (safeCount - 1) * spec.pageGap;
}

export function computeVerticalPageCount(
  proseContentSpan: number,
  pageContentWidth = VERTICAL_PROSE_PAGE_WIDTH,
): number {
  if (!Number.isFinite(proseContentSpan) || proseContentSpan <= 0) return 1;
  return Math.max(1, Math.ceil((proseContentSpan - 8) / pageContentWidth));
}

export function computeVerticalStageWidth(
  pageCount: number,
  pageContentWidth = VERTICAL_PROSE_PAGE_WIDTH,
  spec: Pick<
    PaginatedSheetDimensions,
    'marginLeft' | 'marginRight' | 'oddExtraMarginLeft' | 'oddExtraMarginRight'
  > = DEFAULT_ARTICLE_SHEET_SPEC,
): number {
  const safeCount = Math.max(1, Math.floor(pageCount));
  const left = spec.marginLeft + (spec.oddExtraMarginLeft ?? 0);
  const right = spec.marginRight + (spec.oddExtraMarginRight ?? 0);
  return left + safeCount * pageContentWidth + right;
}

export function computeVerticalPrintSliceRightOffset(
  pageIndex: number,
  pageContentWidth = VERTICAL_PROSE_PAGE_WIDTH,
): number {
  return Math.max(0, Math.floor(pageIndex)) * pageContentWidth;
}

export function measureVerticalContentSpan(
  root: HTMLElement,
  zoom = 1,
): number {
  const safeZoom = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  const rootRect = root.getBoundingClientRect();
  if (rootRect.width <= 0) return 0;

  const oddRight =
    DEFAULT_ARTICLE_SHEET_SPEC.marginRight +
    DEFAULT_ARTICLE_SHEET_SPEC.oddExtraMarginRight;
  const rightContentEdge = rootRect.right - oddRight * safeZoom;
  let minChildLeft = rightContentEdge;

  for (const child of Array.from(root.children)) {
    const r = child.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) {
      if (r.left < minChildLeft) {
        minChildLeft = r.left;
      }
    }
  }

  return Math.max(0, (rightContentEdge - minChildLeft) / safeZoom);
}

export function computeCurrentVerticalPageFromScroll(params: {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  zoomPercent: number;
  pageCount: number;
  pageContentWidth?: number;
}): number {
  const {
    scrollLeft,
    scrollWidth,
    clientWidth,
    zoomPercent,
    pageCount,
    pageContentWidth = VERTICAL_PROSE_PAGE_WIDTH,
  } = params;
  const safeTotal = Math.max(1, Math.floor(pageCount));
  if (safeTotal === 1) return 1;
  const maxScroll = Math.max(0, scrollWidth - clientWidth);
  if (maxScroll <= 0) return 1;

  const distanceFromRight = Math.max(0, maxScroll - Math.max(0, scrollLeft));
  const scaledPageWidth = pageContentWidth * (Math.max(25, zoomPercent) / 100);
  if (scaledPageWidth <= 0) return 1;

  const page =
    Math.floor((distanceFromRight + scaledPageWidth * 0.35) / scaledPageWidth) + 1;
  return Math.min(safeTotal, Math.max(1, page));
}
