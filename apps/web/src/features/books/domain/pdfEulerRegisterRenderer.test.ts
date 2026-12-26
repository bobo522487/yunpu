import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, resolveBookProseTypography } from '@yunpu/shared';
import type { BookLayoutConfig, CompiledLineageEntry } from '../types';
import { EULER_CHILDREN_SLOT_TOKEN } from '../../lineage/domain/biography/facts';
import { buildEulerRegisterPages } from './eulerRegisterLayout';
import type { LineageTablePageScene } from './bookPageScene';
import * as pdfPrimitives from './pdfCanvasPrimitives';
import { drawLineageTablePage } from './pdfLineageRenderer';
import { RecordingDrawContext } from './recordingDrawContext';

function makeEulerLayout(
  overrides?: Partial<BookLayoutConfig>,
): BookLayoutConfig {
  return {
    ...DEFAULT_BOOK_LAYOUT,
    lineageStyle: 'euler',
    bindingStyle: 'thread',
    openDirection: 'right',
    paperSize: 'thread_185x290',
    headerStyle: 'style_1',
    generationTitleBorderStyle: 'style_8',
    lineageTreeGenerations: 5,
    showBiography: true,
    photoDisplayMode: 'none',
    ...overrides,
  };
}

function makeMeasureCtx(): CanvasRenderingContext2D {
  return {
    font: '',
    measureText: (text: string) => ({ width: text.length * 10 }),
  } as unknown as CanvasRenderingContext2D;
}

