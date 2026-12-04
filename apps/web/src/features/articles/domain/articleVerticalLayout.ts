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
  proseScrollWidth: number,
  pageContentWidth = VERTICAL_PROSE_PAGE_WIDTH,
): number {
  if (!Number.isFinite(proseScrollWidth) || proseScrollWidth <= 0) return 1;
  // 8px tolerance avoids spurious extra blank page from subpixel rounding
  return Math.max(1, Math.ceil((proseScrollWidth - 8) / pageContentWidth));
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
