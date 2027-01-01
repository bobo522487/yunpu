// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import type { ArticleDocument } from '../../articles/types';
import { compileBookEdition } from '../bookCompiler';
import type { BookRecord } from '../types';
import {
  applyBookCatalogCommand,
  getCatalogVolumes,
  hasEnabledFixedPage,
  isFixedSubPageEnabled,
  normalizeBookCatalogSections,
  resolveFixedInToc,
  resolveFixedLabel,
  resolveTopLevelCatalogOrder,
  resolveVolumeInToc,
} from './bookCatalog';
import {
  buildBookSidebarTreeItems,
  diffBookSidebarTreeMove,
} from './bookSidebarTreeModel';
import { classifyBookFixedParts } from './bookStructureBlueprint';

function makeBook(sections: BookRecord['sections']): BookRecord {
  return {
    id: 'book-universal',
    projectId: 'p1',
    seq: 1,
    bookName: '陈氏宗谱',
    headerName: '陈氏宗谱',
    volumeNo: '卷一',
    hallName: '德星堂',
    folderId: null,
    editor: '陈氏编委会',
    compilationDate: '2026-12-20',
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    sections,
    editions: [],
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  };
}

function makeArticle(id: string, title: string, text: string): ArticleDocument {
  return {
    id,
    projectId: 'p1',
    folderId: null,
    title,
    subtitle: '',
    author: '族中长老',
    docType: 'origin',
    status: 'approved',
    privacy: 'clan',
    linkedPersonIds: [],
    linkedChartIds: [],
    citations: [],
    version: 1,
    wordCount: text.length,
    contentJson: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    },
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  };
}

