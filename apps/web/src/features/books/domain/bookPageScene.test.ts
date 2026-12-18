import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { buildPageRenderScene } from './bookPageScene';

function makeBook(layoutOverrides?: Partial<BookLayoutConfig>): BookRecord {
  const layoutConfig: BookLayoutConfig = {
    ...DEFAULT_BOOK_LAYOUT,
    ...layoutOverrides,
  };
  return {
    id: 'book-scene',
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '张氏编委会',
    compilationDate: '2026-10',
    sections: createEmptyBookSections(),
    layoutConfig,
    updatedAt: '2026-12-18T00:00:00Z',
  };
}

describe('bookPageScene: buildPageRenderScene IR', () => {
  it('derives fallback TOC entries from allPages when tocEntries is empty and honors modern vs classical heading', () => {
    const book = makeBook({ lineageStyle: 'modern_double', headerStyle: 'style_1' });
    const tocPage: CompiledPage = {
      pageNo: 1,
      type: 'toc',
      sectionCode: 'toc',
      headerTitle: '清河张氏',
      eyebrowTitle: '',
      hallName: '百忍堂',
      tocEntries: [],
    };
    const articlePage: CompiledPage = {
      pageNo: 2,
      type: 'article',
      sectionCode: 'preface',
      headerTitle: '清河张氏',
      eyebrowTitle: '卷首',
      hallName: '百忍堂',
      title: '重修谱序',
      sourceNodeId: 'art-1',
    };

    const scene = buildPageRenderScene({
      page: tocPage,
      book,
      layout: book.layoutConfig,
      allPages: [tocPage, articlePage],
    });
    expect(scene.body.kind).toBe('toc');
    if (scene.body.kind === 'toc') {
      expect(scene.body.heading).toBe('目录');
      expect(scene.body.entries).toHaveLength(1);
      expect(scene.body.entries[0]?.title).toBe('重修谱序');
      expect(scene.body.entries[0]?.pageNumberLabel).toBe('第二页');
    }
  });

  it('normalizes article HTML and suppresses duplicate page heading matching leading H1', () => {
    const book = makeBook({ lineageStyle: 'euler' });
    const page: CompiledPage = {
      pageNo: 4,
      type: 'article',
      sectionCode: 'body',
      headerTitle: '清河张氏',
      eyebrowTitle: '',
      hallName: '百忍堂',
      title: '家规十则',
      author: '张德明',
      contentHtml: '<h1>家规十则</h1><p>敬宗收族。</p>',
    };

    const scene = buildPageRenderScene({
      page,
      book,
      layout: book.layoutConfig,
    });
    expect(scene.body.kind).toBe('article');
    if (scene.body.kind === 'article') {
      expect(scene.body.suppressTitle).toBe(true);
      expect(scene.body.visibleTitle).toBe('');
      expect(scene.body.visibleAuthor).toBe('');
      expect(scene.body.normalizedHtml).toContain('敬宗收族');
    }
  });

  it('routes modern_double lineage_index to stroke+pinyin groups and resolves unified modern_biography vs classical_grid table scene', () => {
    const book = makeBook({
      lineageStyle: 'euler',
      headerStyle: 'style_3',
      photoDisplayMode: 'none',
      showBiography: false,
    });
    const indexScene = buildPageRenderScene({
      page: {
        pageNo: 5,
        type: 'lineage_index',
        sectionCode: 'lineage',
        headerTitle: '清河张氏',
        eyebrowTitle: '',
        hallName: '百忍堂',
        lineageStyle: 'modern_double',
        indexRows: [
          { generation: 1, name: '张旺', fatherName: '', pageRef: 8 },
        ],
      },
      book: makeBook({ lineageStyle: 'modern_double' }),
      layout: makeBook({ lineageStyle: 'modern_double' }).layoutConfig,
    });
    expect(indexScene.body.kind).toBe('lineage_index');
    if (indexScene.body.kind === 'lineage_index') {
      expect(indexScene.body.isModernStrokeLayout).toBe(true);
      expect(indexScene.body.strokeGroups.length).toBeGreaterThan(0);
    }

    const tableScene = buildPageRenderScene({
      page: {
        pageNo: 8,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '清河张氏',
        eyebrowTitle: '',
        hallName: '百忍堂',
        title: '清河支世系表',
        lineageEntries: [
          {
            id: 'p2',
            generation: 2,
            name: '张次子',
            fatherName: '张旺',
            fatherPageRef: 7,
            rank: '次子',
            avatarUrl: 'https://example.com/a.jpg',
            spouseFallbackPrefix: '配',
            spousesText: '李氏',
            summaryText: '',
            childrenNames: ['张孙甲', '张孙女'],
            childrenRefs: [
              { name: '张孙甲', sex: 'male', pageRef: 9 },
              { name: '张孙女', sex: 'female', pageRef: 10 },
            ],
          },
          {
            id: 'p1',
            generation: 1,
            name: '张旺',
            fatherName: '',
            summaryText: '始祖张旺。\n配陈氏',
            summaryRuns: [
              { text: '始祖', bold: true },
              { text: '张旺。\n配陈氏', bold: false },
            ],
            highlightNames: ['陈氏'],
            childrenNames: ['张次子'],
          },
        ],
      },
      book,
      layout: book.layoutConfig,
    });

    expect(tableScene.body.kind).toBe('lineage_table');
    if (tableScene.body.kind === 'lineage_table') {
      expect(tableScene.body.variant).toBe('modern_biography');
      expect(tableScene.body.genRangeLabel).toBe('  第一世—第二世');
      expect(tableScene.body.groups.map((g) => g.generation)).toEqual([1, 2]);
      const p2 = tableScene.body.groups[1]?.entries[0];
      expect(p2?.avatarUrl).toBeUndefined();
      expect(p2?.spouseFallback?.names).toBe('李氏');
      expect(p2?.sonsCountLabel).toBe('子一');
      expect(p2?.daughtersCountLabel).toBe('女一');
    }

    const richBioBook = makeBook({ ...book.layoutConfig, showBiography: true });
    const richBioScene = buildPageRenderScene({
      page: {
        pageNo: 8,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '清河张氏',
        eyebrowTitle: '',
        hallName: '百忍堂',
        title: '清河支世系表',
        lineageEntries: [
          {
            id: 'p1',
            generation: 1,
            name: '张旺',
            fatherName: '',
            summaryText: '始祖张旺。\n配陈氏',
            summaryRuns: [
              { text: '始祖', bold: true },
              { text: '张旺。\n配陈氏', bold: false },
            ],
            highlightNames: ['陈氏'],
            childrenNames: ['张次子'],
          },
        ],
      },
      book: richBioBook,
      layout: richBioBook.layoutConfig,
    });
    expect(richBioScene.body.kind).toBe('lineage_table');
    if (richBioScene.body.kind === 'lineage_table') {
      expect(richBioScene.body.groups[0]?.entries[0]?.bioSpans).toEqual([
        { text: '始祖', bold: true },
        { text: '张旺。\n配', bold: false },
        { text: '陈氏', bold: true },
      ]);
    }

    const contTocScene = buildPageRenderScene({
      page: {
        pageNo: 2,
        type: 'toc',
        sectionCode: 'toc',
        headerTitle: '清河张氏',
        eyebrowTitle: '目录',
        hallName: '百忍堂',
        title: '',
        tocEntries: [],
      },
      book,
      layout: book.layoutConfig,
    });
    expect(contTocScene.body.kind).toBe('toc');
    if (contTocScene.body.kind === 'toc') {
      expect(contTocScene.body.heading).toBe('');
    }
  });
});
