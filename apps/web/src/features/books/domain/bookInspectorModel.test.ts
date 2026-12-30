import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAMILY_LAYOUT,
  createEmptyBookSections,
  type FrontMatterBgPageKey,
} from '@yunpu/shared';
import type { ArticleDocument } from '../../articles/types';
import { compileBookEdition } from '../bookCompiler';
import {
  FRONT_MATTER_PAGE_DESCRIPTORS,
  getFrontMatterPageDescriptor,
} from './bookFrontMatterDescriptor';
import {
  resolveBookInspectorState,
  resolveInspectorEscapeAction,
} from './bookInspectorModel';
import type { BookRecord } from '../types';

function makeTestBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-inspector-model-1',
    projectId: 'proj-1',
    bookName: '陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '编委会',
    compilationDate: '2026年',
    seq: 1,
    layoutConfig: {
      ...DEFAULT_FAMILY_LAYOUT,
      publishingMeta: {},
    },
    sections: createEmptyBookSections(),
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
    ...overrides,
  } as BookRecord;
}

describe('bookFrontMatterDescriptor: 装帧 6 面单一事实描述表', () => {
  it('6 个装帧面均声明一致的切片、默认物理面与可点击组件前缀', () => {
    const keys: FrontMatterBgPageKey[] = [
      'cover',
      'cover_inside',
      'title_page',
      'copyright',
      'back_cover_inside',
      'back_cover',
    ];
    expect(Object.keys(FRONT_MATTER_PAGE_DESCRIPTORS).sort()).toEqual(
      [...keys].sort(),
    );

    for (const key of keys) {
      const desc = getFrontMatterPageDescriptor(key);
      expect(desc.pageKey).toBe(key);
      expect(desc.slicePageTypes).toContain(desc.preferredPageType);
    }

    expect(getFrontMatterPageDescriptor('cover_inside').fixedPageKey).toBe(
      'cover',
    );
    expect(getFrontMatterPageDescriptor('cover_inside').clickableSpecPrefixes).toEqual(
      [],
    );
    expect(getFrontMatterPageDescriptor('back_cover_inside').fixedPageKey).toBe(
      'back_cover',
    );
    expect(
      getFrontMatterPageDescriptor('back_cover_inside').clickableSpecPrefixes,
    ).toEqual([]);
  });
});