describe('ADR-0236 universal book catalog tree', () => {
  it('supports adding, renaming, and deleting any top-level folder including default preface/body without re-creating them', () => {
    let sections = createEmptyBookSections();

    // Add custom top-level folder
    const added = applyBookCatalogCommand(sections, {
      type: 'add_volume',
      title: '宗族影像',
    });
    expect(added.changed).toBe(true);
    sections = added.sections;
    const customVol = getCatalogVolumes(sections).find(
      (v) => v.title === '宗族影像',
    );
    expect(customVol).toBeDefined();
    expect(resolveVolumeInToc(customVol!)).toBe(true);

    // Rename default body volume
    const renamed = applyBookCatalogCommand(sections, {
      type: 'rename_volume',
      volumeId: 'body',
      title: '家规族训',
    });
    expect(renamed.changed).toBe(true);
    sections = renamed.sections;
    expect(
      getCatalogVolumes(sections).find((v) => v.id === 'body')?.title,
    ).toBe('家规族训');

    // Remove default preface volume — freeformCatalog prevents normalize from recreating it
    const removed = applyBookCatalogCommand(sections, {
      type: 'remove_volume',
      volumeId: 'preface',
    });
    expect(removed.changed).toBe(true);
    sections = normalizeBookCatalogSections(removed.sections);
    expect(sections.freeformCatalog).toBe(true);
    expect(getCatalogVolumes(sections).some((v) => v.id === 'preface')).toBe(
      false,
    );
    expect(resolveTopLevelCatalogOrder(sections)).not.toContain('vol:preface');
  });

  it('cascades volume inToc changes to descendant chapters and leaves, while allowing per-child override', () => {
    let sections = createEmptyBookSections();
    sections = applyBookCatalogCommand(sections, {
      type: 'add_chapter',
      volumeId: 'body',
      title: '第一章',
    }).sections;
    const chapterId = getCatalogVolumes(sections)
      .find((v) => v.id === 'body')!
      .items.find((n) => n.nodeType === 'chapter')!.id;

    sections = applyBookCatalogCommand(sections, {
      type: 'add_articles',
      volumeId: 'body',
      chapterId,
      articles: [{ sourceArticleId: 'a1', sourceTitle: '族规' }],
    }).sections;
    const bodyVolBefore = getCatalogVolumes(sections).find(
      (v) => v.id === 'body',
    )!;
    const chapBefore = bodyVolBefore.items.find((n) => n.id === chapterId)!;
    const leafId =
      chapBefore.nodeType === 'chapter' ? chapBefore.children[0]!.id : '';

    // Cascade inToc = false from volume down to chapter & leaf
    sections = applyBookCatalogCommand(sections, {
      type: 'update_volume_meta',
      volumeId: 'body',
      inToc: false,
    }).sections;

    const bodyAfter = getCatalogVolumes(sections).find((v) => v.id === 'body')!;
    expect(resolveVolumeInToc(bodyAfter)).toBe(false);
    const chapAfter = bodyAfter.items.find((n) => n.id === chapterId)!;
    expect(chapAfter.nodeType === 'chapter' && chapAfter.inToc).toBe(false);
    expect(
      chapAfter.nodeType === 'chapter' &&
        chapAfter.children[0]?.nodeType === 'article' &&
        chapAfter.children[0].inToc,
    ).toBe(false);

    // Override individual leaf back to inToc = true
    sections = applyBookCatalogCommand(sections, {
      type: 'update_article_ref',
      nodeId: leafId,
      updates: { inToc: true },
    }).sections;
    const bodyOverride = getCatalogVolumes(sections).find(
      (v) => v.id === 'body',
    )!;
    const chapOverride = bodyOverride.items.find((n) => n.id === chapterId)!;
    expect(
      chapOverride.nodeType === 'chapter' &&
        chapOverride.children[0]?.nodeType === 'article' &&
        chapOverride.children[0].inToc,
    ).toBe(true);
  });

  it('supports independent removal, re-addition, and renaming of fixed folders and fixed sub-pages', () => {
    let sections = createEmptyBookSections();

    // Remove only 封二 (cover_inside) — 封面 group and 封一 stay enabled
    sections = applyBookCatalogCommand(sections, {
      type: 'remove_fixed_sub_page',
      subPageKey: 'cover_inside',
    }).sections;
    expect(hasEnabledFixedPage(sections, 'cover')).toBe(true);
    expect(isFixedSubPageEnabled(sections, 'cover')).toBe(true);
    expect(isFixedSubPageEnabled(sections, 'cover_inside')).toBe(false);

    // Remove 封一 (cover) too — entire cover group is now disabled
    sections = applyBookCatalogCommand(sections, {
      type: 'remove_fixed_sub_page',
      subPageKey: 'cover',
    }).sections;
    expect(hasEnabledFixedPage(sections, 'cover')).toBe(false);

    // Re-add 封二 — cover group comes back with only 封二 enabled
    sections = applyBookCatalogCommand(sections, {
      type: 'add_fixed_sub_page',
      subPageKey: 'cover_inside',
    }).sections;
    expect(hasEnabledFixedPage(sections, 'cover')).toBe(true);
    expect(isFixedSubPageEnabled(sections, 'cover_inside')).toBe(true);
    expect(isFixedSubPageEnabled(sections, 'cover')).toBe(false);

    // Rename fixed folder, fixed sub-page, and toggle index inToc
    sections = applyBookCatalogCommand(sections, {
      type: 'rename_fixed_node',
      key: 'folder:front_cover',
      label: '外封套',
    }).sections;
    sections = applyBookCatalogCommand(sections, {
      type: 'rename_fixed_node',
      key: 'cover_inside',
      label: '衬页题词',
    }).sections;
    sections = applyBookCatalogCommand(sections, {
      type: 'set_fixed_in_toc',
      key: 'binding:index',
      inToc: false,
    }).sections;

    expect(resolveFixedLabel(sections, 'folder:front_cover', '封面')).toBe(
      '外封套',
    );
    expect(resolveFixedLabel(sections, 'cover_inside', '封二')).toBe(
      '衬页题词',
    );
    expect(resolveFixedInToc(sections, 'binding:index', true)).toBe(false);
  });

  it('compiles single-side fixed pages, honors inToc exclusion with continuous numbering, and follows linear topLevelOrder', () => {
    let sections = createEmptyBookSections();
    // Remove 封二 so only 封一 is compiled
    sections = applyBookCatalogCommand(sections, {
      type: 'remove_fixed_sub_page',
      subPageKey: 'cover_inside',
    }).sections;

    // Add two articles in body: one inToc = true, one inToc = false
    sections = applyBookCatalogCommand(sections, {
      type: 'add_articles',
      volumeId: 'body',
      articles: [
        { sourceArticleId: 'art-visible', sourceTitle: '宗族源流' },
        { sourceArticleId: 'art-hidden', sourceTitle: '编修说明（不入目）' },
      ],
    }).sections;

    const bodyItems = getCatalogVolumes(sections).find(
      (v) => v.id === 'body',
    )!.items;
    const hiddenNodeId = bodyItems[1]!.id;
    sections = applyBookCatalogCommand(sections, {
      type: 'update_article_ref',
      nodeId: hiddenNodeId,
      updates: { inToc: false },
    }).sections;

    // Add an appendix article and move appendix BEFORE body via reorder_top_level
    sections = applyBookCatalogCommand(sections, {
      type: 'add_articles',
      volumeId: 'appendix',
      articles: [{ sourceArticleId: 'art-app', sourceTitle: '附录大事记' }],
    }).sections;

    const baseOrder = resolveTopLevelCatalogOrder(sections);
    const reordered = baseOrder.filter((id) => id !== 'vol:appendix');
    const bodyIdx = reordered.indexOf('vol:body');
    reordered.splice(bodyIdx, 0, 'vol:appendix');
    sections = applyBookCatalogCommand(sections, {
      type: 'reorder_top_level',
      orderedIds: reordered,
    }).sections;

    const edition = compileBookEdition({
      projectId: 'p1',
      book: makeBook(sections),
      articlesByKey: {
        'p1::art-visible': makeArticle('art-visible', '宗族源流', '宗族源流正文内容。'),
        'p1::art-hidden': makeArticle(
          'art-hidden',
          '编修说明（不入目）',
          '编修说明正文内容。',
        ),
        'p1::art-app': makeArticle('art-app', '附录大事记', '附录大事记内容。'),
      },
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });

    // 1. 封二 removed, 封一 kept
    expect(edition.pages.some((p) => p.type === 'cover')).toBe(true);
    expect(edition.pages.some((p) => p.type === 'cover_inside')).toBe(false);

    // 2. Appendix compiled BEFORE body per topLevelOrder
    const articlePages = edition.pages.filter((p) => p.type === 'article');
    expect(articlePages.map((p) => p.title)).toEqual([
      '附录大事记',
      '宗族源流',
      '编修说明（不入目）',
    ]);

    // 3. Hidden article is still continuously numbered (1, 2, 3), only omitted from TOC
    expect(articlePages.map((p) => p.pageNo)).toEqual([1, 2, 3]);
    const tocPage = edition.pages.find((p) => p.type === 'toc');
    const tocTitles = tocPage?.tocEntries?.map((e) => e.title) ?? [];
    expect(tocTitles).toContain('附录大事记');
    expect(tocTitles).toContain('宗族源流');
    expect(tocTitles).not.toContain('编修说明（不入目）');
  });

  it('diffs top-level drag reordering in bookSidebarTreeModel into reorder_top_level command', () => {
    const sections = createEmptyBookSections();
    const edition = compileBookEdition({
      projectId: 'p1',
      book: makeBook(sections),
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    const fixedParts = classifyBookFixedParts(edition.pages);
    const prev = buildBookSidebarTreeItems({
      sections,
      volumes: getCatalogVolumes(sections),
      fixedParts,
      hasTocFixedPage: true,
      hasIndexFixedPage: true,
      collapsedFolders: {},
      pageRanges: {},
      articlesByKey: {},
      lineageNameById: new Map(),
      issueByArticleId: new Map(),
      lineageIssueByNodeId: new Map(),
    });

    // Swap vol:body and vol:appendix at top level
    const next = [...prev];
    const bodyIdx = next.findIndex((n) => n.id === 'vol:body');
    const appIdx = next.findIndex((n) => n.id === 'vol:appendix');
    expect(bodyIdx).toBeGreaterThan(-1);
    expect(appIdx).toBeGreaterThan(-1);
    const [appNode] = next.splice(appIdx, 1);
    next.splice(bodyIdx, 0, appNode!);

    const cmd = diffBookSidebarTreeMove(prev, next);
    expect(cmd).toEqual({
      type: 'reorder_top_level',
      orderedIds: next.map((n) => String(n.id)),
    });
  });

  it('dispatchBookAction forwards fixedPageKey so BookListPanel + menu can add fixed pages', () => {
    const store = useBookSidebarSlotStore.getState();
    store.dispatchBookAction('book-1', 'add_fixed_page', 'cover');
    const pending = useBookSidebarSlotStore.getState().pendingAction;
    expect(pending).toMatchObject({
      bookId: 'book-1',
      type: 'add_fixed_page',
      fixedPageKey: 'cover',
    });
    if (pending) {
      store.clearPendingAction(pending.id);
    }
  });

  it('re-adding a removed fixed page restores it to its canonical slot in topLevelOrder', () => {
    const base = {
      ...createEmptyBookSections(),
      freeformCatalog: true,
      enabledFixedPages: ['cover', 'title_page', 'toc', 'index', 'back_cover'],
      topLevelOrder: [
        'folder:front_cover',
        'folder:title_page',
        'vol:preface',
        'binding:toc',
        'vol:body',
        'vol:lineage',
        'folder:back_cover',
      ],
    } as unknown as BookRecord['sections'];

    const removedCover = applyBookCatalogCommand(base, {
      type: 'remove_fixed_page',
      pageKey: 'cover',
    });
    expect(removedCover.sections.topLevelOrder).not.toContain('folder:front_cover');

    const readdedCover = applyBookCatalogCommand(removedCover.sections, {
      type: 'add_fixed_page',
      pageKey: 'cover',
    });
    expect(readdedCover.sections.enabledFixedPages).toContain('cover');
    expect(readdedCover.sections.topLevelOrder?.[0]).toBe('folder:front_cover');
  });
});
