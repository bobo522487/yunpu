import { describe, expect, test } from 'vitest';
import {
  computeCurrentVerticalPageFromScroll,
  computeVerticalPageCount,
  computeVerticalPrintSliceRightOffset,
  computeVerticalStageWidth,
  VERTICAL_PROSE_PAGE_WIDTH,
} from './articleVerticalLayout';
import { createArticleExtensions } from '../extensions/createArticleExtensions';

describe('articleVerticalLayout', () => {
  test('computes vertical page count and total stage width cleanly', () => {
    expect(VERTICAL_PROSE_PAGE_WIDTH).toBe(582);
    expect(computeVerticalPageCount(0)).toBe(1);
    expect(computeVerticalPageCount(582)).toBe(1);
    expect(computeVerticalPageCount(588)).toBe(1); // subpixel tolerance
    expect(computeVerticalPageCount(650)).toBe(2);
    expect(computeVerticalPageCount(1200)).toBe(3);

    expect(computeVerticalStageWidth(1)).toBe(720);
    expect(computeVerticalStageWidth(2)).toBe(96 + 2 * 582 + 42);
  });

  test('computes right-to-left print slice offsets for A4 vertical sheets', () => {
    expect(computeVerticalPrintSliceRightOffset(0)).toBe(0);
    expect(computeVerticalPrintSliceRightOffset(1)).toBe(582);
    expect(computeVerticalPrintSliceRightOffset(2)).toBe(1164);
  });

  test('computes active vertical page from right-to-left horizontal scroll position', () => {
    // 3 pages -> stageWidth = 1884, clientWidth = 720 -> maxScroll = 1164
    expect(
      computeCurrentVerticalPageFromScroll({
        scrollLeft: 1164,
        scrollWidth: 1884,
        clientWidth: 720,
        zoomPercent: 100,
        pageCount: 3,
      }),
    ).toBe(1);

    expect(
      computeCurrentVerticalPageFromScroll({
        scrollLeft: 582,
        scrollWidth: 1884,
        clientWidth: 720,
        zoomPercent: 100,
        pageCount: 3,
      }),
    ).toBe(2);

    expect(
      computeCurrentVerticalPageFromScroll({
        scrollLeft: 0,
        scrollWidth: 1884,
        clientWidth: 720,
        zoomPercent: 100,
        pageCount: 3,
      }),
    ).toBe(3);
  });

  test('disables PaginationPlus when withPagination is false (vertical mode)', () => {
    const horizontalExts = createArticleExtensions({ withPagination: true });
    const verticalExts = createArticleExtensions({ withPagination: false });

    expect(horizontalExts.some((ext) => ext.name === 'PaginationPlus')).toBe(true);
    expect(verticalExts.some((ext) => ext.name === 'PaginationPlus')).toBe(false);
  });
});