describe('bookInspectorModel: 右侧互斥属性区与组件清单接口契约', () => {
  it('切换至封一时未选组件仅展示页面设置（frontMatterSurfaceMode="page_visual"）并携带下半区组件清单', () => {
    const book = makeTestBook();
    const state = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: [],
      target: { kind: 'front_matter', pageKey: 'cover' },
      articlesByKey: {},
      selectedComponentId: null,
    });

    expect(state.upperPane).toEqual({
      kind: 'settings_page',
      contextSection: 'cover',
      isFrontMatterPage: true,
      frontMatterSurfaceMode: 'page_visual',
      showGlobalFamilyFooter: false,
    });
    expect(state.fixedPageKey).toBe('cover');
    expect(state.bottomComponents.map((s) => s.id)).toContain('cover.title');
    expect(resolveInspectorEscapeAction(state)).toEqual({ type: 'none' });
  });

  it('选中画布组件时上半区互斥切换为 component_detail，保留下半区组件清单且 Esc 返回页面设置', () => {
    const book = makeTestBook();
    const state = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: [],
      target: { kind: 'front_matter', pageKey: 'cover' },
      articlesByKey: {},
      selectedComponentId: 'cover.title',
    });

    expect(state.upperPane.kind).toBe('component_detail');
    if (state.upperPane.kind === 'component_detail') {
      expect(state.upperPane.spec.id).toBe('cover.title');
    }
    expect(state.bottomComponents.length).toBeGreaterThan(0);
    expect(resolveInspectorEscapeAction(state)).toEqual({
      type: 'clear_component',
    });
  });

  it('封二/封三/总目/检索表/谱文无画布可点击组件，下半区清单自动为空', () => {
    const book = makeTestBook();
    const edition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      resolvedHall: '聚兴堂',
    });

    const coverInside = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: edition.pages ?? [],
      target: { kind: 'front_matter', pageKey: 'cover_inside' },
      articlesByKey: {},
    });
    expect(coverInside.upperPane.kind).toBe('settings_page');
    expect(coverInside.bottomComponents).toEqual([]);

    const tocState = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: edition.pages ?? [],
      target: { kind: 'toc' },
      articlesByKey: {},
      canEditFamilyLayout: true,
    });
    expect(tocState.upperPane.kind).toBe('family_style');
    if (tocState.upperPane.kind === 'family_style') {
      expect(tocState.upperPane.editable).toBe(true);
      expect(tocState.upperPane.sectionPageCount).toBeGreaterThanOrEqual(1);
    }
    expect(tocState.bottomComponents).toEqual([]);
  });

  it('自由组件页选中积木时 Esc 返回清除 widgetId；未选中积木时无动作', () => {
    const book = makeTestBook({
      sections: {
        ...createEmptyBookSections({ enabledFixedPages: [] }),
        volumes: [
          {
            id: 'vol-1',
            title: '正文',
            collapsed: false,
            items: [
              {
                id: 'cp-1',
                nodeType: 'canvas_page',
                displayTitle: '卷首扉图',
                gridLayout: 'single',
                widgets: [],
              },
            ],
          },
        ],
      },
    });

    const withWidget = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: [],
      target: { kind: 'canvas_page', nodeId: 'cp-1', widgetId: 'w-1' },
      articlesByKey: {},
    });
    expect(resolveInspectorEscapeAction(withWidget)).toEqual({
      type: 'clear_canvas_widget',
      nodeId: 'cp-1',
    });

    const withoutWidget = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: [],
      target: { kind: 'canvas_page', nodeId: 'cp-1' },
      articlesByKey: {},
    });
    expect(resolveInspectorEscapeAction(withoutWidget)).toEqual({
      type: 'none',
    });
  });

  it('谱文页正确汇总跨页页码范围且缺失原稿时回落 article_missing', () => {
    const articleDoc = {
      id: 'art-1',
      projectId: 'proj-1',
      title: '凡例',
      content: '<p>凡例正文</p>',
      wordCount: 120,
      createdAt: '2026-12-27T00:00:00.000Z',
      updatedAt: '2026-12-27T00:00:00.000Z',
    } as unknown as ArticleDocument;
    const book = makeTestBook({
      sections: {
        ...createEmptyBookSections({ enabledFixedPages: [] }),
        volumes: [
          {
            id: 'vol-1',
            title: '卷首',
            collapsed: false,
            items: [
              {
                id: 'node-art-1',
                nodeType: 'article',
                sourceArticleId: 'art-1',
                sourceTitle: '凡例',
                displayTitle: '修谱凡例',
              },
            ],
          },
        ],
      },
    });

    const state = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: [
        {
          pageNo: 3,
          type: 'article',
          title: '修谱凡例',
          sourceNodeId: 'node-art-1',
          sectionCode: 'body',
          headerTitle: '修谱凡例',
          eyebrowTitle: '陈氏宗谱',
          hallName: '聚兴堂',
        },
        {
          pageNo: 4,
          type: 'article',
          title: '修谱凡例',
          sourceNodeId: 'node-art-1',
          sectionCode: 'body',
          headerTitle: '修谱凡例',
          eyebrowTitle: '陈氏宗谱',
          hallName: '聚兴堂',
        },
      ],
      target: { kind: 'article', nodeId: 'node-art-1', articleId: 'art-1' },
      articlesByKey: { 'art-1': articleDoc },
    });

    expect(state.upperPane.kind).toBe('article');
    if (state.upperPane.kind === 'article') {
      expect(state.upperPane.pageRangeLabel).toBe('第 3–4 页');
      expect(state.upperPane.volumeTitle).toBe('正文');
    }

    const missing = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: [],
      target: { kind: 'article', nodeId: 'node-art-1', articleId: 'art-1' },
      articlesByKey: {},
    });
    expect(missing.upperPane).toEqual({
      kind: 'article_missing',
      nodeId: 'node-art-1',
    });
  });

  it('装帧页选中用户添加的标准组件（widget:<id>）时切换至 front_matter_widget 并支持 Esc 清除', () => {
    const book = makeTestBook();
    const state = resolveBookInspectorState({
      projectId: 'proj-1',
      book,
      layout: book.layoutConfig,
      compiledPages: [],
      target: { kind: 'front_matter', pageKey: 'cover_inside' },
      articlesByKey: {},
      selectedComponentId: 'widget:fm-w-1',
    });
    expect(state.upperPane).toEqual({
      kind: 'front_matter_widget',
      pageKey: 'cover_inside',
      widgetId: 'fm-w-1',
    });
    expect(resolveInspectorEscapeAction(state)).toEqual({
      type: 'clear_component',
    });
  });
});
