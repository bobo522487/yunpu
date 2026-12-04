import { describe, expect, test } from 'vitest';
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
import { createArticleExtensions } from '../extensions/createArticleExtensions';

describe('articleVerticalLayout', () => {
  test('maintains exact A4 sheet stride invariant for multi-column vertical pagination', () => {
    expect(VERTICAL_PROSE_PAGE_WIDTH).toBe(582);
    expect(VERTICAL_PAGE_CONTENT_HEIGHT).toBe(940);
    expect(VERTICAL_PAGE_COLUMN_GAP).toBe(108);
    expect(VERTICAL_PAGE_CONTENT_HEIGHT + VERTICAL_PAGE_COLUMN_GAP).toBe(
      VERTICAL_PAGE_STRIDE,
    );
    expect(VERTICAL_PAGE_STRIDE).toBe(1048);
  });

  test('computes stacked vertical page count from multi-column scrollHeight accurately', () => {
    expect(computeVerticalStackedPageCount(0)).toBe(1);
    expect(computeVerticalStackedPageCount(940)).toBe(1);
    expect(computeVerticalStackedPageCount(946)).toBe(1); // subpixel tolerance
    expect(computeVerticalStackedPageCount(1988)).toBe(2); // 940 + 108 + 940
    expect(computeVerticalStackedPageCount(3036)).toBe(3); // 940*3 + 108*2
    expect(computeVerticalStackedPageCount(4084)).toBe(4);
  });

  test('computes stacked stage height for N vertical A4 sheets', () => {
    expect(computeVerticalStageHeight(1)).toBe(1020);
    expect(computeVerticalStageHeight(2)).toBe(2068);
    expect(computeVerticalStageHeight(3)).toBe(3116);
  });

  test('legacy horizontal-span helpers remain consistent', () => {
    expect(computeVerticalPageCount(0)).toBe(1);
    expect(computeVerticalPageCount(582)).toBe(1);
    expect(computeVerticalPageCount(650)).toBe(2);
    expect(computeVerticalStageWidth(1)).toBe(720);
    expect(computeVerticalPrintSliceRightOffset(1)).toBe(582);
    expect(
      computeCurrentVerticalPageFromScroll({
        scrollLeft: 1164,
        scrollWidth: 1884,
        clientWidth: 720,
        zoomPercent: 100,
        pageCount: 3,
      }),
    ).toBe(1);
  });

  test('disables PaginationPlus when withPagination is false', () => {
    const horizontalExts = createArticleExtensions({ withPagination: true });
    const verticalExts = createArticleExtensions({ withPagination: false });

    expect(horizontalExts.some((ext) => ext.name === 'PaginationPlus')).toBe(true);
    expect(verticalExts.some((ext) => ext.name === 'PaginationPlus')).toBe(false);
  });
});
