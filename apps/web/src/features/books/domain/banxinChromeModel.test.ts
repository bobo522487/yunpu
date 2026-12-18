import { describe, expect, it } from 'vitest';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { resolvePageChromeSpec } from './banxinChromeModel';

const BOOK: BookRecord = {
  id: 'b1',
  projectId: 'p1',
  bookName: '毛台陈氏宗谱',
  headerName: '陈氏宗谱',
  volumeNo: '卷一',
  hallName: '颍川堂',
} as BookRecord;

const MODERN_LAYOUT: BookLayoutConfig = {
  paperSize: 'k16_185x260',
  bindingStyle: 'hardcover',
  lineageStyle: 'modern_double',
  fontFamily: 'song',
  density: 'standard',
  pageNumberStyle: 'arabic',
  headerStyle: 'style_1',
  borderStyle: 'double',
  fishtailStyle: 'black',
  showHeaderName: true,
  showHallName: true,
};

const ARTICLE_PAGE: CompiledPage = {
  pageNo: 7,
  type: 'article',
  sectionCode: 'body',
  headerTitle: '陈氏宗谱',
  hallName: '颍川堂',
  title: '源流考',
  eyebrowTitle: '卷首',
  banxinTitle: '源流考',
};

describe('banxinChromeModel', () => {
  it('resolves modern spread left-macro vs right-detail navigation (ADR-0114)', () => {
    const left = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: MODERN_LAYOUT,
      banxinSide: 'left',
    });
    expect(left.variant).toBe('modern_banxin');
    expect(left.railOnLeft).toBe(true);
    expect(left.middleVolumeNo).toBe('卷一');
    expect(left.middleBodyText).toBe('卷首');
    expect(left.pageCode).toBe('7');
    expect(left.headerNameText).toBe('陈氏宗谱');
    expect(left.hallNameText).toBe('颍川堂');

    const right = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: MODERN_LAYOUT,
      banxinSide: 'right',
    });
    expect(right.railOnLeft).toBe(false);
    expect(right.middleVolumeNo).toBe('');
    expect(right.middleBodyText).toBe('源流考');
  });

  it('resolves classical single-rail and borderless style_3 specs cleanly', () => {
    const classical = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: {
        ...MODERN_LAYOUT,
        bindingStyle: 'thread',
        lineageStyle: 'euler',
        headerStyle: 'style_2',
        pageNumberStyle: 'chinese',
        showHallName: false,
      },
      banxinSide: 'left',
    });
    expect(classical.variant).toBe('classical_banxin');
    expect(classical.isWhiteFishtail).toBe(true);
    expect(classical.hallNameText).toBe('');
    expect(classical.pageCode).toBe('〇〇七');
    expect(classical.middleCombinedText).toBe('卷一 · 卷首 · 源流考');

    const borderless = resolvePageChromeSpec({
      page: ARTICLE_PAGE,
      book: BOOK,
      layout: { ...MODERN_LAYOUT, headerStyle: 'style_3' },
      banxinSide: 'left',
    });
    expect(borderless.variant).toBe('borderless_header');
    expect(borderless.pageNumberLabel).toBe('第 7 页');
  });
});
