import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookRecord } from '../../books/types';
import { computePageContentBox } from '../../books/domain/banxinChromeModel';
import {
  EDITOR_CSS_PX_PER_MM,
  resolveNoneBorderPadPx,
} from '../../books/domain/bookTypesettingSpec';
import {
  getArticleSheetSpecKey,
  resolveActiveBookForArticle,
  resolveArticleHeaderMeta,
  resolveArticleOverlayChromeSpec,
  resolveArticlePageBanxinSide,
  resolveArticlePageFramePadding,
  resolveArticleSheetSpec,
  resolveReferencingBooksForArticle,
} from './articleBookLayout';

function makeBook(overrides: Partial<BookRecord> & { id: string }): BookRecord {
  return {
    bookName: '清河张氏宗谱',
    headerName: '清河张氏宗谱',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '',
    compilationDate: '',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    updatedAt: '2026-12-19T00:00:00Z',
    ...overrides,
  };
}

function makeBookWithArticle(
  id: string,
  articleId: string,
  overrides?: Partial<BookRecord>,
): BookRecord {
  const sections = createEmptyBookSections();
  sections.preface.items.push({
    id: `node-${articleId}`,
    nodeType: 'article',
    sourceArticleId: articleId,
    sourceTitle: '序言',
    displayTitle: '序言',
  });
  return makeBook({ id, sections, ...overrides });
}