describe('pdfLineageRenderer: euler_vertical_grid', () => {
  it('draws plaques on window page 0, omits on left continuation page, emits 续 badge, and aligns father/child X', async () => {
    const layout = makeEulerLayout();
    const longBio =
      '聚元公生于光绪二年四月初一巳时，历任楼地小学首任校长，为人乐善好施，乡里称贤。'.repeat(
        6,
      );
    const entries: CompiledLineageEntry[] = [
      {
        id: 'g1',
        name: '聚元',
        generation: 13,
        summaryText: longBio,
        childrenNames: ['裕丰'],
      },
      {
        id: 'g2',
        name: '裕丰',
        generation: 14,
        summaryText: '长子简传。',
        childrenNames: [],
      },
    ];
    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: new Map([
        ['g1', null],
        ['g2', 'g1'],
      ]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 2,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
    });

    expect(res.pages.length).toBeGreaterThanOrEqual(2);

    const box = { x: 40, y: 40, w: 620, h: 980 };
    const ctx0 = new RecordingDrawContext(makeMeasureCtx(), 740, 1160, 524, false);
    const scene0: LineageTablePageScene = {
      kind: 'lineage_table',
      generationTitleBorderStyle: 'style_8',
      variant: 'euler_vertical_grid',
      title: '',
      genRangeLabel: '',
      showBiography: true,
      photoDisplayMode: 'none',
      minGen: 13,
      classicalTierCount: 5,
      groups: [],
      classicalEntries: [],
      typography: resolveBookProseTypography(layout),
      eulerGridPage: res.pages[0].eulerGridPage,
    };
    await drawLineageTablePage(ctx0, box, scene0, layout, 4);
    const ops0 = ctx0.getOps();
    const texts0 = ops0.filter(
      (op): op is Extract<(typeof ops0)[number], { op: 'text' }> =>
        op.op === 'text',
    );

    // Pure Chinese generation labels rendered without 第
    expect(texts0.some((t) => t.text === '十')).toBe(true);
    expect(texts0.some((t) => t.text === '第')).toBe(false);

    // Father (聚) and first child (裕) share identical x coordinate and fixed 12pt (小四) size including plaque
    const fatherChar = texts0.find((t) => t.text === '聚');
    const childChar = texts0.find((t) => t.text === '裕');
    expect(fatherChar).toBeDefined();
    expect(childChar).toBeDefined();
    expect(Math.abs(fatherChar!.x - childChar!.x)).toBeLessThan(0.05);
    expect(fatherChar!.fontSizePt).toBeCloseTo(12, 0);
    const bioChar = texts0.find((t) => t.text === '光');
    expect(bioChar).toBeDefined();
    expect(bioChar!.fontSizePt).toBeCloseTo(12, 0);
    const plaqueChar = texts0.find((t) => t.text === '十');
    expect(plaqueChar).toBeDefined();
    expect(plaqueChar!.fontSizePt).toBeCloseTo(12, 0);

    // Red style_8 plaque fill (#dc1414) appears on window page 0
    expect(
      ops0.some(
        (op) =>
          (op.op === 'path' || op.op === 'rect') &&
          String(op.fill ?? '').toLowerCase() === '#dc1414',
      ),
    ).toBe(true);

    // No full-height vertical divider line near plaque column (scale = widthPt / pixelW)
    const scale = 524 / 740;
    const tallVerticalLines = ops0.filter((op) => {
      if (op.op !== 'path' || !op.cmds) return false;
      const move = op.cmds.find((c) => c.t === 'M');
      const line = op.cmds.find((c) => c.t === 'L');
      if (!move || !line) return false;
      const isVertical = Math.abs(move.x - line.x) < 0.5;
      const spansFullHeight = Math.abs(line.y - move.y) > box.h * scale * 0.85;
      const insideRightStrip =
        move.x > (box.x + box.w * 0.8) * scale &&
        move.x < (box.x + box.w - 1) * scale;
      return isVertical && spansFullHeight && insideRightStrip;
    });
    expect(tallVerticalLines).toHaveLength(0);

    // Page 1 (spread left continuation): no plaques, renders 续 micro-badge
    const ctx1 = new RecordingDrawContext(makeMeasureCtx(), 740, 1160, 524, false);
    const scene1: LineageTablePageScene = {
      ...scene0,
      eulerGridPage: res.pages[1].eulerGridPage,
    };
    await drawLineageTablePage(ctx1, box, scene1, layout, 4);
    const ops1 = ctx1.getOps();
    const texts1 = ops1.filter(
      (op): op is Extract<(typeof ops1)[number], { op: 'text' }> =>
        op.op === 'text',
    );
    expect(texts1.some((t) => t.text === '续')).toBe(true);
    // Red style_8 plaque fill (#dc1414) must NOT appear when showTierPlaques is false
    expect(
      ops1.some(
        (op) =>
          (op.op === 'path' || op.op === 'rect') &&
          String(op.fill ?? '').toLowerCase() === '#dc1414',
      ),
    ).toBe(false);
  });

  it('preloads and draws inline_euler avatar images and respects translated continuationBadgeLabel', async () => {
    const fakeImg = {
      currentSrc: 'https://example.com/avatar.jpg',
      naturalWidth: 200,
      naturalHeight: 250,
      width: 200,
      height: 250,
    } as unknown as HTMLImageElement;
    const spy = vi.spyOn(pdfPrimitives, 'loadImage').mockResolvedValue(fakeImg);

    const layout = makeEulerLayout({ photoDisplayMode: 'inline_euler' });
    const res = buildEulerRegisterPages({
      entries: [
        {
          id: 'a1',
          name: '聚元',
          generation: 13,
          avatarUrl: 'https://example.com/avatar.jpg',
          summaryText: '生平简传。'.repeat(24),
          childrenNames: [],
        },
      ],
      parentByPersonId: new Map([['a1', null]]),
      layout,
      showBiography: true,
      photoDisplayMode: 'inline_euler',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });

    const box = { x: 40, y: 40, w: 620, h: 980 };
    const ctx0 = new RecordingDrawContext(makeMeasureCtx(), 740, 1160, 524, false);
    const scene0: LineageTablePageScene = {
      kind: 'lineage_table',
      generationTitleBorderStyle: 'style_8',
      variant: 'euler_vertical_grid',
      title: '',
      genRangeLabel: '',
      showBiography: true,
      photoDisplayMode: 'inline_euler',
      minGen: 13,
      classicalTierCount: 5,
      groups: [],
      classicalEntries: [],
      typography: resolveBookProseTypography(layout),
      eulerGridPage: {
        ...res.pages[0].eulerGridPage,
        continuationBadgeLabel: '續',
      },
    };
    await drawLineageTablePage(ctx0, box, scene0, layout, 4);
    expect(spy).toHaveBeenCalledWith('https://example.com/avatar.jpg');
    expect(ctx0.getOps().some((op) => op.op === 'image')).toBe(true);

    if (res.pages[1]) {
      const ctx1 = new RecordingDrawContext(makeMeasureCtx(), 740, 1160, 524, false);
      await drawLineageTablePage(
        ctx1,
        box,
        {
          ...scene0,
          eulerGridPage: {
            ...res.pages[1].eulerGridPage,
            continuationBadgeLabel: '續',
          },
        },
        layout,
        4,
      );
      expect(
        ctx1
          .getOps()
          .some((op) => op.op === 'text' && op.text === '續'),
      ).toBe(true);
    }

    spy.mockRestore();
  });

  it('rotates ASCII digits and parentheses 90deg clockwise in euler_vertical_grid PDF (GB/T 15835)', async () => {
    const layout = makeEulerLayout();
    const res = buildEulerRegisterPages({
      entries: [
        {
          id: 'd1',
          name: '聚元',
          generation: 13,
          summaryText: '70岁，(1189)生。',
          childrenNames: [],
        },
      ],
      parentByPersonId: new Map([['d1', null]]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 1,
      firstPageIndex: 0,
      startsWithCover: false,
      hasPageTitle: false,
    });
    const box = { x: 40, y: 40, w: 620, h: 980 };
    const ctx = new RecordingDrawContext(makeMeasureCtx(), 740, 1160, 524, false);
    await drawLineageTablePage(
      ctx,
      box,
      {
        kind: 'lineage_table',
        generationTitleBorderStyle: 'style_8',
        variant: 'euler_vertical_grid',
        title: '',
        genRangeLabel: '',
        showBiography: true,
        photoDisplayMode: 'none',
        minGen: 13,
        classicalTierCount: 5,
        groups: [],
        classicalEntries: [],
        typography: resolveBookProseTypography(layout),
        eulerGridPage: res.pages[0].eulerGridPage,
      },
      layout,
      4,
    );
    const texts = ctx
      .getOps()
      .filter(
        (op): op is Extract<ReturnType<typeof ctx.getOps>[number], { op: 'text' }> =>
          op.op === 'text',
      );
    const rotated70 = texts.find((t) => t.text === '70');
    expect(rotated70?.rotateDeg).toBe(90);
    expect(rotated70?.fontSizePt).toBeCloseTo(12, 0);
    const rotatedYear = texts.find((t) => t.text === '(1189)');
    expect(rotatedYear?.rotateDeg).toBe(90);
    const uprightChar = texts.find((t) => t.text === '岁');
    expect(uprightChar?.rotateDeg).toBeUndefined();
  });

  it('draws Euler multi-child column headers, aligned names, and boxed page badge in PDF', async () => {
    const layout = makeEulerLayout();
    const entries: CompiledLineageEntry[] = [
      {
        id: 'f1',
        name: '晓文',
        generation: 15,
        summaryText: `配李氏\n${EULER_CHILDREN_SLOT_TOKEN}`,
        childrenNames: ['瑾秋', '瑾明', '瑾英'],
        childrenRefs: [
          { id: 'c1', name: '瑾秋', sex: 'male' },
          { id: 'c2', name: '瑾明', sex: 'male' },
          { id: 'c3', name: '瑾英', sex: 'female' },
        ],
        eulerChildrenConfig: { leadPrefix: '生', suffixTemplate: '[页$page]' },
      },
      { id: 'c1', name: '瑾秋', generation: 16, summaryText: '长子。', childrenNames: [] },
      { id: 'c2', name: '瑾明', generation: 16, summaryText: '次子。', childrenNames: [] },
      { id: 'c3', name: '瑾英', generation: 16, summaryText: '长女。', childrenNames: [] },
    ];
    const res = buildEulerRegisterPages({
      entries,
      parentByPersonId: new Map([
        ['f1', null],
        ['c1', 'f1'],
        ['c2', 'f1'],
        ['c3', 'f1'],
      ]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 6,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
    });
    const ctx = new RecordingDrawContext(makeMeasureCtx(), 740, 1160, 524, false);
    await drawLineageTablePage(
      ctx,
      { x: 40, y: 40, w: 620, h: 980 },
      {
        kind: 'lineage_table',
        generationTitleBorderStyle: 'style_8',
        variant: 'euler_vertical_grid',
        title: '',
        genRangeLabel: '',
        showBiography: true,
        photoDisplayMode: 'none',
        minGen: 15,
        classicalTierCount: 5,
        groups: [],
        classicalEntries: [],
        typography: resolveBookProseTypography(layout),
        eulerGridPage: res.pages[0].eulerGridPage,
      },
      layout,
      4,
    );
    const ops = ctx.getOps();
    const texts = ops.filter(
      (op): op is Extract<(typeof ops)[number], { op: 'text' }> => op.op === 'text',
    );
    expect(texts.some((t) => t.text === '页6')).toBe(true);
    expect(texts.filter((t) => t.text === '瑾').length).toBeGreaterThanOrEqual(6);
    expect(ops.some((op) => op.op === 'rect' && op.stroke != null)).toBe(true);
  });

  it('renders euler_horizontal_grid PDF with left-side tier plaques and left-to-right horizontal lines (ADR-0192)', async () => {
    const layout = makeEulerLayout({
      lineageStyle: 'modern_double',
      registerStyle: 'euler_grid',
      registerDirection: 'horizontal',
    });
    const res = buildEulerRegisterPages({
      entries: [
        {
          id: 'p1',
          name: '明远',
          generation: 15,
          summaryText: '生于民国初年，性情温厚，勤于耕读。',
          childrenNames: ['建国'],
        },
        {
          id: 'p2',
          name: '建国',
          generation: 16,
          summaryText: '明远长子。',
          childrenNames: [],
        },
      ],
      parentByPersonId: new Map([
        ['p1', null],
        ['p2', 'p1'],
      ]),
      layout,
      showBiography: true,
      photoDisplayMode: 'none',
      firstPageNo: 6,
      firstPageIndex: 1,
      startsWithCover: true,
      hasPageTitle: false,
      direction: 'horizontal',
    });
    const ctx = new RecordingDrawContext(makeMeasureCtx(), 740, 1160, 524, false);
    await drawLineageTablePage(
      ctx,
      { x: 40, y: 40, w: 620, h: 980 },
      {
        kind: 'lineage_table',
        generationTitleBorderStyle: 'style_1',
        variant: 'euler_horizontal_grid',
        title: '',
        genRangeLabel: '',
        showBiography: true,
        photoDisplayMode: 'none',
        minGen: 15,
        classicalTierCount: 5,
        groups: [],
        classicalEntries: [],
        typography: resolveBookProseTypography(layout),
        eulerGridPage: res.pages[0].eulerGridPage,
      },
      layout,
      4,
    );
    const ops = ctx.getOps();
    const texts = ops.filter(
      (op): op is Extract<(typeof ops)[number], { op: 'text' }> => op.op === 'text',
    );
    const nameOp = texts.find((t) => t.text === '明远');
    expect(nameOp).toBeTruthy();
    expect(nameOp!.x).toBeGreaterThan(40);
    expect(nameOp!.x).toBeLessThan(660);
    expect(texts.some((t) => t.text.includes('生于民国'))).toBe(true);
    // 左侧世数牌应位于 x < 110 的左栏内
    const plaqueOp = texts.find((t) => t.text === '十五世' || t.text === '十');
    expect(plaqueOp).toBeTruthy();
    expect(plaqueOp!.x).toBeLessThan(110);
  });
});
