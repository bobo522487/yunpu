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
  LEGACY_BOOK_WIDGET_DEFINITIONS,
  isLegacyBookWidgetType,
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
import { normalizeArticleLayoutOverride } from '../domain/bookArticleLayoutOverride';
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
  it('registers only basic widgets (text, image) and blank template while keeping legacy definitions readable (ADR-0207)', () => {
    expect(BOOK_WIDGET_DEFINITIONS.map((d) => d.type)).toEqual([
      'text',
      'image',
    ]);
    expect(BOOK_CANVAS_PAGE_TEMPLATES.map((t) => t.id)).toEqual(['blank']);
    expect(isLegacyBookWidgetType('family_stats')).toBe(true);
    expect(isLegacyBookWidgetType('text')).toBe(false);
    expect(isLegacyBookWidgetType('image')).toBe(false);

    const blankPage = createCanvasPageNode('blank', '卷首图文页');
    expect(blankPage.nodeType).toBe('canvas_page');
    expect(blankPage.displayTitle).toBe('卷首图文页');
    expect(blankPage.gridLayout).toBe('single');
    expect(blankPage.widgets.length).toBeGreaterThanOrEqual(1);
    expect(blankPage.widgets[0]?.type).toBe('text');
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
    expect(canvasPage?.canvasPage?.gridLayout).toBe('single');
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

    const allWidgets = [
      ...BOOK_WIDGET_DEFINITIONS,
      ...LEGACY_BOOK_WIDGET_DEFINITIONS,
    ].map((def) => createBookWidgetInstance(def.type));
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
    const page = {
      ...createCanvasPageNode('blank', '文祥支系源流'),
      widgets: [
        createBookWidgetInstance('text', 'r0'),
        createBookWidgetInstance('image', 'r1'),
        createBookWidgetInstance('text', 'r2'),
      ],
    };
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


describe('ADR-0207 Unified Component Inspector & Physical mm Box Model', () => {
  it('draws basic text/image widgets with absolute mm box in pdfCanvasPageRenderer', () => {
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

    const scene: CanvasPageScene = {
      kind: 'canvas_page',
      title: '基础组件测试页',
      gridLayout: 'single',
      widgets: [
        {
          id: 'w_text_abs',
          type: 'text',
          x: 20,
          y: 30,
          width: 120,
          height: 40,
          backgroundColor: '#FAF7F2',
          color: '#8C221C',
          fontFamily: 'zhaohua',
          fontSize: 20,
          textAlign: 'center',
          fontWeight: 'bold',
          fontStyle: 'italic',
          letterSpacing: 2,
          body: '敬宗收族',
        },
        {
          id: 'w_img_abs',
          type: 'image',
          x: 20,
          y: 80,
          width: 100,
          height: 60,
          imageUrl: 'preset:xuan_gold',
          imageFit: 'contain',
        },
      ],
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

    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalled();
    expect(ctx.strokeRect).toHaveBeenCalled();
  });

  it('upholds ADR-0207 docs, GLOSSARY, and inspector UI guardrails', () => {
    const repoRoot = resolve(process.cwd(), '../..');
    const adr = readFileSync(
      resolve(repoRoot, 'docs/adr/ADR-0207-unified-book-component-inspector.md'),
      'utf-8',
    );
    expect(adr).toContain('ADR-0207');

    const glossary = readFileSync(resolve(repoRoot, 'GLOSSARY.md'), 'utf-8');
    expect(glossary).toContain('标准组件（Standard Component）');
    expect(glossary).toContain('族谱组件（Genealogy Component）');

    const commonSrc = readFileSync(
      resolve(
        repoRoot,
        'apps/web/src/features/books/components/BookComponentCommonPropertySections.tsx',
      ),
      'utf-8',
    );
    const compInspectorSrc = readFileSync(
      resolve(
        repoRoot,
        'apps/web/src/features/books/components/BookCanvasComponentInspector.tsx',
      ),
      'utf-8',
    );
    const pageInspectorSrc = readFileSync(
      resolve(
        repoRoot,
        'apps/web/src/features/books/components/BookCanvasPageInspector.tsx',
      ),
      'utf-8',
    );
    const paletteSrc = readFileSync(
      resolve(
        repoRoot,
        'apps/web/src/features/books/components/BookWidgetPaletteModal.tsx',
      ),
      'utf-8',
    );

    expect(commonSrc).toContain('ComponentBoxGeometrySection');
    expect(commonSrc).toContain('ComponentAppearanceSection');
    expect(commonSrc).toContain('ComponentTextStyleSection');
    expect(commonSrc).toContain('ComponentImageFieldsSection');
    expect(compInspectorSrc).toContain('ComponentBoxGeometrySection');
    expect(compInspectorSrc).toContain('ComponentTextStyleSection');
    expect(pageInspectorSrc).toContain('ComponentImageFieldsSection');
    expect(paletteSrc).toContain('标准组件');

    for (const src of [commonSrc, compInspectorSrc, pageInspectorSrc, paletteSrc]) {
      expect(src).not.toMatch(/text-\[1[01]px\]/);
      expect(src).not.toContain('谱系');
      expect(src).not.toContain('族员');
    }
  });
});


describe('ADR-0208 Unified Page Properties (preset / direction / backgroundColor / backgroundImage)', () => {
  it('persists unified page properties via update_canvas_page and compiles into scene & PDF', () => {
    const baseSections = createEmptyBookSections();
    const blankPage = createCanvasPageNode('blank', '宗族题记');
    const added = applyBookCatalogCommand(baseSections, {
      type: 'add_canvas_page',
      sectionCode: 'preface',
      node: blankPage,
    });
    const updated = applyBookCatalogCommand(added.sections, {
      type: 'update_canvas_page',
      nodeId: blankPage.id,
      updates: {
        preset: 'title_page',
        direction: 'vertical',
        backgroundColor: '#FAF7F2',
        backgroundImage: 'preset:xuan_gold',
      },
    });

    const book: BookRecord = { ...makeTestBook(), sections: updated.sections };
    const { pages } = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
    });
    const compiled = pages.find(
      (p) => p.type === 'canvas_page' && p.sourceNodeId === blankPage.id,
    );
    expect(compiled?.canvasPage?.preset).toBe('title_page');
    expect(compiled?.canvasPage?.direction).toBe('vertical');
    expect(compiled?.canvasPage?.backgroundColor).toBe('#FAF7F2');
    expect(compiled?.canvasPage?.backgroundImage).toBe('preset:xuan_gold');

    const scene = buildPageRenderScene({
      page: compiled as CompiledPage,
      book,
      layout: DEFAULT_BOOK_LAYOUT,
      allPages: pages,
    });
    expect(scene.body.kind).toBe('canvas_page');
    if (scene.body.kind === 'canvas_page') {
      expect(scene.body.direction).toBe('vertical');
      expect(scene.body.backgroundColor).toBe('#FAF7F2');
      expect(scene.body.backgroundImage).toBe('preset:xuan_gold');
      const fillRect = vi.fn();
      const ctx = {
        save: vi.fn(),
        restore: vi.fn(),
        fillRect,
        strokeRect: vi.fn(),
        fillText: vi.fn(),
        measureText: (text: string) => ({ width: text.length * 10 }),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
        fill: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
        setLineDash: vi.fn(),
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'top',
        globalAlpha: 1,
      };
      drawCanvasPage(
        ctx as never,
        { x: 10, y: 20, w: 300, h: 400 },
        scene.body,
        DEFAULT_BOOK_LAYOUT,
        3.78,
      );
      expect(fillRect).toHaveBeenCalledWith(10, 20, 300, 400);
    }
  });

  it('preserves direction, backgroundColor, and backgroundImage in normalizeArticleLayoutOverride', () => {
    const normalized = normalizeArticleLayoutOverride({
      direction: 'horizontal',
      backgroundColor: '  #F8F4EC  ',
      backgroundImage: '  preset:xuan_gold  ',
    });
    expect(normalized).toEqual({
      direction: 'horizontal',
      backgroundColor: '#F8F4EC',
      backgroundImage: 'preset:xuan_gold',
    });
    expect(
      normalizeArticleLayoutOverride({
        backgroundColor: '   ',
        backgroundImage: '',
      }),
    ).toBeUndefined();
  });
});
