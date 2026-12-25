import { describe, expect, it } from 'vitest';
import {
  derivePageBanxinNavTitle,
  formatBanxinMiddleParts,
  formatCatalogPageRange,
  formatBanxinPageNumber,
  formatBanxinText,
  formatGenerationRangeText,
} from './bookFormat';

describe('bookFormat Banxin helpers', () => {
  it('formats 3-digit traditional Chinese Banxin page numbers', () => {
    expect(formatBanxinPageNumber(1)).toBe('〇〇一');
    expect(formatBanxinPageNumber(9)).toBe('〇〇九');
    expect(formatBanxinPageNumber(12)).toBe('〇一二');
    expect(formatBanxinPageNumber(108)).toBe('一〇八');
  });

  it('builds canonical Banxin string like 张氏族谱卷一〇〇一百忍堂', () => {
    expect(
      formatBanxinText({
        bookName: '张氏族谱',
        volumeNo: '卷一',
        pageNo: 1,
        hallName: '百忍堂',
        showHeaderName: true,
        showHallName: true,
        pageNumberStyle: 'chinese',
      }),
    ).toBe('张氏族谱卷一〇〇一百忍堂');

    expect(
      formatBanxinText({
        bookName: '张氏族谱',
        volumeNo: '卷一',
        pageNo: 12,
        hallName: '百忍堂',
        showHeaderName: false,
        showHallName: true,
        pageNumberStyle: 'arabic',
      }),
    ).toBe('012百忍堂');
  });

  it('derives fine-grained right-page navigation titles by page type (ADR-0114)', () => {
    expect(formatGenerationRangeText([7])).toBe('第七世');
    expect(formatGenerationRangeText([1, 2, 9])).toBe('一至九世');

    expect(
      derivePageBanxinNavTitle({
        type: 'article',
        banxinTitle: '清河张氏云岭支系谱序',
        title: '',
      }),
    ).toBe('清河张氏云岭支系谱序');

    expect(
      derivePageBanxinNavTitle({
        type: 'lineage_tree',
        banxinTitle: '陈氏源流世系',
        treePersons: [
          { id: '1', name: '箕', generation: 1, fatherId: null },
          { id: '9', name: '昌', generation: 9, fatherId: '8' },
        ],
      }),
    ).toBe('陈氏源流世系·一至九世');

    expect(
      derivePageBanxinNavTitle({
        type: 'lineage_table',
        banxinTitle: '陈氏源流世系',
        lineageEntries: [
          {
            id: '7',
            name: '荣祥',
            generation: 7,
            summaryText: '',
            childrenNames: [],
          },
        ],
      }),
    ).toBe('陈氏源流世系·第七世');

    expect(
      derivePageBanxinNavTitle({
        type: 'lineage_index',
        indexRows: [
          { name: '王启元', generation: 5, fatherName: '肖云', pageRef: 6 },
          { name: '陈箕', generation: 1, fatherName: '—', pageRef: 6 },
        ],
      }),
    ).toBe('索引·四画至七画');

    expect(derivePageBanxinNavTitle({ type: 'toc' })).toBe('');
  });

  it('formats catalog page ranges following pageNumberStyle without P. or 第/页 (ADR-0184)', () => {
    expect(formatCatalogPageRange(undefined, 'chinese')).toBe('');
    expect(formatCatalogPageRange({ start: 1, end: 1 }, 'chinese')).toBe('一');
    expect(formatCatalogPageRange({ start: 1, end: 3 }, 'chinese')).toBe('一-三');
    expect(formatCatalogPageRange({ start: 10, end: 16 }, 'chinese')).toBe('十-十六');
    expect(formatCatalogPageRange({ start: 1, end: 1 }, 'arabic')).toBe('1');
    expect(formatCatalogPageRange({ start: 1, end: 3 }, 'arabic')).toBe('1-3');
  });

  it('formats Banxin middle parts using left-macro / right-detail and single-page rules', () => {
    // Spread left page: bold volumeNo + top-level chapter name
    expect(
      formatBanxinMiddleParts({
        railOnLeft: true,
        mode: 'spread',
        volumeNo: '卷一',
        chapterTitle: '世系',
        rightNavTitle: '陈氏源流世系·一至九世',
      }),
    ).toEqual({
      volumeNo: '卷一',
      bodyText: '世系',
    });

    // Spread left page on lineage pages (alwaysShowDetail): bold volumeNo + fine-grained location
    expect(
      formatBanxinMiddleParts({
        railOnLeft: true,
        mode: 'spread',
        volumeNo: '卷一',
        chapterTitle: '陈国世系',
        rightNavTitle: '陈国世系·十一至十四世',
        alwaysShowDetail: true,
      }),
    ).toEqual({
      volumeNo: '卷一',
      bodyText: '陈国世系·十一至十四世',
    });

    // Spread right page: fine-grained page locator (no static subtitle)
    expect(
      formatBanxinMiddleParts({
        railOnLeft: false,
        mode: 'spread',
        volumeNo: '卷一',
        chapterTitle: '世系',
        rightNavTitle: '陈氏源流世系·一至九世',
      }),
    ).toEqual({
      volumeNo: '',
      bodyText: '陈氏源流世系·一至九世',
    });

    // Single-side / classical mode: bold volumeNo + deduplicated chapter · detail
    expect(
      formatBanxinMiddleParts({
        railOnLeft: true,
        mode: 'single',
        volumeNo: '卷上',
        chapterTitle: '凡例',
        rightNavTitle: '凡例',
      }),
    ).toEqual({
      volumeNo: '卷上',
      bodyText: '凡例',
    });
  });
});
