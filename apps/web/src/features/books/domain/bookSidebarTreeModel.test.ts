import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FlattenedItem } from '@/components/common/Tree/types';
import {
  buildBookSidebarTreeItems,
  canBookSidebarItemDrag,
  diffBookSidebarTreeMove,
  validateBookSidebarParent,
} from './bookSidebarTreeModel';
import type { ClassifiedBookFixedParts } from './bookStructureBlueprint';
import type { CatalogVolume } from '../types';

const makeFixedParts = (): ClassifiedBookFixedParts => ({
  coverItems: [
    { key: 'cover', label: '封面（封一）', physicalPage: 1 },
    {
      key: 'cover_inside',
      label: '内页（封二）',
      physicalPage: 2,
    },
  ],
  titlePageItems: [
    {
      key: 'title_page',
      label: '扉页（正面）',
      physicalPage: 3,
    },
  ],
  tocInfo: { startPhysicalPage: 4, endPhysicalPage: 4, count: 1 },
  indexInfo: { startPhysicalPage: 10, endPhysicalPage: 11, count: 2 },
  backCoverItems: [
    {
      key: 'back_cover',
      label: '封底（封四）',
      physicalPage: 12,
    },
  ],
});

const makeVolumes = (): CatalogVolume[] => [
  {
    id: 'preface',
    title: '卷首',
    collapsed: false,
    items: [
      {
        id: 'art-1',
        nodeType: 'article',
        sourceArticleId: 'doc-1',
        sourceTitle: '修谱序言',
        displayTitle: '修谱序言',
        inToc: true,
      },
      {
        id: 'chap-1',
        nodeType: 'chapter',
        title: '家规家训',
        inToc: true,
        children: [
          {
            id: 'art-2',
            nodeType: 'article',
            sourceArticleId: 'doc-2',
            sourceTitle: '十条家训',
            displayTitle: '十条家训',
            inToc: true,
          },
        ],
      },
    ],
  },
  {
    id: 'body',
    title: '正文',
    collapsed: false,
    items: [
      {
        id: 'lin-1',
        nodeType: 'lineage',
        chartId: 'chart-1',
        chartName: '文祥公世系',
        totalTitle: '文祥公世系',
        eyebrowTitle: '',
        startMemberId: 'p1',
        startMemberName: '文祥公',
        descendantScope: 'all',
        indexConfig: { enabled: false, inToc: false, tocTitle: '索引' },
        diaoxianConfig: { enabled: true, inToc: true, tocTitle: '世系图' },
        shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
      },
    ],
  },
];

