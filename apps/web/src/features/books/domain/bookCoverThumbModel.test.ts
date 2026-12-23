import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import type { BookEdition, BookRecord } from '../types';
import { buildBookCoverThumbModel } from './bookCoverThumbModel';

function makeBook(overrides: Partial<BookRecord> = {}): BookRecord {
  return {
    id: 'book-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '桐梓毛台陈氏宗谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈氏修谱委员会',
    compilationDate: '2026-12-17',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    version: 1,
    updatedAt: '2026-12-17 08:00',
    ...overrides,
  };
}

describe('buildBookCoverThumbModel', () => {
  it('初始化时使用默认 cinnabar_gold 封面模板并保留卷号等谱书专有字段', () => {
    const book = makeBook();
    const { coverPage } = buildBookCoverThumbModel({ book });

    expect(coverPage.pageTemplate).toBe('cinnabar_gold');
    expect(coverPage.frontMatter?.title).toBe('桐梓毛台陈氏宗谱');
    expect(coverPage.frontMatter?.hallName).toBe('聚兴堂');
    expect(coverPage.frontMatter?.volumeNo).toBe('卷一');
  });

  it('谱书封面模板与文字修改后立即同步到缩略图模型', () => {
    const book = makeBook({
      bookName: '陈氏重修总谱',
      volumeNo: '卷二',
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        publishingMeta: {
          junwang: '颍川郡',
          coverSubtitle: '丙午重修',
          pageTemplates: { cover: 'indigo_gold' },
        },
      },
    });
    const { coverPage } = buildBookCoverThumbModel({ book });

    expect(coverPage.pageTemplate).toBe('indigo_gold');
    expect(coverPage.frontMatter?.title).toBe('陈氏重修总谱');
    expect(coverPage.frontMatter?.junwang).toBe('颍川郡');
    expect(coverPage.frontMatter?.subtitle).toBe('二零二六年十二月');
    expect(coverPage.frontMatter?.volumeNo).toBe('卷二');
  });

  it('成谱版本优先渲染历史版本快照封面，不因当前谱书改版而篡改历史版本外观', () => {
    const currentBook = makeBook({
      bookName: '新版书名',
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        publishingMeta: { pageTemplates: { cover: 'modern' } },
      },
    });
    const edition: BookEdition = {
      id: 'ed-1',
      bookId: 'book-1',
      createdAt: '2026-12-01 10:00',
      pageCount: 12,
      memberCount: 50,
      wordCount: 3000,
      bindingStyle: 'thread',
      lineageStyle: 'euler',
      paperSize: 'k16_185x260',
      printStatus: 'none',
      publishedAt: null,
      layoutSnapshot: {
        ...DEFAULT_BOOK_LAYOUT,
        publishingMeta: { pageTemplates: { cover: 'ochre_ivory' } },
      },
      pages: [
        {
          pageNo: 1,
          type: 'cover',
          sectionCode: 'cover',
          headerTitle: '旧版定稿书名',
          eyebrowTitle: '聚兴堂',
          hallName: '聚兴堂',
          pageTemplate: 'ochre_ivory',
          frontMatter: {
            style: 'ochre_ivory',
            title: '旧版定稿书名',
            hallName: '聚兴堂',
            volumeNo: '卷一',
          },
        },
      ],
    };

    const { coverPage } = buildBookCoverThumbModel({
      book: currentBook,
      edition,
    });
    expect(coverPage.pageTemplate).toBe('ochre_ivory');
    expect(coverPage.frontMatter?.title).toBe('旧版定稿书名');
  });

  it('历史版本快照缺少封面页时基于 layoutSnapshot 回退编译封面', () => {
    const currentBook = makeBook({
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        publishingMeta: { pageTemplates: { cover: 'modern' } },
      },
    });
    const edition: BookEdition = {
      id: 'ed-2',
      bookId: 'book-1',
      createdAt: '2026-12-01 10:00',
      pageCount: 10,
      memberCount: 20,
      wordCount: 1200,
      bindingStyle: 'thread',
      lineageStyle: 'euler',
      paperSize: 'k16_185x260',
      printStatus: 'none',
      publishedAt: null,
      layoutSnapshot: {
        ...DEFAULT_BOOK_LAYOUT,
        publishingMeta: { pageTemplates: { cover: 'indigo_gold' } },
      },
      pages: [],
    };

    const { coverPage } = buildBookCoverThumbModel({
      book: currentBook,
      edition,
    });
    expect(coverPage.pageTemplate).toBe('indigo_gold');
    expect(coverPage.frontMatter?.volumeNo).toBe('卷一');
  });
});
