// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { compileBookEdition } from '../bookCompiler';
import {
  createEmptyBookSections as createEmptySections,
  DEFAULT_BOOK_LAYOUT,
} from '@yunpu/shared';
import type { BookRecord, CatalogChapterNode } from '../types';
import { auditBookArticles } from './bookArticleAudit';
import {
  ACTIVE_CATALOG_SECTION_CODES,
  applyBookCatalogCommand,
  collectReferencedArticleIds,
  findArticleNodeById,
  getSectionItems,
  normalizeBookCatalogSections,
  resolveCatalogDropCommand,
  SECTION_META,
} from './bookCatalog';

function makeBook(): BookRecord {
  return {
    id: 'book-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026-12-05',
    sections: createEmptySections(),
    layoutConfig: {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        junwang: '颍川郡',
        editionRound: '续修',
        editorialBoard: '主编：陈明',
      },
    },
    updatedAt: '2026-12-05T00:00:00Z',
  };
}

describe('bookCatalog deep module', () => {
  it('initializes canonical 4-section skeleton with exact titles and hints', () => {
    const sections = createEmptySections();
    expect(ACTIVE_CATALOG_SECTION_CODES).toEqual([
      'preface',
      'body',
      'lineage',
      'appendix',
    ]);
    expect(sections.volumes?.map((v) => ({ id: v.id, title: v.title }))).toEqual([
      { id: 'preface', title: '卷首' },
      { id: 'body', title: '正文' },
      { id: 'lineage', title: '谱系' },
      { id: 'appendix', title: '附录' },
    ]);
    expect(SECTION_META.preface.tips).toBe('显示在目录之前的内容');
    expect(SECTION_META.body.tips).toBe('建议放源流、字辈、碑文等');
    expect(SECTION_META.lineage.tips).toBe('族丁检索表、吊线图、谱系表');
    expect(SECTION_META.appendix.tips).toBe('');
  });

  it('preserves lineage items inside the canonical lineage section', () => {
    const sections = createEmptySections();
    sections.lineage.items = [
      {
        id: 'lin-1',
        nodeType: 'lineage',
        chartId: 'chart-1',
        chartName: '陈氏总谱',
        startMemberId: 'p1',
        startMemberName: '陈始祖',
        descendantScope: 'all',
        totalTitle: '陈始祖支系',
        eyebrowTitle: '陈始祖支系',
        indexConfig: { enabled: true, inToc: true, tocTitle: '检索表' },
        diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
        shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
      },
    ];

    const normalized = normalizeBookCatalogSections(sections);
    expect(normalized.lineage.items).toHaveLength(1);
    expect(normalized.lineage.items[0].id).toBe('lin-1');
    expect(normalized.body.items).toHaveLength(0);
    expect(getSectionItems(sections, 'lineage')).toHaveLength(1);
  });

  it('handles folder-as-chapter, cross-section reorder, queries, and non-empty chapter removal guard', () => {
    let sections = createEmptySections();

    const r1 = applyBookCatalogCommand(sections, {
      type: 'add_article_folder',
      sectionCode: 'preface',
      folderName: '第一章 谱序与凡例',
      articles: [
        { sourceArticleId: 'art-1', sourceTitle: '本次重修谱序' },
        { sourceArticleId: 'art-2', sourceTitle: '修谱凡例' },
      ],
    });
    expect(r1.changed).toBe(true);
    sections = r1.sections;

    const chapter = sections.preface.items[0] as CatalogChapterNode;
    expect(chapter.nodeType).toBe('chapter');
    expect(chapter.title).toBe('第一章 谱序与凡例');
    expect(chapter.inToc).toBe(false);
    expect(chapter.children).toHaveLength(2);
    expect(chapter.children[0].nodeType === 'article' && chapter.children[0].inToc).toBe(false);

    const art1Id = chapter.children[0].id;
    expect(findArticleNodeById(sections, art1Id)?.sourceArticleId).toBe('art-1');
    expect(Array.from(collectReferencedArticleIds(sections))).toEqual([
      'art-1',
      'art-2',
    ]);

    // Non-empty chapter cannot be removed directly
    const blocked = applyBookCatalogCommand(sections, {
      type: 'remove_node',
      nodeId: chapter.id,
    });
    expect(blocked.changed).toBe(false);
    expect(blocked.blockedReason).toBeTruthy();

    // Drag-and-drop move art-1 from preface chapter to appendix top-level
    const moved = applyBookCatalogCommand(sections, {
      type: 'reorder_node',
      sourceNodeId: art1Id,
      targetVolumeId: 'appendix',
      targetIndex: 0,
    });
    expect(moved.changed).toBe(true);
    sections = moved.sections;
    expect((sections.preface.items[0] as CatalogChapterNode).children).toHaveLength(1);
    expect(sections.appendix.items).toHaveLength(1);
    expect(sections.appendix.items[0].id).toBe(art1Id);

    // Rename chapter & remove remaining child then remove empty chapter
    sections = applyBookCatalogCommand(sections, {
      type: 'rename_chapter',
      chapterId: chapter.id,
      title: '第一卷 谱序',
    }).sections;
    expect((sections.preface.items[0] as CatalogChapterNode).title).toBe('第一卷 谱序');

    const remainingChildId = (sections.preface.items[0] as CatalogChapterNode).children[0].id;
    sections = applyBookCatalogCommand(sections, {
      type: 'remove_node',
      nodeId: remainingChildId,
    }).sections;
    const removedCh = applyBookCatalogCommand(sections, {
      type: 'remove_node',
      nodeId: chapter.id,
    });
    expect(removedCh.changed).toBe(true);
    expect(removedCh.sections.preface.items).toHaveLength(0);
  });

  it('compiles preface before TOC and body/lineage/appendix after TOC (ADR-0108)', () => {
    const book = makeBook();
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_articles',
      sectionCode: 'preface',
      articles: [{ sourceArticleId: 'art-pre', sourceTitle: '修谱凡例' }],
    }).sections;
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_articles',
      sectionCode: 'body',
      articles: [{ sourceArticleId: 'art-body', sourceTitle: '源流考' }],
    }).sections;
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_articles',
      sectionCode: 'appendix',
      articles: [{ sourceArticleId: 'art-post', sourceTitle: '编后记' }],
    }).sections;

    // Missing articles are detected via unified iterCatalogLeaves and skipped when compiling (no fake placeholder page).
    const issues = auditBookArticles('proj-1', book, {});
    expect(issues).toHaveLength(3);

    const missingEdition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    expect(missingEdition.pages.some((p) => p.type === 'article')).toBe(false);

    const makeDoc = (id: string, title: string) => ({
      id,
      title,
      docType: 'custom' as const,
      status: 'draft' as const,
      privacy: 'clan' as const,
      linkedPersonIds: [],
      linkedChartIds: [],
      citations: [],
      version: 1,
      wordCount: 4,
      contentJson: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: `${title}正文` }] }],
      },
      updatedAt: '2026-12-17T00:00:00Z',
    });

    const withTitlePage = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {
        'proj-1::art-pre': makeDoc('art-pre', '修谱凡例'),
        'proj-1::art-body': makeDoc('art-body', '源流考'),
        'proj-1::art-post': makeDoc('art-post', '编后记'),
      },
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    expect(withTitlePage.pages[0].type).toBe('cover');
    expect(withTitlePage.pages[1].type).toBe('cover_inside');
    expect(withTitlePage.pages[2].type).toBe('title_page');
    expect(withTitlePage.pages[3].type).toBe('copyright');
    // 卷首在谱书总目之前
    expect(withTitlePage.pages[4].type).toBe('article');
    expect(withTitlePage.pages[4].sectionCode).toBe('preface');
    expect(withTitlePage.pages[4].title).toBe('修谱凡例');
    // 谱书总目紧接卷首之后
    expect(withTitlePage.pages[5].type).toBe('toc');
    // 卷首默认不入总目；总目收录正文与附录
    const tocEntries = withTitlePage.pages[5].tocEntries ?? [];
    expect(tocEntries.map((e) => e.title)).toEqual([
      '正文',
      '源流考',
      '附录',
      '编后记',
    ]);
    expect(withTitlePage.pages[6].sectionCode).toBe('body');
    expect(withTitlePage.pages[7].sectionCode).toBe('appendix');
    expect(withTitlePage.pages.at(-2)?.type).toBe('back_cover_inside');
    expect(withTitlePage.pages.at(-1)?.type).toBe('back_cover');

    const withoutTitlePage = compileBookEdition({
      projectId: 'proj-1',
      book: {
        ...book,
        layoutConfig: {
          ...book.layoutConfig,
          publishingMeta: {
            ...book.layoutConfig.publishingMeta,
            showTitlePage: false,
          },
        },
      },
      articlesByKey: {
        'proj-1::art-pre': makeDoc('art-pre', '修谱凡例'),
        'proj-1::art-body': makeDoc('art-body', '源流考'),
        'proj-1::art-post': makeDoc('art-post', '编后记'),
      },
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    expect(withoutTitlePage.pages[0].type).toBe('cover');
    expect(withoutTitlePage.pages[1].type).toBe('cover_inside');
    expect(withoutTitlePage.pages[2].sectionCode).toBe('preface');
    expect(withoutTitlePage.pages[3].type).toBe('toc');
    expect(withoutTitlePage.pages.at(-2)?.type).toBe('back_cover_inside');
    expect(withoutTitlePage.pages.at(-1)?.type).toBe('back_cover');
  });

  it('resolves all drag-and-drop targets into pure reorder_node commands without UI coupling', () => {
    let sections = createEmptySections();
    sections = applyBookCatalogCommand(sections, {
      type: 'add_article_folder',
      sectionCode: 'preface',
      folderName: '第一章 谱序',
      articles: [
        { sourceArticleId: 'a1', sourceTitle: '谱序一' },
        { sourceArticleId: 'a2', sourceTitle: '谱序二' },
      ],
    }).sections;
    sections = applyBookCatalogCommand(sections, {
      type: 'add_articles',
      sectionCode: 'appendix',
      articles: [{ sourceArticleId: 'a3', sourceTitle: '后记' }],
    }).sections;

    const chapter = sections.preface.items[0] as CatalogChapterNode;
    const child0 = chapter.children[0];
    const appendixLeaf = sections.appendix.items[0];

    expect(SECTION_META.preface.title).toBe('卷首');
    expect(SECTION_META.body.title).toBe('正文');
    expect(SECTION_META.lineage.title).toBe('谱系');
    expect(SECTION_META.appendix.title).toBe('附录');

    // 1. Self-drop is a no-op
    expect(
      resolveCatalogDropCommand(
        sections,
        { id: child0.id, sectionCode: 'preface', parentChapterId: chapter.id, nodeType: 'article', index: 0 },
        { id: child0.id, sectionCode: 'preface', parentChapterId: chapter.id, nodeType: 'article', index: 0 },
      ),
    ).toBeNull();

    // 2. Chapter dropped into chapter container is rejected (no nested chapters)
    expect(
      resolveCatalogDropCommand(
        sections,
        { id: chapter.id, sectionCode: 'preface', nodeType: 'chapter', index: 0 },
        { id: `chapter::${chapter.id}`, kind: 'chapter', sectionCode: 'preface', chapterId: chapter.id },
      ),
    ).toBeNull();

    // 3. Leaf dropped onto section container appends to section end
    const toAppendixEnd = resolveCatalogDropCommand(
      sections,
      { id: child0.id, sectionCode: 'preface', parentChapterId: chapter.id, nodeType: 'article', index: 0 },
      { id: 'section::appendix', kind: 'section', sectionCode: 'appendix' },
    );
    expect(toAppendixEnd).toEqual({
      type: 'reorder_node',
      sourceNodeId: child0.id,
      targetVolumeId: 'appendix',
      targetChapterId: undefined,
      targetIndex: 1,
    });

    // 4. Leaf dropped onto chapter header appends into that chapter
    const intoChapter = resolveCatalogDropCommand(
      sections,
      { id: appendixLeaf.id, sectionCode: 'appendix', nodeType: 'article', index: 0 },
      { id: chapter.id, sectionCode: 'preface', nodeType: 'chapter', index: 0 },
    );
    expect(intoChapter).toEqual({
      type: 'reorder_node',
      sourceNodeId: appendixLeaf.id,
      targetVolumeId: 'preface',
      targetChapterId: chapter.id,
      targetIndex: 2,
    });

    // 5. Applying resolved command moves appendixLeaf into preface chapter
    const applied = applyBookCatalogCommand(sections, intoChapter!);
    expect(applied.changed).toBe(true);
    expect((applied.sections.preface.items[0] as CatalogChapterNode).children).toHaveLength(3);
    expect(applied.sections.appendix.items).toHaveLength(0);

    // 6. Chapter dropped onto a leaf inside another chapter resolves to parent chapter's top-level index
    const chapterReorder = resolveCatalogDropCommand(
      sections,
      { id: 'other-chapter', sectionCode: 'appendix', nodeType: 'chapter', index: 0 },
      { id: child0.id, sectionCode: 'preface', parentChapterId: chapter.id, nodeType: 'article', index: 0 },
    );
    expect(chapterReorder).toEqual({
      type: 'reorder_node',
      sourceNodeId: 'other-chapter',
      targetVolumeId: 'preface',
      targetChapterId: undefined,
      targetIndex: 0,
    });
  });

  it('migrates legacy 4-section books without volumes into 4 canonical sections losslessly', () => {
    const legacy = createEmptySections();
    delete legacy.volumes;
    legacy.preface.items = [
      {
        id: 'art-preface',
        nodeType: 'article',
        sourceArticleId: 's-1',
        sourceTitle: '谱序',
        displayTitle: '谱序',
      },
    ];
    legacy.lineage.items = [
      {
        id: 'lin-old',
        nodeType: 'lineage',
        chartId: 'c-1',
        chartName: '总谱',
        startMemberId: 'p-1',
        startMemberName: '始祖',
        descendantScope: 'all',
        totalTitle: '始祖支系',
        eyebrowTitle: '始祖支系',
        indexConfig: { enabled: true, inToc: true, tocTitle: '检索表' },
        diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
        shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
      },
    ];

    const normalized = normalizeBookCatalogSections(legacy);
    expect(normalized.volumes?.map((v) => v.title)).toEqual([
      '卷首',
      '正文',
      '谱系',
      '附录',
    ]);
    expect(normalized.volumes?.[0].items.map((i) => i.id)).toEqual([
      'art-preface',
    ]);
    expect(normalized.volumes?.[2].items.map((i) => i.id)).toEqual(['lin-old']);
  });

  it('migrates legacy custom multi-volume books losslessly into 4 canonical sections', () => {
    const legacyMulti = createEmptySections();
    legacyMulti.volumes = [
      {
        id: 'preface',
        title: '卷首',
        collapsed: false,
        items: [
          {
            id: 'art-1',
            nodeType: 'article',
            sourceArticleId: 's-1',
            sourceTitle: '凡例',
            displayTitle: '凡例',
          },
        ],
      },
      {
        id: 'vol-1',
        title: '卷一 源流与规制',
        collapsed: false,
        items: [
          {
            id: 'art-2',
            nodeType: 'article',
            sourceArticleId: 's-2',
            sourceTitle: '源流考',
            displayTitle: '源流考',
          },
        ],
      },
      {
        id: 'vol-3',
        title: '卷三 谱系图',
        collapsed: false,
        items: [
          {
            id: 'lin-1',
            nodeType: 'lineage',
            chartId: 'c-1',
            chartName: '陈氏总谱',
            startMemberId: 'p-1',
            startMemberName: '陈文祥',
            descendantScope: 'all',
            totalTitle: '文祥公支系',
            eyebrowTitle: '文祥公支系',
            indexConfig: { enabled: true, inToc: true, tocTitle: '检索表' },
            diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
            shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
          },
        ],
      },
      {
        id: 'appendix',
        title: '卷末 索引',
        collapsed: false,
        items: [
          {
            id: 'art-3',
            nodeType: 'article',
            sourceArticleId: 's-3',
            sourceTitle: '后记',
            displayTitle: '后记',
          },
        ],
      },
    ];

    const normalized = normalizeBookCatalogSections(legacyMulti);
    expect(normalized.volumes?.map((v) => v.id)).toEqual([
      'preface',
      'body',
      'lineage',
      'appendix',
    ]);
    expect(normalized.preface.items.map((i) => i.id)).toEqual(['art-1']);
    expect(normalized.body.items.map((i) => i.id)).toEqual(['art-2']);
    expect(normalized.lineage.items.map((i) => i.id)).toEqual(['lin-1']);
    expect(normalized.appendix.items.map((i) => i.id)).toEqual(['art-3']);
  });

  it('omits repeated title and book editor on article continuation pages, and falls back to preface TOC when body is empty', () => {
    let sections = createEmptySections();
    sections = applyBookCatalogCommand(sections, {
      type: 'add_articles',
      sectionCode: 'preface',
      articles: [{ sourceArticleId: 'art-long', sourceTitle: '重修总序' }],
    }).sections;

    const longParagraph = '陈氏源远流长，自唐宋迁黔以来，耕读传家，世代相承。'.repeat(28);
    const edition = compileBookEdition({
      projectId: 'p1',
      book: { ...makeBook(), sections },
      articlesByKey: {
        'p1::art-long': {
          id: 'art-long',
          projectId: 'p1',
          folderId: null,
          title: '重修总序',
          subtitle: '',
          author: '陈氏编委会',
          docType: 'preface',
          status: 'approved',
          privacy: 'clan',
          linkedPersonIds: [],
          linkedChartIds: [],
          citations: [],
          version: 1,
          wordCount: longParagraph.length * 2,
          contentJson: {
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: longParagraph }] },
              { type: 'paragraph', content: [{ type: 'text', text: longParagraph }] },
            ],
          },
          createdAt: '2026-12-17T00:00:00Z',
          updatedAt: '2026-12-17T00:00:00Z',
        },
      },
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });

    const articlePages = edition.pages.filter((pg) => pg.type === 'article');
    expect(articlePages.length).toBeGreaterThanOrEqual(2);
    expect(articlePages[0].title).toBe('重修总序');
    expect(articlePages[0].author).toBeUndefined();
    expect(articlePages[1].title).toBe('');
    expect(articlePages[1].author).toBeUndefined();

    const tocPage = edition.pages.find((pg) => pg.type === 'toc');
    expect(tocPage?.tocEntries?.map((e) => e.title)).toContain('重修总序');
  });

  it('paginates long TOC lists across multiple toc pages and shifts subsequent page numbers', () => {
    let sections = createEmptySections();
    const articles = Array.from({ length: 16 }, (_, idx) => ({
      sourceArticleId: `body-art-${idx + 1}`,
      sourceTitle: `宗族纪事第${idx + 1}篇`,
    }));
    sections = applyBookCatalogCommand(sections, {
      type: 'add_articles',
      sectionCode: 'body',
      articles,
    }).sections;

    const bodyDocs = Object.fromEntries(
      articles.map((a) => [
        `p1::${a.sourceArticleId}`,
        {
          id: a.sourceArticleId,
          title: a.sourceTitle,
          docType: 'custom' as const,
          status: 'draft' as const,
          privacy: 'clan' as const,
          linkedPersonIds: [],
          linkedChartIds: [],
          citations: [],
          version: 1,
          wordCount: 4,
          contentJson: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: `${a.sourceTitle}正文` }] }],
          },
          updatedAt: '2026-12-17T00:00:00Z',
        },
      ]),
    );

    const edition = compileBookEdition({
      projectId: 'p1',
      book: { ...makeBook(), sections },
      articlesByKey: bodyDocs,
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });

    const tocPages = edition.pages.filter((pg) => pg.type === 'toc');
    expect(tocPages.length).toBe(2);
    expect(tocPages[0].title).toBe('谱书总目');
    expect(tocPages[1].title).toBe('');
    const firstBodyEntry = tocPages[0].tocEntries?.find((e) => e.title === '宗族纪事第1篇');
    const firstBodyPage = edition.pages.find((pg) => pg.title === '宗族纪事第1篇');
    expect(firstBodyEntry?.pageNo).toBe(firstBodyPage?.pageNo);
  });
});