describe('ADR-0209 bookSidebarTreeModel', () => {
  it('builds a unified TreeItem hierarchy for fixed binding folders, TOC, volumes, chapters, and leaf pages', () => {
    const tree = buildBookSidebarTreeItems({
      volumes: makeVolumes(),
      fixedParts: makeFixedParts(),
      hasTocFixedPage: true,
      hasIndexFixedPage: true,
      collapsedFolders: { 'folder:front_cover': true },
      pageRanges: {
        'art-1': { start: 1, end: 2 },
        'art-2': { start: 3, end: 3 },
        'lin-1': { start: 4, end: 6 },
      },
      physicalPageRanges: {
        'art-1': { start: 5, end: 6 },
        'art-2': { start: 7, end: 7 },
        'lin-1': { start: 8, end: 9 },
      },
      articlesByKey: {},
      lineageNameById: new Map([['chart-1', '文祥公世系']]),
      issueByArticleId: new Map(),
      lineageIssueByNodeId: new Map(),
    });

    expect(tree.map((n) => n.id)).toEqual([
      'folder:front_cover',
      'folder:title_page',
      'binding:toc',
      'vol:preface',
      'vol:body',
      'binding:index',
      'folder:back_cover',
    ]);
    expect(tree[0].collapsed).toBe(true);
    expect(tree[0].children.map((c) => c.id)).toEqual([
      'binding:cover',
      'binding:cover_inside',
    ]);

    const prefaceVol = tree.find((n) => n.id === 'vol:preface');
    expect(prefaceVol?.children.map((c) => c.id)).toEqual([
      'node:art-1',
      'chapter:preface:chap-1',
    ]);
    expect(prefaceVol?.children[0].data?.pageRangeLabel).toBe('1-2');
    expect(prefaceVol?.children[1].children.map((c) => c.id)).toEqual([
      'node:art-2',
    ]);
  });

  it('enforces dragability and parent constraints for fixed, chapter, and leaf nodes', () => {
    const asFlat = (id: string, kind: string): FlattenedItem => ({
      id,
      parentId: null,
      depth: 1,
      index: 0,
      children: [],
      data: { name: id, kind },
    });

    expect(canBookSidebarItemDrag(asFlat('folder:front_cover', 'binding_folder'))).toBe(false);
    expect(canBookSidebarItemDrag(asFlat('binding:toc', 'fixed_page'))).toBe(false);
    expect(canBookSidebarItemDrag(asFlat('vol:preface', 'volume_folder'))).toBe(false);
    expect(canBookSidebarItemDrag(asFlat('chapter:preface:chap-1', 'chapter_folder'))).toBe(true);
    expect(canBookSidebarItemDrag(asFlat('node:art-1', 'content_node'))).toBe(true);

    expect(validateBookSidebarParent(asFlat('chapter:preface:chap-1', 'chapter_folder'), 'vol:body')).toBe(true);
    expect(validateBookSidebarParent(asFlat('chapter:preface:chap-1', 'chapter_folder'), 'chapter:body:c2')).toBe(false);
    expect(validateBookSidebarParent(asFlat('node:art-1', 'content_node'), 'chapter:preface:chap-1')).toBe(true);
    expect(validateBookSidebarParent(asFlat('node:art-1', 'content_node'), 'vol:body')).toBe(true);
    expect(validateBookSidebarParent(asFlat('node:art-1', 'content_node'), null)).toBe(false);
  });

  it('diffs cross-container drags into a single reorder_node command', () => {
    const prev = buildBookSidebarTreeItems({
      volumes: makeVolumes(),
      fixedParts: makeFixedParts(),
      hasTocFixedPage: true,
      hasIndexFixedPage: false,
      collapsedFolders: {},
      pageRanges: {},
      articlesByKey: {},
      lineageNameById: new Map(),
      issueByArticleId: new Map(),
      lineageIssueByNodeId: new Map(),
    });

    // Move art-1 from vol:preface root into chapter:preface:chap-1 at index 0
    const next = structuredClone(prev);
    const preface = next.find((n) => n.id === 'vol:preface')!;
    const [art1] = preface.children.splice(0, 1);
    preface.children[0].children.unshift(art1);

    const cmd = diffBookSidebarTreeMove(prev, next);
    expect(cmd).toEqual({
      type: 'reorder_node',
      sourceNodeId: 'art-1',
      targetVolumeId: 'preface',
      targetChapterId: 'chap-1',
      targetIndex: 0,
    });
  });

  it('structural guardrail: lineage, articles, and books sidebars share SidebarCreateButton and Tree primitives with no legacy chrome or banned terms', () => {
    const repoRoot = resolve(__dirname, '../../../../../..');
    const read = (rel: string) => readFileSync(resolve(repoRoot, rel), 'utf-8');

    const lineageSrc = read('apps/web/src/features/project/components/LineageTreePanel.tsx');
    const articleSrc = read('apps/web/src/features/project/components/ArticleTreePanel.tsx');
    const bookListSrc = read('apps/web/src/features/books/components/BookListPanel.tsx');
    const bookTreeSrc = read('apps/web/src/features/books/components/BookSidebarTree.tsx');
    const readerSidebarSrc = read('apps/web/src/features/books/components/BookUnifiedReaderSidebar.tsx');
    const createBtnSrc = read('apps/web/src/components/layout/sidebar-create-button.tsx');

    for (const src of [lineageSrc, articleSrc, bookListSrc]) {
      expect(src).toContain('SidebarCreateButton');
      expect(src).toContain('components/common/Tree/Tree');
    }

    expect(bookListSrc).not.toContain('筛选谱书');
    expect(bookListSrc).not.toContain('ChevronRight');
    expect(bookListSrc).not.toContain('ChevronDown');

    expect(bookTreeSrc).toContain("from '@/components/common/Tree/Tree'");
    expect(bookTreeSrc).toContain('NocoFolderIcon');
    expect(bookTreeSrc).toContain('NocoFolderOpenIcon');
    expect(bookTreeSrc).not.toContain('ChevronRight');
    expect(bookTreeSrc).not.toContain('ChevronDown');

    expect(readerSidebarSrc).toContain('StaticTree');
    expect(readerSidebarSrc).toContain('NocoFolderIcon');

    for (const src of [createBtnSrc, bookListSrc, bookTreeSrc, readerSidebarSrc]) {
      expect(src).not.toMatch(/text-\[(?:10|11)px\]/);
      expect(src).not.toContain('谱系');
      expect(src).not.toContain('族员');
    }
  });
});
