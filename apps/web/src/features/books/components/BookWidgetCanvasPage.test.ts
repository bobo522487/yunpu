import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import { compileBookEdition } from '../bookCompiler';
import { applyBookCatalogCommand } from '../domain/bookCatalog';
import { buildPageRenderScene, type CanvasPageScene } from '../domain/bookPageScene';
import {
  BOOK_CANVAS_PAGE_TEMPLATES,
  BOOK_WIDGET_DEFINITIONS,
  createBookWidgetInstance,
  createCanvasPageNode,
} from '../domain/bookWidgetRegistry';
import {
  isSameWorkspaceTarget,
  resolveChecklistKeyFromTarget,
  resolveTargetBreadcrumb,
  resolveTargetFromChecklistKey,
  resolveTargetFromCompiledPage,
  serializeWorkspaceNodeParam,
} from '../domain/bookWorkspaceSelection';
import { drawCanvasPage } from '../domain/pdfCanvasPageRenderer';
import type { BookRecord, CompiledPage } from '../types';

function makeTestBook(): BookRecord {
  return {
    id: 'book-canvas-1',
    projectId: 'proj-1',
    bookName: '陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '义门堂',
    volumeNo: '卷一',
    editor: '陈博',
    compilationDate: '丙午年',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    seq: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

describe('P1 BookWidgetRegistry & Canvas Page (ADR-0202)', () => {
  it('registers all 6 genealogy widgets and 3 starter page templates', () => {
    expect(BOOK_WIDGET_DEFINITIONS.map((d) => d.type)).toEqual([
      'heading_plaque',
      'rich_text',
      'family_stats',
      'timeline',
      'qr_card',
      'seal_divider',
    ]);
    expect(BOOK_CANVAS_PAGE_TEMPLATES.map((t) => t.id)).toEqual([
      'family_overview',
      'chronicle',
      'blank',
    ]);

    const overview = createCanvasPageNode('family_overview', '陈氏家族概况');
    expect(overview.nodeType).toBe('canvas_page');
    expect(overview.displayTitle).toBe('陈氏家族概况');
    expect(overview.gridLayout).toBe('hero_two_col');
    expect(overview.widgets.length).toBeGreaterThanOrEqual(4);
  });

  it('adds and updates canvas_page nodes via catalog commands', () => {
    const baseSections = createEmptyBookSections();
    const pageNode = createCanvasPageNode('chronicle');

    const afterAdd = applyBookCatalogCommand(baseSections, {
      type: 'add_canvas_page',
      volumeId: 'body',
      node: pageNode,
    }).sections;
    const bodyVol = afterAdd.volumes?.find((v) => v.id === 'body') ?? afterAdd.body;
    expect(bodyVol?.items.some((i) => i.id === pageNode.id)).toBe(true);

    const extraWidget = createBookWidgetInstance('qr_card');
    const afterUpdate = applyBookCatalogCommand(afterAdd, {
      type: 'update_canvas_page',
      nodeId: pageNode.id,
      updates: {
        displayTitle: '修谱纪事年表',
        gridLayout: 'two_col',
        widgets: [...pageNode.widgets, extraWidget],
      },
    }).sections;
    const updatedVol =
      afterUpdate.volumes?.find((v) => v.id === 'body') ?? afterUpdate.body;
    const updatedNode = updatedVol?.items.find((i) => i.id === pageNode.id);
    expect(updatedNode?.nodeType).toBe('canvas_page');
    if (updatedNode?.nodeType === 'canvas_page') {
      expect(updatedNode.displayTitle).toBe('修谱纪事年表');
      expect(updatedNode.gridLayout).toBe('two_col');
      expect(updatedNode.widgets.some((w) => w.id === extraWidget.id)).toBe(
        true,
      );
    }
  });

  it('compiles canvas_page with live family stats, TOC entry, and Web render scene', () => {
    const book = makeTestBook();
    const pageNode = createCanvasPageNode('family_overview', '宗族概况');
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_canvas_page',
      volumeId: 'body',
      node: pageNode,
    }).sections;

    const edition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      resolvedHall: '义门堂',
    });
    const pages = edition.pages ?? [];

    const canvasPage = pages.find(
      (p) => p.type === 'canvas_page' && p.sourceNodeId === pageNode.id,
    );
    expect(canvasPage).toBeDefined();
    expect(canvasPage?.canvasPage?.gridLayout).toBe('hero_two_col');
    expect(canvasPage?.canvasPage?.stats).toEqual({
      members: 0,
      generations: 0,
      charts: 0,
      articles: 0,
    });

    const tocPage = pages.find((p) => p.type === 'toc');
    expect(
      tocPage?.tocEntries?.some((entry) => entry.title === '宗族概况'),
    ).toBe(true);

    const scene = buildPageRenderScene({
      page: canvasPage as CompiledPage,
      book,
      layout: book.layoutConfig,
      resolvedHall: '义门堂',
    });
    expect(scene.body.kind).toBe('canvas_page');
    if (scene.body.kind === 'canvas_page') {
      expect(scene.body.widgets.length).toBe(pageNode.widgets.length);
    }
  });

  it('supports bidirectional workspace selection for canvas_page and widgetId', () => {
    const book = makeTestBook();
    const pageNode = createCanvasPageNode('family_overview', '宗族概况');
    book.sections = applyBookCatalogCommand(book.sections, {
      type: 'add_canvas_page',
      volumeId: 'body',
      node: pageNode,
    }).sections;
    const firstWidgetId = pageNode.widgets[0]?.id;

    const target = {
      kind: 'canvas_page' as const,
      nodeId: pageNode.id,
      widgetId: firstWidgetId,
    };
    expect(resolveChecklistKeyFromTarget(target)).toBe(`node:${pageNode.id}`);
    expect(serializeWorkspaceNodeParam(target)).toBe(pageNode.id);
    expect(resolveTargetFromChecklistKey(`node:${pageNode.id}`, book)).toEqual({
      kind: 'canvas_page',
      nodeId: pageNode.id,
    });
    expect(resolveTargetBreadcrumb(target, book, {})).toEqual({
      section: '正文',
      title: '宗族概况',
    });
    expect(
      resolveTargetFromCompiledPage(
        {
          pageNo: 5,
          type: 'canvas_page',
          sectionCode: 'body',
          headerTitle: '宗族概况',
          eyebrowTitle: '正文',
          hallName: '义门堂',
          title: '宗族概况',
          sourceNodeId: pageNode.id,
        },
        book,
      ),
    ).toEqual({ kind: 'canvas_page', nodeId: pageNode.id });
    expect(
      isSameWorkspaceTarget(target, {
        kind: 'canvas_page',
        nodeId: pageNode.id,
        widgetId: firstWidgetId,
      }),
    ).toBe(true);
    expect(
      isSameWorkspaceTarget(target, {
        kind: 'canvas_page',
        nodeId: pageNode.id,
      }),
    ).toBe(false);
  });

  it('renders all 6 widget types in pdfCanvasPageRenderer without throwing', () => {
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      closePath: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textAlign: 'left',
      textBaseline: 'top',
    };

    const allWidgets = BOOK_WIDGET_DEFINITIONS.map((def) =>
      createBookWidgetInstance(def.type),
    );
    const scene: CanvasPageScene = {
      kind: 'canvas_page',
      title: '全组件测试页',
      gridLayout: 'hero_two_col',
      widgets: allWidgets,
      stats: { members: 128, generations: 14, charts: 3, articles: 9 },
    };

    expect(() =>
      drawCanvasPage(
        ctx as never,
        { x: 60, y: 80, w: 520, h: 760 },
        scene,
        DEFAULT_BOOK_LAYOUT,
        3.78,
      ),
    ).not.toThrow();

    expect(ctx.fillText).toHaveBeenCalled();
    expect(ctx.strokeRect).toHaveBeenCalled();
  });

  it('upholds P1 architectural contracts (ADR-0202, GLOSSARY, sidebar entry, BookWorkspace < 900 lines)', () => {
    const repoRoot = resolve(process.cwd(), '../..');
    const adr = readFileSync(
      resolve(repoRoot, 'docs/adr/ADR-0202-book-widget-registry-and-canvas-pages.md'),
      'utf-8',
    );
    expect(adr).toContain('ADR-0202');

    const glossary = readFileSync(resolve(repoRoot, 'GLOSSARY.md'), 'utf-8');
    expect(glossary).toContain('组件页（Canvas Page）');
    expect(glossary).toContain('组件注册表（Widget Registry）');

    const listPanel = readFileSync(
      resolve(
        repoRoot,
        'apps/web/src/features/books/components/BookListPanel.tsx',
      ),
      'utf-8',
    );
    expect(listPanel).toContain('新建组件页（自由拼装）');

    const workspaceSrc = readFileSync(
      resolve(
        repoRoot,
        'apps/web/src/features/books/components/BookWorkspace.tsx',
      ),
      'utf-8',
    );
    expect(workspaceSrc.split('\n').length).toBeLessThan(900);
  });
});
