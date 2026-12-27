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
  cloneBookWidgetInstance,
  cloneCanvasPageNode,
  createBookWidgetInstance,
  createCanvasPageNode,
} from '../domain/bookWidgetRegistry';
import { buildLineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { PersonDto } from '../../lineage/api';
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
  it('registers all 9 genealogy widgets and 5 starter page templates (P1 + P2)', () => {
    expect(BOOK_WIDGET_DEFINITIONS.map((d) => d.type)).toEqual([
      'heading_plaque',
      'rich_text',
      'family_stats',
      'lineage_excerpt',
      'person_roster',
      'generation_poem',
      'timeline',
      'qr_card',
      'seal_divider',
    ]);
    expect(BOOK_CANVAS_PAGE_TEMPLATES.map((t) => t.id)).toEqual([
      'family_overview',
      'branch_spotlight',
      'ancestors_gallery',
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

describe('P2 Data-Bound Widgets, DnD Reorder & Cross-Page Clipboard (ADR-0203)', () => {
  function makePerson(
    id: string,
    displayName: string,
    overrides: Partial<PersonDto> = {},
  ): PersonDto {
    return {
      id,
      projectId: 'proj-1',
      lineageId: 'chart-main',
      displayName,
      sex: 'male',
      surname: '陈',
      birthYear: 1920,
      deathYear: 1998,
      isLiving: false,
      generationWord: '文',
      relationTitle: null,
      biography: '勤勉治家，热心修谱。',
      notes: null,
      avatarKey: null,
      version: 1,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      ...overrides,
    };
  }

  it('resolves lineage_excerpt, person_roster, and generation_poem into immutable compiled snapshots', () => {
    const p1 = makePerson('p-1', '陈文祥', { birthYear: 1890, deathYear: 1965 });
    const p2 = makePerson('p-2', '陈明德', {
      birthYear: 1918,
      deathYear: 1992,
      generationWord: '明',
    });
    const p3 = makePerson('p-3', '陈志远', {
      birthYear: 1945,
      deathYear: null,
      isLiving: true,
      generationWord: '志',
    });

    const graphIndex = buildLineageGraphIndex({
      persons: [p1, p2, p3],
      relations: [
        {
          id: 'rel-1',
          fromPersonId: 'p-1',
          toPersonId: 'p-2',
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
        {
          id: 'rel-2',
          fromPersonId: 'p-2',
          toPersonId: 'p-3',
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
      ],
      projections: [
        { personId: 'p-1', primaryPath: '1', generation: 1 },
        { personId: 'p-2', primaryPath: '1.1', generation: 2 },
        { personId: 'p-3', primaryPath: '1.1.1', generation: 3 },
      ],
    });

    const book = makeTestBook();
    const wLineage = {
      ...createBookWidgetInstance('lineage_excerpt', 'le1'),
      chartId: 'chart-main',
      startMemberId: 'p-1',
      maxGenerations: 3,
    };
    const wRoster = {
      ...createBookWidgetInstance('person_roster', 'pr1'),
      chartId: 'chart-main',
      personIds: ['p-1', 'p-3'],
      columns: 2 as const,
    };
    const wPoem = {
      ...createBookWidgetInstance('generation_poem', 'gp1'),
      charsPerLine: 4 as const,
    };
    const wUnbound = createBookWidgetInstance('lineage_excerpt', 'le_empty');

    const added = applyBookCatalogCommand(book.sections, {
      type: 'add_canvas_page',
      volumeId: 'body',
      node: {
        id: 'canvas-data-1',
        nodeType: 'canvas_page',
        displayTitle: '支系与先贤',
        inToc: true,
        gridLayout: 'single',
        widgets: [wLineage, wRoster, wPoem, wUnbound],
      },
    });
    book.sections = added.sections;

    const edition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [{ id: 'chart-main', children: [], type: 'chart', data: { name: '文祥公支系' } }],
      personsByChart: { 'chart-main': [p1, p2, p3] },
      graphIndexByChart: { 'chart-main': graphIndex },
      generationWords: ['文', '明', '志', '远', '兴', '家', '立', '业'],
    });

    const compiled = edition.pages.find(
      (p) => p.type === 'canvas_page' && p.sourceNodeId === 'canvas-data-1',
    );
    expect(compiled?.canvasPage?.resolvedWidgets).toBeDefined();
    const resolved = compiled!.canvasPage!.resolvedWidgets!;

    expect(resolved[wLineage.id]?.chartName).toBe('文祥公支系');
    expect(resolved[wLineage.id]?.lineageEntries?.map((e) => e.name)).toEqual([
      '陈文祥',
      '陈明德',
      '陈志远',
    ]);
    expect(resolved[wRoster.id]?.rosterEntries?.map((e) => e.name)).toEqual([
      '陈文祥',
      '陈志远',
    ]);
    expect(resolved[wPoem.id]?.generationWords).toEqual([
      '文',
      '明',
      '志',
      '远',
      '兴',
      '家',
      '立',
      '业',
    ]);
    expect(resolved[wUnbound.id]?.emptyReason).toContain('支系');

    // Verify scene + PDF rendering parity with resolved data
    const scene = buildPageRenderScene({
      page: compiled as CompiledPage,
      book,
      layout: DEFAULT_BOOK_LAYOUT,
      resolvedHall: '义门堂',
      allPages: edition.pages,
    });
    expect(scene.body.kind).toBe('canvas_page');
    if (scene.body.kind === 'canvas_page') {
      expect(scene.body.resolvedWidgets?.[wLineage.id]?.lineageEntries?.length).toBe(3);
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
      expect(() =>
        drawCanvasPage(
          ctx as never,
          { x: 60, y: 80, w: 520, h: 760 },
          scene.body as CanvasPageScene,
          DEFAULT_BOOK_LAYOUT,
          3.78,
        ),
      ).not.toThrow();
      expect(ctx.fillText).toHaveBeenCalled();
    }
  });

  it('supports reorder_canvas_widgets, duplicate_canvas_page, and cross-page widget cloning', () => {
    const book = makeTestBook();
    const page = createCanvasPageNode('branch_spotlight', '文祥支系源流');
    const [w0, w1, w2] = page.widgets;
    expect(w0 && w1 && w2).toBeTruthy();

    const added = applyBookCatalogCommand(book.sections, {
      type: 'add_canvas_page',
      volumeId: 'body',
      node: page,
    });

    const reordered = applyBookCatalogCommand(added.sections, {
      type: 'reorder_canvas_widgets',
      nodeId: page.id,
      activeWidgetId: w2!.id,
      overWidgetId: w0!.id,
    });
    expect(reordered.changed).toBe(true);
    const bodyVol = reordered.sections.volumes?.find((v) => v.id === 'body');
    const updatedNode = bodyVol?.items.find((n) => n.id === page.id);
    expect(updatedNode?.nodeType).toBe('canvas_page');
    if (updatedNode?.nodeType === 'canvas_page') {
      expect(updatedNode.widgets.map((w) => w.id)).toEqual([
        w2!.id,
        w0!.id,
        w1!.id,
      ]);
    }

    const duped = applyBookCatalogCommand(reordered.sections, {
      type: 'duplicate_canvas_page',
      nodeId: page.id,
      newNodeId: 'canvas_copy_1',
    });
    expect(duped.changed).toBe(true);
    const dupBody = duped.sections.volumes?.find((v) => v.id === 'body');
    const copyNode = dupBody?.items.find((n) => n.id === 'canvas_copy_1');
    expect(copyNode?.nodeType).toBe('canvas_page');
    if (copyNode?.nodeType === 'canvas_page') {
      expect(copyNode.displayTitle).toBe('文祥支系源流（副本）');
      expect(copyNode.widgets.length).toBe(page.widgets.length);
      expect(copyNode.widgets[0]?.id).not.toBe(w2!.id);
    }

    const clonedWidget = cloneBookWidgetInstance(w1!, 'paste_1');
    expect(clonedWidget.id).toBe(`w_${w1!.type}_paste_1`);
    expect(clonedWidget.type).toBe(w1!.type);
    const clonedPage = cloneCanvasPageNode(page, 'pclone');
    expect(clonedPage.id).toBe('canvas_pclone');
  });

  it('upholds P2 architectural contracts (ADR-0203 & GLOSSARY)', () => {
    const repoRoot = resolve(process.cwd(), '../..');
    const adr = readFileSync(
      resolve(repoRoot, 'docs/adr/ADR-0203-book-data-bound-widgets-and-dnd-layout.md'),
      'utf-8',
    );
    expect(adr).toContain('ADR-0203');

    const glossary = readFileSync(resolve(repoRoot, 'GLOSSARY.md'), 'utf-8');
    expect(glossary).toContain('数据绑定组件（Data-Bound Widget）');
    expect(glossary).toContain('组件编译快照（Canvas Widget Resolved Snapshot）');
    expect(glossary).toContain('跨页组件剪贴板（Cross-Page Widget Clipboard）');
  });
});
