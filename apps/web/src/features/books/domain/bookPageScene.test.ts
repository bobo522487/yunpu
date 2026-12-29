import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import {
  buildPageRenderScene,
  resolveArticlePageLayoutMetrics,
  resolveIndexPageLayout,
} from './bookPageScene';
import { EDITOR_CSS_PX_PER_MM } from './bookTypesettingEngine';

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
      expect(scene.body.entries[0]?.pageNumberLabel).toBe('二');
      expect(scene.body.entries[0]?.verticalPageLabel).toBe('二');
      expect(scene.body.entries[0]?.showSectionPrefix).toBe(false);
    }
  });

  it('unifies TOC heading to 目录, strips [正文] prefix, and aligns horizontal/vertical page numbers without 第/页', () => {
    const tocPage: CompiledPage = {
      pageNo: 1,
      type: 'toc',
      sectionCode: 'toc',
      headerTitle: '清河张氏',
      eyebrowTitle: '目录',
      hallName: '百忍堂',
      title: '谱书总目',
      tocEntries: [
        { title: '正文', sectionLabel: '正文', level: 1, pageNo: 1 },
        { title: '姓氏源流', sectionLabel: '正文', level: 2, pageNo: 16 },
      ],
    };

    const cnBook = makeBook({
      lineageStyle: 'euler',
      tocStyle: 'horizontal',
      pageNumberStyle: 'chinese',
    });
    const cnScene = buildPageRenderScene({
      page: tocPage,
      book: cnBook,
      layout: cnBook.layoutConfig,
    });
    expect(cnScene.chrome.middleBodyText).toBe('');
    expect(cnScene.body.kind).toBe('toc');
    if (cnScene.body.kind === 'toc') {
      expect(cnScene.body.heading).toBe('目录');
      expect(cnScene.body.entries[0]?.showSectionPrefix).toBe(false);
      expect(cnScene.body.entries[0]?.pageNumberLabel).toBe('一');
      expect(cnScene.body.entries[0]?.verticalPageLabel).toBe('一');
      expect(cnScene.body.entries[1]?.pageNumberLabel).toBe('十六');
      expect(cnScene.body.entries[1]?.verticalPageLabel).toBe('十六');
    }

    const arabicBook = makeBook({
      lineageStyle: 'euler',
      tocStyle: 'vertical',
      pageNumberStyle: 'arabic',
    });
    const arabicScene = buildPageRenderScene({
      page: tocPage,
      book: arabicBook,
      layout: arabicBook.layoutConfig,
    });
    expect(arabicScene.body.kind).toBe('toc');
    if (arabicScene.body.kind === 'toc') {
      expect(arabicScene.body.heading).toBe('目录');
      expect(arabicScene.body.entries[0]?.pageNumberLabel).toBe('1');
      expect(arabicScene.body.entries[0]?.verticalPageLabel).toBe('1');
      expect(arabicScene.body.entries[1]?.pageNumberLabel).toBe('16');
      expect(arabicScene.body.entries[1]?.verticalPageLabel).toBe('16');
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

  it('routes modern_double lineage_index to stroke+pinyin groups and resolves modern_horizontal_flow / euler_vertical_grid / su_vertical_flow table scenes', () => {
    const book = makeBook({
      lineageStyle: 'euler',
      headerStyle: 'style_3',
      registerStyle: 'flow',
      registerDirection: 'horizontal',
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
      expect(tableScene.body.variant).toBe('modern_horizontal_flow');
      expect(tableScene.body.title).toBe('');
      expect(tableScene.body.genRangeLabel).toBe('');
      // ADR-0141: preserves exact entry order without in-page generation re-sorting
      expect(tableScene.body.groups.map((g) => g.generation)).toEqual([2, 1]);
      const p2 = tableScene.body.groups[0]?.entries[0];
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

  it('splits consecutive same-generation groups on branchHeader and preserves child annotations (ADR-0141)', () => {
    const book = makeBook({
      lineageStyle: 'modern_double',
      bindingStyle: 'hardcover',
      openDirection: 'left',
      photoDisplayMode: 'none',
    });
    const scene = buildPageRenderScene({
      page: {
        pageNo: 5,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '陈氏宗谱',
        eyebrowTitle: '文祥公支',
        hallName: '义门堂',
        title: '文祥公支世系表',
        lineageEntries: [
          {
            id: 'b1',
            generation: 2,
            name: '长房公',
            branchHeader: '长房 · 长房公支',
            summaryText: '',
            childrenNames: ['承嗣子'],
            childrenRefs: [
              { name: '承嗣子', sex: 'male', pageRef: 6, annotation: '出嗣二房公' },
            ],
          },
          {
            id: 'b2',
            generation: 2,
            name: '二房公',
            branchHeader: '二房 · 二房公支',
            summaryText: '',
            childrenNames: ['兼祧子'],
            childrenRefs: [
              { name: '兼祧子', sex: 'male', pageRef: 5, annotation: '兼祧，见第5页' },
            ],
          },
        ],
      },
      book,
      layout: book.layoutConfig,
    });
    expect(scene.body.kind).toBe('lineage_table');
    if (scene.body.kind === 'lineage_table') {
      expect(scene.body.groups).toHaveLength(2);
      expect(scene.body.groups[0]?.branchHeader).toBe('长房 · 长房公支');
      expect(scene.body.groups[1]?.branchHeader).toBe('二房 · 二房公支');
      expect(scene.body.groups[0]?.key).not.toBe(scene.body.groups[1]?.key);
      expect(scene.body.groups[0]?.entries[0]?.sons[0]?.annotation).toBe('出嗣二房公');
      expect(scene.body.groups[1]?.entries[0]?.sons[0]?.annotation).toBe('兼祧，见第5页');
    }
  });

  it('hides in-page titles for lineage_table, lineage_tree, and lineage_index when headerStyle !== none, and keeps them when headerStyle === none', () => {
    const pages: CompiledPage[] = [
      {
        pageNo: 5,
        type: 'lineage_index',
        sectionCode: 'lineage',
        headerTitle: '陈氏宗谱',
        eyebrowTitle: '索引',
        hallName: '义门堂',
        title: '族丁检索表',
        indexRows: [{ name: '陈箕', generation: 1, fatherName: '—', pageRef: 8 }],
      },
      {
        pageNo: 6,
        type: 'lineage_tree',
        sectionCode: 'lineage',
        headerTitle: '陈氏宗谱',
        eyebrowTitle: '陈国世系',
        hallName: '义门堂',
        title: '陈国世系 · 吊线图',
        treePersons: [{ id: '1', name: '箕', generation: 1, fatherId: null }],
      },
      {
        pageNo: 8,
        type: 'lineage_table',
        sectionCode: 'lineage',
        headerTitle: '陈氏宗谱',
        eyebrowTitle: '陈国世系',
        hallName: '义门堂',
        title: '陈国世系 · 世系表',
        lineageEntries: [
          { id: '1', name: '跃', generation: 11, summaryText: '', childrenNames: [] },
          { id: '2', name: '完', generation: 12, summaryText: '', childrenNames: [] },
        ],
      },
    ];

    const banxinBook = makeBook({ lineageStyle: 'modern_double', headerStyle: 'style_1' });
    const style3Book = makeBook({ lineageStyle: 'modern_double', headerStyle: 'style_3' });
    const classicalBook = makeBook({ lineageStyle: 'euler', headerStyle: 'style_1' });
    const noneBook = makeBook({ lineageStyle: 'modern_double', headerStyle: 'none' });

    for (const p of pages) {
      const hiddenModern = buildPageRenderScene({ page: p, book: banxinBook, layout: banxinBook.layoutConfig });
      if (hiddenModern.body.kind === 'lineage_index' || hiddenModern.body.kind === 'lineage_tree' || hiddenModern.body.kind === 'lineage_table') {
        expect(hiddenModern.body.title).toBe('');
      }
      if (hiddenModern.body.kind === 'lineage_table') {
        expect(hiddenModern.body.genRangeLabel).toBe('');
      }

      const hiddenStyle3 = buildPageRenderScene({ page: p, book: style3Book, layout: style3Book.layoutConfig });
      if (hiddenStyle3.body.kind === 'lineage_index' || hiddenStyle3.body.kind === 'lineage_tree' || hiddenStyle3.body.kind === 'lineage_table') {
        expect(hiddenStyle3.body.title).toBe('');
      }
      if (hiddenStyle3.body.kind === 'lineage_table') {
        expect(hiddenStyle3.body.genRangeLabel).toBe('');
      }

      const hiddenClassical = buildPageRenderScene({ page: p, book: classicalBook, layout: classicalBook.layoutConfig });
      if (hiddenClassical.body.kind === 'lineage_index' || hiddenClassical.body.kind === 'lineage_tree' || hiddenClassical.body.kind === 'lineage_table') {
        expect(hiddenClassical.body.title).toBe('');
      }

      const shownNone = buildPageRenderScene({ page: p, book: noneBook, layout: noneBook.layoutConfig });
      if (shownNone.body.kind === 'lineage_index' || shownNone.body.kind === 'lineage_tree' || shownNone.body.kind === 'lineage_table') {
        expect(shownNone.body.title).toBe(p.title);
      }
      if (shownNone.body.kind === 'lineage_table') {
        expect(shownNone.body.genRangeLabel).toBe('  第十一世—第十二世');
      }
    }
  });

  it('differentiates euler_vertical_grid vs su_vertical_flow vs horizontal override (ADR-0182)', () => {
    const eulerBook = makeBook({
      lineageStyle: 'euler',
      headerStyle: 'style_1',
      registerDirection: 'vertical',
    });
    const suBook = makeBook({
      lineageStyle: 'su',
      headerStyle: 'style_2',
      registerDirection: 'vertical',
    });
    const eulerHorizontalBook = makeBook({
      lineageStyle: 'euler',
      headerStyle: 'style_1',
      registerDirection: 'horizontal',
    });

    const treePage = {
      pageNo: 3,
      type: 'lineage_tree' as const,
      sectionCode: 'lineage' as const,
      headerTitle: '清河张氏',
      eyebrowTitle: '',
      hallName: '百忍堂',
      title: '世系图',
      treePersons: [{ id: 'p1', name: '张旺', generation: 1, fatherId: null }],
    };
    const tablePage = {
      pageNo: 4,
      type: 'lineage_table' as const,
      sectionCode: 'lineage' as const,
      headerTitle: '清河张氏',
      eyebrowTitle: '',
      hallName: '百忍堂',
      title: '世系表',
      lineageEntries: [
        { id: 'p1', generation: 1, name: '张旺', summaryText: '', childrenNames: [] },
      ],
    };

    const eulerTree = buildPageRenderScene({ page: treePage, book: eulerBook, layout: eulerBook.layoutConfig });
    const suTree = buildPageRenderScene({ page: treePage, book: suBook, layout: suBook.layoutConfig });
    expect(eulerTree.body.kind === 'lineage_tree' && eulerTree.body.chartGeometry).toBe('euler_grid');
    expect(suTree.body.kind === 'lineage_tree' && suTree.body.chartGeometry).toBe('su_beads');

    const eulerTable = buildPageRenderScene({ page: tablePage, book: eulerBook, layout: eulerBook.layoutConfig });
    const suTable = buildPageRenderScene({ page: tablePage, book: suBook, layout: suBook.layoutConfig });
    const eulerHorizTable = buildPageRenderScene({
      page: tablePage,
      book: eulerHorizontalBook,
      layout: eulerHorizontalBook.layoutConfig,
    });
    expect(eulerTable.body.kind === 'lineage_table' && eulerTable.body.variant).toBe('euler_vertical_grid');
    expect(suTable.body.kind === 'lineage_table' && suTable.body.variant).toBe('su_vertical_flow');
    expect(eulerHorizTable.body.kind === 'lineage_table' && eulerHorizTable.body.variant).toBe('euler_horizontal_grid');

    // Cross-preset many-to-many combination: modern preset with euler orthogonal chart & flow vertical register
    const modernCrossBook = makeBook({
      lineageStyle: 'modern_double',
      headerStyle: 'style_3',
      lineageTreeStyle: 'vertical',
      lineageTreeVariant: 'euler',
      registerStyle: 'flow',
      registerDirection: 'vertical',
    });
    const modernCrossTree = buildPageRenderScene({
      page: treePage,
      book: modernCrossBook,
      layout: modernCrossBook.layoutConfig,
    });
    const modernCrossTable = buildPageRenderScene({
      page: tablePage,
      book: modernCrossBook,
      layout: modernCrossBook.layoutConfig,
    });
    expect(
      modernCrossTree.body.kind === 'lineage_tree' &&
        modernCrossTree.body.chartGeometry,
    ).toBe('euler_grid');
    expect(
      modernCrossTable.body.kind === 'lineage_table' &&
        modernCrossTable.body.variant,
    ).toBe('su_vertical_flow');
  });

  it('precomputes ready vertical/horizontal index layouts inside LineageIndexPageScene', () => {
    const rows = [
      { name: '张一', generation: 1, fatherName: '', pageRef: 5 },
      { name: '张二', generation: 2, fatherName: '张一', pageRef: 6 },
      { name: '王三', generation: 2, fatherName: '张一', pageRef: 7 },
    ];
    const indexPage: CompiledPage = {
      pageNo: 2,
      type: 'lineage_index',
      sectionCode: 'lineage',
      headerTitle: '清河张氏',
      eyebrowTitle: '',
      hallName: '百忍堂',
      title: '检索表',
      indexRows: rows,
    };

    const verticalBook = makeBook({
      indexTableStyle: 'vertical',
      indexTableColumns: 4,
    });
    const verticalScene = buildPageRenderScene({
      page: indexPage,
      book: verticalBook,
      layout: verticalBook.layoutConfig,
    });
    expect(verticalScene.body.kind).toBe('lineage_index');
    if (verticalScene.body.kind === 'lineage_index') {
      expect(verticalScene.body.columns).toBe(4);
      expect(verticalScene.body.verticalLayout).toBeDefined();
      expect(verticalScene.body.horizontalColumns).toBeUndefined();
      const resolved = resolveIndexPageLayout(verticalScene.body, 'arabic');
      expect(resolved.verticalLayout).toBe(verticalScene.body.verticalLayout);
    }

    const horizontalBook = makeBook({
      indexTableStyle: 'horizontal',
      indexTableColumns: 3,
    });
    const horizontalScene = buildPageRenderScene({
      page: indexPage,
      book: horizontalBook,
      layout: horizontalBook.layoutConfig,
    });
    expect(horizontalScene.body.kind).toBe('lineage_index');
    if (horizontalScene.body.kind === 'lineage_index') {
      expect(horizontalScene.body.columns).toBe(3);
      expect(horizontalScene.body.horizontalColumns).toHaveLength(3);
      expect(horizontalScene.body.verticalLayout).toBeUndefined();
      const resolved = resolveIndexPageLayout(horizontalScene.body, 'arabic');
      expect(resolved.horizontalColumns).toBe(
        horizontalScene.body.horizontalColumns,
      );
    }
  });

  it('precomputes article metrics & header metrics for default Web and explicit PDF pxPerMm', () => {
    const book = makeBook();
    const articlePage: CompiledPage = {
      pageNo: 1,
      type: 'article',
      sectionCode: 'preface',
      headerTitle: '清河张氏',
      eyebrowTitle: '',
      hallName: '百忍堂',
      title: '修谱序',
      author: '张公撰',
      writingDirection: 'vertical',
      contentHtml: '<p>正文内容。</p>',
    };

    const webScene = buildPageRenderScene({
      page: articlePage,
      book,
      layout: book.layoutConfig,
    });
    const pdfScene = buildPageRenderScene({
      page: articlePage,
      book,
      layout: book.layoutConfig,
      pxPerMm: 6,
    });

    expect(webScene.body.kind).toBe('article');
    expect(pdfScene.body.kind).toBe('article');
    if (webScene.body.kind === 'article' && pdfScene.body.kind === 'article') {
      expect(webScene.body.metricsPxPerMm).toBe(EDITOR_CSS_PX_PER_MM);
      expect(webScene.body.metrics).toBeDefined();
      expect(webScene.body.headerMetrics).toBeDefined();
      expect(pdfScene.body.metricsPxPerMm).toBe(6);
      expect(pdfScene.body.metrics!.bodyFont).toBeGreaterThan(
        webScene.body.metrics!.bodyFont,
      );
      expect(pdfScene.body.headerMetrics!.headerTrailingGap).toBe(
        Math.round(pdfScene.body.metrics!.bodyFont * 0.8),
      );
      const cached = resolveArticlePageLayoutMetrics(
        pdfScene.body,
        book.layoutConfig,
        6,
      );
      expect(cached.metrics).toBe(pdfScene.body.metrics);
      expect(cached.headerMetrics).toBe(pdfScene.body.headerMetrics);
    }
  });

});

describe('ADR-0196 TOC settings (tocPageNumberStyle & tocTypography)', () => {
  it('formats TOC page numbers for arabic, chinese_circle (一〇六), and chinese_zero (一零六) and resolves typography', () => {
    const tocPage: CompiledPage = {
      pageNo: 3,
      type: 'toc',
      sectionCode: 'toc',
      headerTitle: '陈氏宗谱',
      eyebrowTitle: '目录',
      hallName: '聚兴堂',
      title: '目录',
      tocEntries: [
        { title: '卷一 宗谱源流', sectionLabel: '正文', pageNo: 106, level: 1 },
        { title: '修谱凡例', sectionLabel: '正文', pageNo: 24, level: 2 },
      ],
    };

    const circleScene = buildPageRenderScene({
      page: tocPage,
      book: makeBook(),
      layout: {
        ...makeBook().layoutConfig,
        tocPageNumberStyle: 'chinese_circle',
        tocTypography: {
          title: { fontFamily: 'kai', fontSizePt: 20 },
          chapter: { fontFamily: 'hei', fontSizePt: 14 },
          entry: { fontFamily: 'song', fontSizePt: 11 },
        },
      },
      allPages: [tocPage],
    });
    expect(circleScene.body.kind).toBe('toc');
    if (circleScene.body.kind === 'toc') {
      expect(circleScene.body.entries[0]?.pageNumberLabel).toBe('一〇六');
      expect(circleScene.body.entries[1]?.pageNumberLabel).toBe('二四');
      expect(circleScene.body.typography?.title.fontSizePt).toBe(20);
      expect(circleScene.body.typography?.chapter.fontSizePt).toBe(14);
      expect(circleScene.body.typography?.entry.fontSizePt).toBe(11);
    }

    const zeroScene = buildPageRenderScene({
      page: tocPage,
      book: makeBook(),
      layout: { ...makeBook().layoutConfig, tocPageNumberStyle: 'chinese_zero' },
      allPages: [tocPage],
    });
    if (zeroScene.body.kind === 'toc') {
      expect(zeroScene.body.entries[0]?.pageNumberLabel).toBe('一零六');
      expect(zeroScene.body.entries[1]?.pageNumberLabel).toBe('二四');
    }

    const arabicScene = buildPageRenderScene({
      page: tocPage,
      book: makeBook(),
      layout: { ...makeBook().layoutConfig, tocPageNumberStyle: 'arabic' },
      allPages: [tocPage],
    });
    if (arabicScene.body.kind === 'toc') {
      expect(arabicScene.body.entries[0]?.pageNumberLabel).toBe('106');
      expect(arabicScene.body.entries[1]?.pageNumberLabel).toBe('24');
    }
  });
});

describe('bookPageScene: TOC format & 3-level hierarchy (ADR-0216)', () => {
  it('filters hidden heading levels and resolves per-level indentMm & format flags', () => {
    const tocPage: CompiledPage = {
      pageNo: 1,
      type: 'toc',
      sectionCode: 'toc',
      headerTitle: '清河张氏',
      eyebrowTitle: '目录',
      hallName: '百忍堂',
      tocEntries: [
        { title: '第一卷', sectionLabel: '正文', level: 1, pageNo: 1 },
        { title: '姓氏源流', sectionLabel: '正文', level: 2, pageNo: 2 },
        { title: '迁徙考略', sectionLabel: '正文', level: 3, pageNo: 5 },
      ],
    };

    const book = makeBook({
      tocShowPageNumbers: false,
      tocLeaderStyle: 'dashed',
      tocLevels: {
        level1: { visible: true, indentMm: 0 },
        level2: { visible: false, indentMm: 6.3 },
        level3: { visible: true, indentMm: 16 },
      },
    });

    const scene = buildPageRenderScene({
      page: tocPage,
      book,
      layout: book.layoutConfig,
    });

    expect(scene.body.kind).toBe('toc');
    if (scene.body.kind === 'toc') {
      expect(scene.body.format?.showPageNumbers).toBe(false);
      expect(scene.body.format?.leaderStyle).toBe('dashed');
      expect(scene.body.entries.map((e) => e.title)).toEqual(['第一卷', '迁徙考略']);
      expect(scene.body.entries.map((e) => e.indentMm)).toEqual([0, 16]);
    }
  });
});
