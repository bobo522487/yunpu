import fs from 'node:fs';
import path from 'node:path';
import { resolveVerticalImageWidthCss } from '../extensions/ArticleImagePlus';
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
import { createArticleExtensions } from '../extensions/createArticleExtensions';

describe('articleVerticalLayout', () => {
  const expectedProseW =
    DEFAULT_ARTICLE_SHEET_SPEC.pageWidth -
    (DEFAULT_ARTICLE_SHEET_SPEC.marginLeft +
      DEFAULT_ARTICLE_SHEET_SPEC.oddExtraMarginLeft) -
    (DEFAULT_ARTICLE_SHEET_SPEC.marginRight +
      DEFAULT_ARTICLE_SHEET_SPEC.oddExtraMarginRight);
  const expectedContentH =
    DEFAULT_ARTICLE_SHEET_SPEC.pageHeight -
    (DEFAULT_ARTICLE_SHEET_SPEC.marginTop + DEFAULT_ARTICLE_SHEET_SPEC.contentMarginTop) -
    (DEFAULT_ARTICLE_SHEET_SPEC.marginBottom +
      DEFAULT_ARTICLE_SHEET_SPEC.contentMarginBottom);
  const expectedStride =
    DEFAULT_ARTICLE_SHEET_SPEC.pageHeight + DEFAULT_ARTICLE_SHEET_SPEC.pageGap;
  const expectedGap = expectedStride - expectedContentH;

  test('maintains exact 96dpi sheet stride invariant for multi-column vertical pagination', () => {
    expect(VERTICAL_PROSE_PAGE_WIDTH).toBe(497);
    expect(VERTICAL_PROSE_PAGE_WIDTH).toBe(expectedProseW);
    expect(VERTICAL_PAGE_CONTENT_HEIGHT).toBe(795);
    expect(VERTICAL_PAGE_COLUMN_GAP).toBe(329);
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
    expect(computeVerticalStageHeight(1)).toBe(DEFAULT_ARTICLE_SHEET_SPEC.pageHeight);
    expect(computeVerticalStageHeight(2)).toBe(
      DEFAULT_ARTICLE_SHEET_SPEC.pageHeight + expectedStride,
    );
    expect(computeVerticalStageHeight(3)).toBe(
      DEFAULT_ARTICLE_SHEET_SPEC.pageHeight + expectedStride * 2,
    );
  });

  test('legacy horizontal-span helpers remain consistent', () => {
    expect(computeVerticalPageCount(0)).toBe(1);
    expect(computeVerticalPageCount(expectedProseW)).toBe(1);
    expect(computeVerticalPageCount(expectedProseW + 68)).toBe(2);
    expect(computeVerticalStageWidth(1)).toBe(DEFAULT_ARTICLE_SHEET_SPEC.pageWidth);
    expect(computeVerticalPrintSliceRightOffset(1)).toBe(expectedProseW);
    expect(
      computeCurrentVerticalPageFromScroll({
        scrollLeft: expectedProseW * 2,
        scrollWidth: expectedProseW * 2 + DEFAULT_ARTICLE_SHEET_SPEC.pageWidth,
        clientWidth: DEFAULT_ARTICLE_SHEET_SPEC.pageWidth,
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

  test('resolves explicit vertical image wrapper widths (10%-90%, default 70%) so images share pages with text', () => {
    expect(resolveVerticalImageWidthCss('')).toBe(
      'calc(var(--puwen-vertical-width, 497px) * 0.7)',
    );
    expect(resolveVerticalImageWidthCss('45%')).toBe(
      'calc(var(--puwen-vertical-width, 497px) * 0.45)',
    );
    expect(resolveVerticalImageWidthCss('100%')).toBe(
      'calc(var(--puwen-vertical-width, 497px) * 0.9)',
    );
    expect(resolveVerticalImageWidthCss('5%')).toBe(
      'calc(var(--puwen-vertical-width, 497px) * 0.1)',
    );
    expect(resolveVerticalImageWidthCss('220px')).toBe(
      'min(220px, calc(var(--puwen-vertical-width, 497px) * 0.9))',
    );

    const proseCss = fs.readFileSync(
      path.resolve(__dirname, '../styles/puwen-prose.css'),
      'utf8',
    );
    expect(proseCss).toContain(
      'width: var(--puwen-img-width, calc(var(--puwen-vertical-width, 497px) * 0.7)) !important;',
    );
    expect(proseCss).toContain(
      '.article-word-prose.is-vertical .image-plus-container',
    );
  });
});
