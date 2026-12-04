import { PAGINATED_SHEET_SPEC } from '../extensions/createArticleExtensions';

/**
 * Pure geometry helpers for traditional Chinese right-to-left vertical
 * typesetting (`writing-mode: vertical-rl`) without `tiptap-pagination-plus`
 * axis conflicts (ADR-0067).
 */
export const VERTICAL_PROSE_PAGE_WIDTH =
  PAGINATED_SHEET_SPEC.pageWidth -
  PAGINATED_SHEET_SPEC.marginLeft -
  PAGINATED_SHEET_SPEC.marginRight; // 720 - 96 - 42 = 582px

export const VERTICAL_PROSE_PAGE_HEIGHT =
  PAGINATED_SHEET_SPEC.pageHeight -
  PAGINATED_SHEET_SPEC.marginTop -
  PAGINATED_SHEET_SPEC.marginBottom; // 1020 - 28 - 28 = 964px

export function computeVerticalPageCount(
  proseContentSpan: number,
  pageContentWidth = VERTICAL_PROSE_PAGE_WIDTH,
): number {
  if (!Number.isFinite(proseContentSpan) || proseContentSpan <= 0) return 1;
  // 8px tolerance avoids spurious extra blank page from subpixel rounding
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

/**
 * Computes the right-offset (in px) to slice vertical page `pageIndex` (0-based,
 * where 0 is the rightmost Page 1) inside a 582px clipped print viewport.
 */
export function computeVerticalPrintSliceRightOffset(
  pageIndex: number,
  pageContentWidth = VERTICAL_PROSE_PAGE_WIDTH,
): number {
  return Math.max(0, Math.floor(pageIndex)) * pageContentWidth;
}

/**
 * Measures the true horizontal span (in unzoomed px) occupied by vertical-rl
 * prose children from the right content edge leftward. Unlike `root.scrollWidth`,
 * this accurately shrinks back to 1 page when the user deletes text.
 */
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

/**
 * Computes the active 1-based page number while horizontally scrolling a
 * right-to-left vertical scroll stage (rightmost edge = Page 1).
 */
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
