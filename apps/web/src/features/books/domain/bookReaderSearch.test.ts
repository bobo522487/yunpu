import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import type { CompiledPage } from '../types';
import {
  formatBookLayoutSpecSummary,
  searchCompiledPages,
} from './bookReaderSearch';

describe('bookReaderSearch', () => {
  it('formats hardcover and thread layout specs with cm dimensions', () => {
    const hardcover = formatBookLayoutSpecSummary({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      lineageStyle: 'modern_double',
      lineageTreeGenerations: 5,
      paperSize: 'd16_210x285',
    });
    expect(hardcover.bindingLabel).toBe('硬壳精装');
    expect(hardcover.styleLabel).toBe('现代版 五世');
    expect(hardcover.dimensionsMm).toBe('210 × 285 mm');
    expect(hardcover.compactSummary).toBe('硬壳精装 现代版 五世   210 × 285 mm');

    const thread = formatBookLayoutSpecSummary({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      lineageStyle: 'euler',
      lineageTreeGenerations: 5,
      paperSize: 'thread_185x290',
    });
    expect(thread.bindingLabel).toBe('古籍线装');
    expect(thread.styleLabel).toBe('欧式 五世');
    expect(thread.dimensionsMm).toBe('185 × 290 mm');
    expect(thread.compactSummary).toBe('古籍线装 欧式 五世   185 × 290 mm');
  });

  it('searches across article html, tree persons, and lineage biographies', () => {
    const pages: CompiledPage[] = [
      {
        pageNo: 1,
        type: 'cover',
        title: '封面',
        frontMatter: {
          bookName: '桐梓毛台陈氏宗谱',
          subtitle: '全卷',
        },
      } as unknown as CompiledPage,
      {
        pageNo: 2,
        type: 'article',
        title: '重修谱序',
        contentHtml: '<p>先祖自江西迁居<strong>桐梓毛台</strong>，传世二十余代。</p>',
      } as unknown as CompiledPage,
      {
        pageNo: 3,
        type: 'lineage_table',
        banxinTitle: '陈箕支系 · 世系表',
        lineageEntries: [
          {
            id: 'p1',
            name: '陈振纲',
            generation: 3,
            summaryText: '第三世，法清之子，生卒失考，配叶氏。',
            childrenNames: ['陈肖云', '陈务云'],
          },
        ],
      } as unknown as CompiledPage,
    ];

    const hits1 = searchCompiledPages(pages, '桐梓毛台');
    expect(hits1).toHaveLength(2);
    expect(hits1[0].pageIndex).toBe(0);
    expect(hits1[1].pageIndex).toBe(1);
    expect(hits1[1].snippet.slice(hits1[1].matchStart, hits1[1].matchEnd)).toBe('桐梓毛台');

    const hits2 = searchCompiledPages(pages, '陈振纲');
    expect(hits2).toHaveLength(1);
    expect(hits2[0].pageIndex).toBe(2);
    expect(hits2[0].sectionLabel).toBe('陈箕支系 · 世系表');

    expect(searchCompiledPages(pages, '   ')).toHaveLength(0);
  });
});