describe('resolveArticleSheetSpec', () => {
  it('falls back to DEFAULT_BOOK_LAYOUT (thread_185x290, 30/38/30/0mm, style_1) when layout is omitted', () => {
    const spec = resolveArticleSheetSpec();
    expect(spec.paperSize).toBe('thread_185x290');
    expect(spec.bindingStyle).toBe('thread');
    expect(spec.headerStyle).toBe('style_1');
    // 96dpi physical canvas: 185mm ≈ 699px, 290mm ≈ 1096px
    expect(spec.pageWidth).toBe(699);
    expect(spec.pageHeight).toBe(1096);
    // 30mm ≈ 113px; 38mm ≈ 144px; 0mm foreEdge = 0
    expect(spec.frameTopPx).toBe(113);
    expect(spec.frameBottomPx).toBe(144);
    expect(spec.frameLeftPx).toBe(0);
    expect(spec.frameRightPx).toBe(113);
    expect(spec.railWidthPx).toBe(45); // round(699 * 0.064)
    expect(spec.marginLeft).toBe(67); // 0 + 7(inset) + 45(rail) + 15(pad)
    expect(spec.marginRight).toBe(135); // 113 + 7(inset) + 15(pad)
  });

  it('derives hardcover d16_210x285 margins (30/25/30/0mm) accurately', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_2',
    });
    // 96dpi physical canvas: 210mm ≈ 794px, 285mm ≈ 1077px
    expect(spec.pageWidth).toBe(794);
    expect(spec.pageHeight).toBe(1077);
    expect(spec.frameTopPx).toBe(113);
    expect(spec.frameBottomPx).toBe(94);
    expect(spec.frameLeftPx).toBe(0);
    expect(spec.frameRightPx).toBe(113);
    expect(spec.headerStyle).toBe('style_2');
    expect(spec.railWidthPx).toBe(51); // round(794 * 0.064)
  });

  it('uses narrower 34px split rail for tongzi and tongzi_center header styles', () => {
    const tongzi = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      headerStyle: 'tongzi',
    });
    const tongziCenter = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      headerStyle: 'tongzi_center',
    });
    expect(tongzi.railWidthPx).toBe(31); // round(699 * 0.044)
    expect(tongzi.marginLeft).toBe(53); // 0 + 7 + 31 + 15
    expect(tongziCenter.railWidthPx).toBe(31);
    expect(tongziCenter.headerStyle).toBe('tongzi_center');
  });

  it('keeps standard 52px side rail for classical_3', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      headerStyle: 'classical_3',
    });
    expect(spec.headerStyle).toBe('classical_3');
    expect(spec.railWidthPx).toBe(45);
    expect(spec.marginLeft).toBe(spec.frameLeftPx + 7 + 45 + 15);
  });

  it('uses borderless safe margins without header/footer strips or side rail for none', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      paperSize: 'd16_210x285',
      headerStyle: 'none',
      borderStyle: 'none',
    });
    expect(spec.headerStyle).toBe('none');
    expect(spec.railWidthPx).toBe(0);
    expect(spec.marginsMm).toEqual({
      topMm: 22,
      bottomMm: 22,
      spineMm: 26,
      foreEdgeMm: 18,
    });
    expect(spec.marginTop).toBe(spec.frameTopPx);
    expect(spec.marginBottom).toBe(spec.frameBottomPx);
    expect(spec.marginLeft).toBe(spec.frameLeftPx);
    expect(spec.marginRight).toBe(spec.frameRightPx);
    expect(spec.contentMarginTop).toBe(0);
    expect(spec.contentMarginBottom).toBe(0);

    const bordered = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      paperSize: 'd16_210x285',
      headerStyle: 'none',
      borderStyle: 'single',
    });
    const nonePad = resolveNoneBorderPadPx(EDITOR_CSS_PX_PER_MM);
    expect(bordered.marginTop).toBe(bordered.frameTopPx + nonePad);
    expect(bordered.marginBottom).toBe(bordered.frameBottomPx + nonePad);
    expect(bordered.marginLeft).toBe(bordered.frameLeftPx + nonePad);
    expect(bordered.marginRight).toBe(bordered.frameRightPx + nonePad);
  });

  it('switches to borderless safe margins (22/22/26/18mm) and zero side rail for style_3', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_3',
      borderStyle: 'none',
    });
    expect(spec.headerStyle).toBe('style_3');
    expect(spec.railWidthPx).toBe(0);
    expect(spec.marginsMm).toEqual({
      topMm: 22,
      bottomMm: 22,
      spineMm: 26,
      foreEdgeMm: 18,
    });
    expect(spec.frameLeftPx).toBeGreaterThan(50);
    expect(spec.frameRightPx).toBeGreaterThan(80);
    expect(spec.chromeGeometry.style3).not.toBeNull();
    expect(spec.marginTop).toBe(
      spec.frameTopPx + spec.chromeGeometry.style3!.headerStripPx,
    );
    expect(spec.marginBottom).toBe(
      spec.frameBottomPx + spec.chromeGeometry.style3!.footerStripPx,
    );
    // Exact 1:1 parity with PDF computePageContentBox at 96dpi
    const pdfBox = computePageContentBox(
      spec.pageWidth,
      spec.pageHeight,
      spec.layoutConfig,
      EDITOR_CSS_PX_PER_MM,
      'left',
    );
    expect(spec.marginLeft).toBe(pdfBox.x);
    expect(spec.marginTop).toBe(pdfBox.y);
    expect(spec.pageWidth - spec.marginLeft - spec.marginRight).toBe(pdfBox.w);
    expect(spec.pageHeight - spec.marginTop - spec.marginBottom).toBe(pdfBox.h);
  });

  it('matches computePageContentBox 1:1 across all 7 header styles at 96dpi', () => {
    const styles = [
      'style_1',
      'style_2',
      'classical_3',
      'tongzi',
      'style_3',
      'none',
    ] as const;
    for (const headerStyle of styles) {
      const layout = {
        ...DEFAULT_BOOK_LAYOUT,
        paperSize: 'd16_210x285' as const,
        headerStyle,
        borderStyle: headerStyle === 'none' ? ('none' as const) : ('double' as const),
      };
      const spec = resolveArticleSheetSpec(layout);
      const pdfBox = computePageContentBox(
        spec.pageWidth,
        spec.pageHeight,
        layout,
        EDITOR_CSS_PX_PER_MM,
        'left',
      );
      expect(spec.marginLeft).toBe(pdfBox.x);
      expect(spec.marginTop).toBe(pdfBox.y);
      expect(spec.pageWidth - spec.marginLeft - spec.marginRight).toBe(pdfBox.w);
      expect(spec.pageHeight - spec.marginTop - spec.marginBottom).toBe(pdfBox.h);
    }
  });

  it('respects explicit custom pageMarginsMm overrides', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      paperSize: 'd16_210x285',
      pageMarginsMm: {
        topMm: 20,
        bottomMm: 20,
        spineMm: 25,
        foreEdgeMm: 10,
      },
    });
    expect(spec.marginsMm).toEqual({
      topMm: 20,
      bottomMm: 20,
      spineMm: 25,
      foreEdgeMm: 10,
    });
    expect(spec.frameLeftPx).toBe(Math.round(10 * EDITOR_CSS_PX_PER_MM));
    expect(spec.frameRightPx).toBe(Math.round(25 * EDITOR_CSS_PX_PER_MM));
  });

  it('keeps getArticleSheetSpecKey stable across purely visual toggles and changes on geometry edits', () => {
    const base = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      showHallName: true,
      fishtailStyle: 'black',
    });
    const visualOnly = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      showHallName: false,
      fishtailStyle: 'white',
    });
    const geomChanged = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
    });
    expect(getArticleSheetSpecKey(base)).toBe(getArticleSheetSpecKey(visualOnly));
    expect(getArticleSheetSpecKey(base)).not.toBe(
      getArticleSheetSpecKey(geomChanged),
    );
  });
});

