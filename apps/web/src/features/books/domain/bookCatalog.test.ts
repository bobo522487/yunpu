import { describe, expect, it } from 'vitest';
import { compileBookEdition } from '../bookCompiler';
import { createEmptyBookSections as createEmptySections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookRecord, CatalogChapterNode } from '../types';
import { auditBookArticles } from './bookArticleAudit';
import {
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
  it('merges legacy sections.lineage items into body cleanly', () => {
    const sections = createEmptySections();
    sections.lineage.items = [
      {
        id: 'lin-legacy',
        nodeType: 'lineage',
        chartId: 'chart-1',
        chartName: '陈氏总谱',
        startMemberId: 'p1',
        startMemberName: '陈始祖',
        descendantScope: 'all',
        totalTitle: '陈氏总谱',
        eyebrowTitle: '总谱',
        indexConfig: { enabled: true, inToc: true, tocTitle: '检索表' },
        diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
        shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
      },
    ];

    const normalized = normalizeBookCatalogSections(sections);
    expect(normalized.lineage.items).toHaveLength(0);
    expect(normalized.body.items).toHaveLength(1);
    expect(normalized.body.items[0].id).toBe('lin-legacy');
    expect(getSectionItems(sections, 'body')).toHaveLength(1);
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
    expect(chapter.children).toHaveLength(2);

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

  it('compiles title page right after cover (excluded from TOC) and supports hiding it', () => {
    const book = makeBook();
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_articles',
      sectionCode: 'appendix',
      articles: [{ sourceArticleId: 'art-post', sourceTitle: '编后记' }],
    }).sections;

    // Missing article is detected via unified iterCatalogLeaves
    const issues = auditBookArticles('proj-1', book, {});
    expect(issues).toHaveLength(1);
    expect(issues[0].sourceArticleId).toBe('art-post');

    const withTitlePage = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    expect(withTitlePage.pages[0].type).toBe('cover');
    expect(withTitlePage.pages[1].type).toBe('title_page');
    expect(withTitlePage.pages[2].type).toBe('copyright');
    expect(withTitlePage.pages[3].type).toBe('toc');
    expect(withTitlePage.pages[3].tocEntries?.[0]?.sectionLabel).toBe('卷末');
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
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    expect(withoutTitlePage.pages[0].type).toBe('cover');
    expect(withoutTitlePage.pages[1].type).toBe('toc');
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

    expect(SECTION_META.preface.title).toContain('卷首');
    expect(SECTION_META.body.title).toContain('正文');
    expect(SECTION_META.appendix.title).toContain('卷末');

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

  it('migrates legacy 4-section books without volumes into 3 editable volumes losslessly', () => {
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
        totalTitle: '总谱',
        eyebrowTitle: '总谱',
        indexConfig: { enabled: true, inToc: true, tocTitle: '检索表' },
        diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
        shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
      },
    ];

    const normalized = normalizeBookCatalogSections(legacy);
    expect(normalized.volumes?.map((v) => v.title)).toEqual([
      '卷首',
      '正文',
      '卷末',
    ]);
    expect(normalized.volumes?.[0].items.map((i) => i.id)).toEqual([
      'art-preface',
    ]);
    expect(normalized.volumes?.[1].items.map((i) => i.id)).toEqual(['lin-old']);
  });

  it('supports adding, renaming, reordering, removing custom volumes and applying 8-volume preset', () => {
    let sections = createEmptySections();
    expect(sections.volumes?.map((v) => v.title)).toEqual([
      '卷首',
      '卷一 正文',
      '卷末',
    ]);

    // Apply classic 8-volume preset
    sections = applyBookCatalogCommand(sections, {
      type: 'apply_volume_preset',
      presetId: 'classic_8',
    }).sections;
    expect(sections.volumes?.map((v) => v.title)).toEqual([
      '卷首',
      '卷一 源流与规制',
      '卷二 祠堂・茔墓・大事记',
      '卷三 世系图',
      '卷四 世系行传',
      '卷五 人物志与艺文',
      '卷六 丛录・外编・纪实・余庆',
      '卷末 索引',
    ]);

    // Add custom volume, rename it, move it up, then remove it
    const added = applyBookCatalogCommand(sections, {
      type: 'add_volume',
      title: '外编 补遗',
    });
    expect(added.changed).toBe(true);
    expect(added.createdVolumeId).toBeTruthy();
    const newId = added.createdVolumeId!;
    sections = added.sections;
    expect(sections.volumes).toHaveLength(9);

    sections = applyBookCatalogCommand(sections, {
      type: 'rename_volume',
      volumeId: newId,
      title: '卷七 补遗',
    }).sections;
    expect(sections.volumes?.[8].title).toBe('卷七 补遗');

    sections = applyBookCatalogCommand(sections, {
      type: 'reorder_volume',
      volumeId: newId,
      direction: 'up',
    }).sections;
    expect(sections.volumes?.[7].id).toBe(newId);

    sections = applyBookCatalogCommand(sections, {
      type: 'remove_volume',
      volumeId: newId,
    }).sections;
    expect(sections.volumes).toHaveLength(8);

    // Guard: cannot delete the last remaining volume
    for (const vol of sections.volumes!.slice(1)) {
      sections = applyBookCatalogCommand(sections, {
        type: 'remove_volume',
        volumeId: vol.id,
      }).sections;
    }
    expect(sections.volumes).toHaveLength(1);
    const blocked = applyBookCatalogCommand(sections, {
      type: 'remove_volume',
      volumeId: sections.volumes![0].id,
    });
    expect(blocked.changed).toBe(false);
    expect(blocked.blockedReason).toBe('至少保留一卷');
  });

  it('compiles custom 8-volume TOC (level-1 volume headings) after copyright page and supports same lineage across volumes', () => {
    const book = makeBook();
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'apply_volume_preset',
      presetId: 'classic_8',
    }).sections;

    // Add article to 卷首 and 卷一
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_articles',
      volumeId: 'preface',
      articles: [{ sourceArticleId: 'a-1', sourceTitle: '凡例' }],
    }).sections;
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_articles',
      volumeId: 'vol-1',
      articles: [{ sourceArticleId: 'a-2', sourceTitle: '本次修谱序' }],
    }).sections;

    // Add same lineage chart to 卷三 (diaoxian only) and 卷四 (shixi only)
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_lineage_ref',
      volumeId: 'vol-3',
      payload: {
        chartId: 'chart-1',
        chartName: '陈氏总谱',
        startMemberId: 'p1',
        startMemberName: '陈文祥',
        descendantScope: 'all',
        totalTitle: '文祥公派下世系图',
        eyebrowTitle: '卷三 世系图',
        indexConfig: { enabled: false, inToc: false, tocTitle: '检索表' },
        diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
        shixiConfig: { enabled: false, inToc: false, tocTitle: '谱系表' },
      },
    }).sections;
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_lineage_ref',
      volumeId: 'vol-4',
      payload: {
        chartId: 'chart-1',
        chartName: '陈氏总谱',
        startMemberId: 'p1',
        startMemberName: '陈文祥',
        descendantScope: 'all',
        totalTitle: '文祥公派下行传',
        eyebrowTitle: '卷四 世系行传',
        indexConfig: { enabled: false, inToc: false, tocTitle: '检索表' },
        diaoxianConfig: { enabled: false, inToc: false, tocTitle: '吊线图' },
        shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
      },
    }).sections;

    const edition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      projectSurname: '陈',
      resolvedHall: '颍川堂',
    });

    // TOC appears right after cover + title_page + copyright, before any volume content
    const tocIdx = edition.pages.findIndex((p) => p.type === 'toc');
    const firstArticleIdx = edition.pages.findIndex((p) => p.type === 'article');
    expect(tocIdx).toBeGreaterThan(0);
    expect(firstArticleIdx).toBe(tocIdx + 1);

    const tocEntries = edition.pages[tocIdx].tocEntries ?? [];
    const level1Titles = tocEntries
      .filter((e) => e.level === 1)
      .map((e) => e.title);
    expect(level1Titles).toEqual(['卷首', '卷一 源流与规制']);

    // Eyebrow title inherits volume title
    expect(edition.pages[firstArticleIdx].eyebrowTitle).toBe('卷首');
    expect(edition.pages[firstArticleIdx + 1].eyebrowTitle).toBe('卷一 源流与规制');
  });
});
