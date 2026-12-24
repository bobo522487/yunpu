// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import { compileBookEdition } from '../bookCompiler';
import type { BookRecord } from '../types';
import { buildFlipSpreads } from './bookFlipReaderModel';
import {
  compileTypesetSlice,
  resolveActiveBookForSlice,
} from './typesetSliceCompiler';

function makeBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-1',
    projectId: 'proj-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '陈博',
    compilationDate: '2026-12',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    editions: [],
    updatedAt: '2026-12-20T00:00:00Z',
    ...overrides,
  };
}

function makePerson(id: string, displayName: string): PersonDto {
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'chart-1',
    displayName,
    sex: 'male',
    surname: null,
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
}

function makeArticle(overrides: Partial<ArticleDocument> & { id: string; title: string }): ArticleDocument {
  return {
    projectId: 'proj-1',
    docType: 'custom',
    status: 'draft',
    privacy: 'public',
    linkedPersonIds: [],
    linkedChartIds: [],
    contentJson: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '正文内容。' }],
        },
      ],
    },
    citations: [],
    wordCount: 10,
    version: 1,
    updatedAt: '2026-12-20T00:00:00Z',
    ...overrides,
  };
}

describe('typesetSliceCompiler & ADR-0135', () => {
  it('resolves book via 4-tier fallback (referencing -> selected -> first -> synthetic)', () => {
    const bookA = makeBook({ id: 'book-a', bookName: '甲谱' });
    const bookB = makeBook({
      id: 'book-b',
      bookName: '乙谱',
      sections: {
        ...createEmptyBookSections(),
        lineage: {
          ...createEmptyBookSections().lineage,
          items: [
            {
              id: 'ln-1',
              nodeType: 'lineage',
              totalTitle: '文祥房谱系',
              eyebrowTitle: '文祥房',
              chartId: 'chart-target',
              chartName: '文祥房',
              startMemberId: 'p1',
              startMemberName: '始祖',
              descendantScope: 'all',
              indexConfig: { enabled: true, tocTitle: '检索表', inToc: true },
              diaoxianConfig: { enabled: true, tocTitle: '吊线图', inToc: true },
              shixiConfig: { enabled: true, tocTitle: '谱系表', inToc: true },
            },
          ],
        },
      },
    });

    // 1. Referencing book wins over selectedBookId
    const matched = resolveActiveBookForSlice({
      books: [bookA, bookB],
      chartId: 'chart-target',
      selectedBookId: 'book-a',
      fallback: { projectId: 'proj-1', familyName: '陈氏', hallName: '颍川堂' },
    });
    expect(matched.id).toBe('book-b');

    // 2. Falls back to selectedBookId when unreferenced
    const selected = resolveActiveBookForSlice({
      books: [bookA, bookB],
      chartId: 'chart-other',
      selectedBookId: 'book-b',
      fallback: { projectId: 'proj-1', familyName: '陈氏', hallName: '颍川堂' },
    });
    expect(selected.id).toBe('book-b');

    // 3. Falls back to synthetic default book when project has no books
    const synthetic = resolveActiveBookForSlice({
      books: [],
      chartId: 'chart-other',
      fallback: { projectId: 'proj-1', familyName: '陈氏', hallName: '颍川堂' },
    });
    expect(synthetic.bookName).toBe('陈氏族谱');
    expect(synthetic.hallName).toBe('颍川堂');
  });

  it('compiles cover slice with complete 6 front/back matter pages (cover, cover_inside, title_page, copyright, back_cover_inside, back_cover)', () => {
    const book = makeBook();
    const slice = compileTypesetSlice({
      kind: 'cover',
      book,
      resolvedHall: '颍川堂',
    });
    expect(slice.pages.map((p) => p.type)).toEqual([
      'cover',
      'cover_inside',
      'title_page',
      'copyright',
      'back_cover_inside',
      'back_cover',
    ]);
  });

  it('compiles article slice starting from page 1 regardless of book startPageNo', () => {
    const book = makeBook({
      layoutConfig: { ...DEFAULT_BOOK_LAYOUT, startPageNo: 15 },
    });
    const article: ArticleDocument = makeArticle({
      id: 'art-1',
      title: '修谱序言',
      author: '陈氏编委会',
      wordCount: 20,
    });
    const slice = compileTypesetSlice({
      kind: 'article',
      projectId: 'proj-1',
      article,
      liveHtml: '<p>先祖自明初迁居桐梓毛台，迄今已逾数百年。</p>',
      book,
      resolvedHall: '颍川堂',
    });
    expect(slice.pages.length).toBeGreaterThanOrEqual(1);
    expect(slice.pages[0]?.type).toBe('article');
    expect(slice.pages[0]?.pageNo).toBe(1);
  });

  it('drives lineage slice strictly from BookLayoutConfig showDiaoxian / showShixi / showIndexTable', () => {
    const members = [
      makePerson('p1', '陈文祥'),
      makePerson('p2', '陈长子'),
    ];
    const allEnabledBook = makeBook({
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        showDiaoxian: true,
        showShixi: true,
        showIndexTable: true,
      },
    });
    const fullSlice = compileTypesetSlice({
      kind: 'lineage',
      projectId: 'proj-1',
      chartId: 'chart-1',
      chartName: '文祥房',
      lineageTree: [],
      members,
      book: allEnabledBook,
      resolvedHall: '颍川堂',
    });
    const fullTypes = new Set(fullSlice.pages.map((p) => p.type));
    expect(fullTypes.has('lineage_index')).toBe(true);
    expect(fullTypes.has('lineage_tree')).toBe(true);
    expect(fullTypes.has('lineage_table')).toBe(true);
    expect(fullSlice.pages[0]?.pageNo).toBe(1);

    const onlyTreeBook = makeBook({
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        showDiaoxian: true,
        showShixi: false,
        showIndexTable: false,
      },
    });
    const treeOnlySlice = compileTypesetSlice({
      kind: 'lineage',
      projectId: 'proj-1',
      chartId: 'chart-1',
      chartName: '文祥房',
      lineageTree: [],
      members,
      book: onlyTreeBook,
      resolvedHall: '颍川堂',
    });
    const treeOnlyTypes = new Set(treeOnlySlice.pages.map((p) => p.type));
    expect(treeOnlyTypes.has('lineage_tree')).toBe(true);
    expect(treeOnlyTypes.has('lineage_table')).toBe(false);
    expect(treeOnlyTypes.has('lineage_index')).toBe(false);
  });

  it('inserts blank_spacer before back_cover_inside when full book interior page count is odd', () => {
    const book = makeBook({
      sections: {
        ...createEmptyBookSections(),
        body: {
          ...createEmptyBookSections().body,
          items: [
            {
              id: 'node-art-1',
              nodeType: 'article',
              sourceArticleId: 'art-1',
              sourceTitle: '源流考',
              displayTitle: '源流考',
              inToc: true,
            },
          ],
        },
      },
    });
    // front (4: cover, cover_inside, title_page, copyright) + toc (1) + article (1) = 6 (even) -> no blank_spacer
    const evenEdition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {
        'proj-1::art-1': makeArticle({ id: 'art-1', title: '源流考' }),
      },
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    expect(evenEdition.pages.length % 2).toBe(0);
    expect(evenEdition.pages.some((p) => p.type === 'blank_spacer')).toBe(false);

    // Add 1 preface article so interior = preface(1) + toc(1) + body(1) = 3 (odd) -> inserts blank_spacer!
    const oddBook = makeBook({
      sections: {
        ...book.sections,
        preface: {
          ...book.sections.preface,
          items: [
            {
              id: 'node-pre-1',
              nodeType: 'article',
              sourceArticleId: 'art-pre',
              sourceTitle: '凡例',
              displayTitle: '凡例',
              inToc: false,
            },
          ],
        },
      },
    });
    const oddEdition = compileBookEdition({
      projectId: 'proj-1',
      book: oddBook,
      articlesByKey: {
        'proj-1::art-1': makeArticle({ id: 'art-1', title: '源流考' }),
        'proj-1::art-pre': makeArticle({ id: 'art-pre', title: '凡例' }),
      },
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    expect(oddEdition.pages.length % 2).toBe(0);
    expect(oddEdition.pages.at(-3)?.type).toBe('blank_spacer');
    expect(oddEdition.pages.at(-2)?.type).toBe('back_cover_inside');
    expect(oddEdition.pages.at(-1)?.type).toBe('back_cover');
  });

  it('pairs real cover_inside spreads directly without injecting duplicate null inside-cover', () => {
    const coverSlice = compileTypesetSlice({
      kind: 'cover',
      book: makeBook(),
      resolvedHall: '颍川堂',
    });
    const spreads = buildFlipSpreads(coverSlice.pages.length, true, coverSlice.pages);
    expect(spreads).toEqual([
      { indices: [0], isCover: true },
      { indices: [1, 2] },
      { indices: [3, 4] },
      { indices: [5], isBackCover: true },
    ]);
  });
});
