import { describe, expect, test } from 'vitest';
import { DEFAULT_ARTICLE_SHEET_SPEC } from './articleBookLayout';
import {
  computeCurrentVerticalPageFromScroll,
  computeVerticalPageCount,
  computeVerticalPrintSliceRightOffset,
  computeVerticalStackedPageCount,
  computeVerticalStageHeight,
  computeVerticalStageWidth,
  VERTICAL_PAGE_COLUMN_GAP,
  VERTICAL_PAGE_CONTENT_HEIGHT,
  VERTICAL_PAGE_STRIDE,
  VERTICAL_PROSE_PAGE_WIDTH,
} from './articleVerticalLayout';
import {
  createArticleExtensions,
  PAGINATED_SHEET_SPEC,
} from '../extensions/createArticleExtensions';

describe('articleVerticalLayout', () => {
  const expectedProseW =
    PAGINATED_SHEET_SPEC.pageWidth -
    PAGINATED_SHEET_SPEC.marginLeft -
    PAGINATED_SHEET_SPEC.marginRight;
  const expectedContentH =
    PAGINATED_SHEET_SPEC.pageHeight -
    (PAGINATED_SHEET_SPEC.marginTop + PAGINATED_SHEET_SPEC.contentMarginTop) -
    (PAGINATED_SHEET_SPEC.marginBottom +
      PAGINATED_SHEET_SPEC.contentMarginBottom);
  const expectedStride =
    PAGINATED_SHEET_SPEC.pageHeight + PAGINATED_SHEET_SPEC.pageGap;
  const expectedGap = expectedStride - expectedContentH;

  test('maintains exact 96dpi sheet stride invariant for multi-column vertical pagination', () => {
    expect(PAGINATED_SHEET_SPEC.pageWidth).toBe(DEFAULT_ARTICLE_SHEET_SPEC.pageWidth);
    expect(VERTICAL_PROSE_PAGE_WIDTH).toBe(expectedProseW);
    expect(VERTICAL_PAGE_CONTENT_HEIGHT).toBe(expectedContentH);
    expect(VERTICAL_PAGE_COLUMN_GAP).toBe(expectedGap);
    expect(VERTICAL_PAGE_CONTENT_HEIGHT + VERTICAL_PAGE_COLUMN_GAP).toBe(
      VERTICAL_PAGE_STRIDE,
    );
    expect(VERTICAL_PAGE_STRIDE).toBe(expectedStride);
  });

  test('computes stacked vertical page count from multi-column scrollHeight accurately', () => {
    expect(computeVerticalStackedPageCount(0)).toBe(1);
    expect(computeVerticalStackedPageCount(expectedContentH)).toBe(1);
    expect(computeVerticalStackedPageCount(expectedContentH + 6)).toBe(1); // subpixel tolerance
    expect(
      computeVerticalStackedPageCount(expectedContentH * 2 + expectedGap),
    ).toBe(2);
    expect(
      computeVerticalStackedPageCount(expectedContentH * 3 + expectedGap * 2),
    ).toBe(3);
    expect(
      computeVerticalStackedPageCount(expectedContentH * 4 + expectedGap * 3),
    ).toBe(4);
  });

  test('computes stacked stage height for N vertical sheets', () => {
    expect(computeVerticalStageHeight(1)).toBe(PAGINATED_SHEET_SPEC.pageHeight);
    expect(computeVerticalStageHeight(2)).toBe(
      PAGINATED_SHEET_SPEC.pageHeight + expectedStride,
    );
    expect(computeVerticalStageHeight(3)).toBe(
      PAGINATED_SHEET_SPEC.pageHeight + expectedStride * 2,
    );
  });

  test('legacy horizontal-span helpers remain consistent', () => {
    expect(computeVerticalPageCount(0)).toBe(1);
    expect(computeVerticalPageCount(expectedProseW)).toBe(1);
    expect(computeVerticalPageCount(expectedProseW + 68)).toBe(2);
    expect(computeVerticalStageWidth(1)).toBe(PAGINATED_SHEET_SPEC.pageWidth);
    expect(computeVerticalPrintSliceRightOffset(1)).toBe(expectedProseW);
    expect(
      computeCurrentVerticalPageFromScroll({
        scrollLeft: expectedProseW * 2,
        scrollWidth: expectedProseW * 2 + PAGINATED_SHEET_SPEC.pageWidth,
        clientWidth: PAGINATED_SHEET_SPEC.pageWidth,
        zoomPercent: 100,
        pageCount: 3,
      }),
    ).toBe(1);
  });

  test('disables PaginationPlus when withPagination is false', () => {
    const horizontalExts = createArticleExtensions({ withPagination: true });
    const verticalExts = createArticleExtensions({ withPagination: false });

    expect(horizontalExts.some((ext) => ext.name === 'PaginationPlus')).toBe(
      true,
    );
    expect(verticalExts.some((ext) => ext.name === 'PaginationPlus')).toBe(
      false,
    );
  });
});
