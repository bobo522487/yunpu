import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import type { BookRecord } from '../types';
import {
  resolveActiveBook,
  resolveBookHeaderMeta,
  resolveDefaultBookName,
  resolveReferencingBooks,
} from './bookResolution';

function makeBook(
  id: string,
  overrides: Partial<BookRecord> = {},
): BookRecord {
  return {
    id,
    projectId: 'proj-1',
    bookName: `谱书-${id}`,
    headerName: '',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '',
    compilationDate: '',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    editions: [],
    updatedAt: '2026-12-20T00:00:00.000Z',
    ...overrides,
  };
}

function withArticleLeaf(book: BookRecord, articleId: string): BookRecord {
  return {
    ...book,
    sections: {
      ...book.sections,
      body: {
        ...book.sections.body,
        items: [
          ...book.sections.body.items,
          {
            id: `node-${articleId}`,
            nodeType: 'article',
            sourceArticleId: articleId,
            sourceTitle: '序言',
            displayTitle: '序言',
          },
        ],
      },
    },
  };
}

function withLineageLeaf(book: BookRecord, chartId: string): BookRecord {
  return {
    ...book,
    sections: {
      ...book.sections,
      lineage: {
        ...book.sections.lineage,
        items: [
          ...book.sections.lineage.items,
          {
            id: `node-${chartId}`,
            nodeType: 'lineage',
            totalTitle: '主脉世系',
            eyebrowTitle: '主脉',
            chartId,
            chartName: '主脉',
            startMemberId: 'p1',
            startMemberName: '始祖',
            descendantScope: 'all',
            indexConfig: { enabled: true, tocTitle: '检索表', inToc: true },
            diaoxianConfig: { enabled: true, tocTitle: '吊线图', inToc: true },
            shixiConfig: { enabled: true, tocTitle: '世系表', inToc: true },
          },
        ],
      },
    },
  };
}

describe('bookResolution', () => {
  it('follows the 4-tier priority for articleId, chartId, selectedBookId, and first book', () => {
    const b1 = makeBook('b1');
    const b2 = withArticleLeaf(makeBook('b2'), 'art-1');
    const b3 = withArticleLeaf(withLineageLeaf(makeBook('b3'), 'chart-1'), 'art-1');

    // Tier 1: referencing articleId (prefers selectedBookId among matches)
    expect(
      resolveActiveBook({ books: [b1, b2, b3], articleId: 'art-1', selectedBookId: 'b3' })?.id,
    ).toBe('b3');
    expect(
      resolveActiveBook({ books: [b1, b2, b3], articleId: 'art-1', selectedBookId: 'b1' })?.id,
    ).toBe('b2');

    // Tier 2: referencing chartId
    expect(
      resolveActiveBook({ books: [b1, b2, b3], chartId: 'chart-1', selectedBookId: 'b1' })?.id,
    ).toBe('b3');

    // Tier 3: selectedBookId when nothing references the target
    expect(
      resolveActiveBook({ books: [b1, b2, b3], articleId: 'art-none', selectedBookId: 'b2' })?.id,
    ).toBe('b2');

    // Tier 4: first book or null
    expect(
      resolveActiveBook({ books: [b1, b2], articleId: 'art-none', selectedBookId: 'missing' })?.id,
    ).toBe('b1');
    expect(resolveActiveBook({ books: [], articleId: 'art-1' })).toBeNull();
  });

  it('lists all referencing books for an article or lineage chart', () => {
    const b1 = withArticleLeaf(makeBook('b1'), 'art-1');
    const b2 = makeBook('b2');
    const b3 = withLineageLeaf(makeBook('b3'), 'chart-1');

    expect(resolveReferencingBooks([b1, b2, b3], { articleId: 'art-1' }).map((b) => b.id)).toEqual([
      'b1',
    ]);
    expect(resolveReferencingBooks([b1, b2, b3], { chartId: 'chart-1' }).map((b) => b.id)).toEqual([
      'b3',
    ]);
  });

  it('derives default book names and header metadata fallbacks consistently', () => {
    expect(resolveDefaultBookName('清河张氏')).toBe('清河张氏族谱');
    expect(resolveDefaultBookName('桐梓毛台陈氏宗谱')).toBe('桐梓毛台陈氏宗谱');
    expect(resolveDefaultBookName('   ')).toBe('家族族谱');
    expect(resolveDefaultBookName(undefined)).toBe('家族族谱');

    expect(
      resolveBookHeaderMeta({
        book: makeBook('b1', { headerName: '张氏简谱', volumeNo: '卷三', hallName: '清河堂' }),
        familyName: '张氏',
      }),
    ).toEqual({
      bookName: '张氏简谱',
      volumeNo: '卷三',
      hallName: '清河堂',
    });

    expect(
      resolveBookHeaderMeta({
        familyName: '毛台陈氏',
        hallName: '颍川堂',
      }),
    ).toEqual({
      bookName: '毛台陈氏族谱',
      volumeNo: '卷一',
      hallName: '颍川堂',
    });
  });
});
