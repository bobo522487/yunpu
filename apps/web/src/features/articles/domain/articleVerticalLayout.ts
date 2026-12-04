import { PAGINATED_SHEET_SPEC } from '../extensions/createArticleExtensions';

/**
 * Pure geometry helpers for traditional Chinese right-to-left vertical
 * typesetting (`writing-mode: vertical-rl`) with top-to-bottom A4 sheet
 * pagination via CSS Multi-column along the vertical inline axis (ADR-0067 rev3).
 *
 * Geometry (all derived directly from PAGINATED_SHEET_SPEC):
 * - Sheet: 720 × 1020px, vertical pageGap: 28px, stride: 1048px
 * - Content width (block-size in vertical-rl): 720 - 96 - 42 = 582px
 * - Top/bottom content inset: 28 + 12 = 40px each
 * - Content height (inline-size / column-width in vertical-rl): 1020 - 40 - 40 = 940px
 * - Column gap between pages: 40 (bottom) + 28 (pageGap) + 40 (top) = 108px
 * - Invariant: column-width (940) + column-gap (108) === pageHeight (1020) + pageGap (28) === 1048px
 */
export const VERTICAL_PROSE_PAGE_WIDTH =
  PAGINATED_SHEET_SPEC.pageWidth -
  PAGINATED_SHEET_SPEC.marginLeft -
  PAGINATED_SHEET_SPEC.marginRight; // 582px

export const VERTICAL_PAGE_TOP_INSET =
  PAGINATED_SHEET_SPEC.marginTop + PAGINATED_SHEET_SPEC.contentMarginTop; // 40px

export const VERTICAL_PAGE_BOTTOM_INSET =
  PAGINATED_SHEET_SPEC.marginBottom + PAGINATED_SHEET_SPEC.contentMarginBottom; // 40px

export const VERTICAL_PAGE_CONTENT_HEIGHT =
  PAGINATED_SHEET_SPEC.pageHeight -
  VERTICAL_PAGE_TOP_INSET -
  VERTICAL_PAGE_BOTTOM_INSET; // 940px

export const VERTICAL_PAGE_COLUMN_GAP =
  VERTICAL_PAGE_BOTTOM_INSET +
  PAGINATED_SHEET_SPEC.pageGap +
  VERTICAL_PAGE_TOP_INSET; // 108px

export const VERTICAL_PAGE_STRIDE =
  PAGINATED_SHEET_SPEC.pageHeight + PAGINATED_SHEET_SPEC.pageGap; // 1048px

/** Legacy alias preserved for compatibility */
export const VERTICAL_PROSE_PAGE_HEIGHT =
  PAGINATED_SHEET_SPEC.pageHeight -
  PAGINATED_SHEET_SPEC.marginTop -
  PAGINATED_SHEET_SPEC.marginBottom; // 964px

/**
 * Computes the number of stacked top-to-bottom A4 pages occupied by a
 * `vertical-rl` multi-column editor whose columns advance vertically along
 * the inline axis (`column-width: 940px; column-gap: 108px`).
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
 * Computes the exact stage height (in unzoomed px) for `pageCount` stacked A4
 * sheets separated by `PAGINATED_SHEET_SPEC.pageGap`.
 */
export function computeVerticalStageHeight(pageCount: number): number {
  const safeCount = Math.max(1, Math.floor(pageCount));
  return (
    safeCount * PAGINATED_SHEET_SPEC.pageHeight +
    (safeCount - 1) * PAGINATED_SHEET_SPEC.pageGap
  );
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
): number {
  const safeCount = Math.max(1, Math.floor(pageCount));
  return (
    PAGINATED_SHEET_SPEC.marginLeft +
    safeCount * pageContentWidth +
    PAGINATED_SHEET_SPEC.marginRight
  );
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

  const rightContentEdge =
    rootRect.right - PAGINATED_SHEET_SPEC.marginRight * safeZoom;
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