describe('resolveActiveBookForArticle', () => {
  it('prefers the book whose sections reference the article, breaking ties with selectedBookId', () => {
    const b1 = makeBook({ id: 'b1', bookName: '未收录本' });
    const b2 = makeBookWithArticle('b2', 'art-1', { bookName: '收录本甲' });
    const b3 = makeBookWithArticle('b3', 'art-1', { bookName: '收录本乙' });

    expect(resolveActiveBookForArticle([b1, b2, b3], 'art-1', 'b1')?.id).toBe(
      'b2',
    );
    expect(resolveActiveBookForArticle([b1, b2, b3], 'art-1', 'b3')?.id).toBe(
      'b3',
    );
  });

  it('falls back to selectedBookId, then first book, then null', () => {
    const b1 = makeBook({ id: 'b1' });
    const b2 = makeBook({ id: 'b2' });

    expect(resolveActiveBookForArticle([b1, b2], 'art-unlinked', 'b2')?.id).toBe(
      'b2',
    );
    expect(
      resolveActiveBookForArticle([b1, b2], 'art-unlinked', 'missing')?.id,
    ).toBe('b1');
    expect(resolveActiveBookForArticle([], 'art-unlinked', 'b1')).toBeNull();
  });
});

describe('resolveArticleHeaderMeta', () => {
  it('prefers book headerName / volumeNo / hallName and falls back to project info', () => {
    const book = makeBook({
      id: 'b1',
      bookName: '桐梓毛台陈氏宗谱',
      headerName: '毛台陈氏宗谱',
      volumeNo: '卷二',
      hallName: '颍川堂',
    });
    expect(
      resolveArticleHeaderMeta({
        book,
        familyName: '陈氏',
        hallName: '旧堂号',
      }),
    ).toEqual({
      bookName: '毛台陈氏宗谱',
      volumeNo: '卷二',
      hallName: '颍川堂',
    });

    expect(
      resolveArticleHeaderMeta({
        book: null,
        familyName: '陈氏',
        hallName: '颍川堂',
      }),
    ).toEqual({
      bookName: '陈氏族谱',
      volumeNo: '卷一',
      hallName: '颍川堂',
    });
  });
});

describe('resolveReferencingBooksForArticle', () => {
  it('returns only books whose catalog references the target article', () => {
    const b1 = makeBook({ id: 'b1', bookName: '线装本' });
    const b2 = makeBook({ id: 'b2', bookName: '精装本', sections: makeBookWithArticle('b2', 'art-1').sections });
    const b3 = makeBook({ id: 'b3', bookName: '珍藏本', sections: makeBookWithArticle('b3', 'art-1').sections });

    expect(
      resolveReferencingBooksForArticle([b1, b2, b3], 'art-1').map((b) => b.id),
    ).toEqual(['b2', 'b3']);
    expect(resolveReferencingBooksForArticle([b1, b2, b3], 'art-none')).toEqual([]);
  });
});

describe('alternating odd/even Banxin direction in Puwen editor', () => {
  it('alternates left/right for modern hardcover and right/left for ancient thread binding', () => {
    expect(resolveArticlePageBanxinSide(1, 'hardcover')).toBe('left');
    expect(resolveArticlePageBanxinSide(2, 'hardcover')).toBe('right');
    expect(resolveArticlePageBanxinSide(3, 'hardcover')).toBe('left');
    expect(resolveArticlePageBanxinSide(4, 'hardcover')).toBe('right');

    expect(resolveArticlePageBanxinSide(1, 'thread')).toBe('right');
    expect(resolveArticlePageBanxinSide(2, 'thread')).toBe('left');
    expect(resolveArticlePageBanxinSide(3, 'thread')).toBe('right');
  });

  it('preserves exact frame width and collision-free text column across alternating left/right pages', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_1',
    });
    const leftPad = resolveArticlePageFramePadding(spec, 'left');
    const rightPad = resolveArticlePageFramePadding(spec, 'right');

    const leftFrameWidth = spec.pageWidth - leftPad.left - leftPad.right;
    const rightFrameWidth = spec.pageWidth - rightPad.left - rightPad.right;
    expect(rightFrameWidth).toBe(leftFrameWidth);

    const innerOffset =
      spec.chromeGeometry.innerInsetPx + spec.chromeGeometry.contentPadPx;
    expect(rightPad.left + innerOffset).toBe(spec.marginLeft);
    expect(rightPad.right + innerOffset + spec.railWidthPx).toBe(spec.marginRight);
  });

  it('produces alternating railOnLeft in resolveArticleOverlayChromeSpec for consecutive pages', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_1',
    });
    const page1 = resolveArticleOverlayChromeSpec({
      pageNo: 1,
      bookName: '桐梓毛台陈氏宗谱',
      volumeNo: '卷首',
      articleTitle: '凡例',
      hallName: '聚兴堂',
      spec,
    });
    const page2 = resolveArticleOverlayChromeSpec({
      pageNo: 2,
      bookName: '桐梓毛台陈氏宗谱',
      volumeNo: '卷首',
      articleTitle: '凡例',
      hallName: '聚兴堂',
      spec,
    });
    expect(page1.railOnLeft).toBe(true);
    expect(page2.railOnLeft).toBe(false);
  });
});
