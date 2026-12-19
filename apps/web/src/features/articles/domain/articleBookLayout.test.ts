import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookRecord } from '../../books/types';
import {
  getArticleSheetSpecKey,
  resolveActiveBookForArticle,
  resolveArticleHeaderMeta,
  resolveArticleSheetSpec,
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
    expect(spec.pageWidth).toBe(720);
    // 290 / 185 * 720 ≈ 1129
    expect(spec.pageHeight).toBe(1129);
    // 30 / 185 * 720 ≈ 117; 38 / 185 * 720 ≈ 148; 0mm foreEdge = 0
    expect(spec.frameTopPx).toBe(117);
    expect(spec.frameBottomPx).toBe(148);
    expect(spec.frameLeftPx).toBe(0);
    expect(spec.frameRightPx).toBe(117);
    expect(spec.railWidthPx).toBe(52);
    expect(spec.marginLeft).toBe(72); // 0 + 52 + 20
    expect(spec.marginRight).toBe(137); // 117 + 20
  });

  it('derives hardcover d16_210x285 margins (30/25/30/0mm) accurately', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_2',
    });
    expect(spec.pageWidth).toBe(720);
    // 285 / 210 * 720 ≈ 977
    expect(spec.pageHeight).toBe(977);
    expect(spec.frameTopPx).toBe(103);
    expect(spec.frameBottomPx).toBe(86);
    expect(spec.frameLeftPx).toBe(0);
    expect(spec.frameRightPx).toBe(103);
    expect(spec.headerStyle).toBe('style_2');
    expect(spec.railWidthPx).toBe(52);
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
    expect(tongzi.railWidthPx).toBe(34);
    expect(tongzi.marginLeft).toBe(54); // 0 + 34 + 20
    expect(tongziCenter.railWidthPx).toBe(34);
    expect(tongziCenter.headerStyle).toBe('tongzi_center');
  });

  it('keeps standard 52px side rail for classical_3', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      headerStyle: 'classical_3',
    });
    expect(spec.headerStyle).toBe('classical_3');
    expect(spec.railWidthPx).toBe(52);
    expect(spec.marginLeft).toBe(spec.frameLeftPx + 52 + 20);
  });

  it('uses borderless safe margins without header/footer strips or side rail for none', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      paperSize: 'a4_210x297',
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
      paperSize: 'a4_210x297',
      headerStyle: 'none',
      borderStyle: 'single',
    });
    expect(bordered.marginTop).toBe(bordered.frameTopPx + 14);
    expect(bordered.marginBottom).toBe(bordered.frameBottomPx + 14);
    expect(bordered.marginLeft).toBe(bordered.frameLeftPx + 18);
    expect(bordered.marginRight).toBe(bordered.frameRightPx + 18);
  });

  it('switches to borderless safe margins (22/22/26/18mm) and zero side rail for style_3', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'a4_210x297',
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
    expect(spec.marginTop).toBe(spec.frameTopPx + 30);
    expect(spec.marginBottom).toBe(spec.frameBottomPx + 26);
  });

  it('respects explicit custom pageMarginsMm overrides', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      paperSize: 'a4_210x297',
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
    expect(spec.frameLeftPx).toBe(Math.round((10 / 210) * 720));
    expect(spec.frameRightPx).toBe(Math.round((25 / 210) * 720));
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
