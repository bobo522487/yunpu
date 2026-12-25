import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BOOK_LAYOUT,
  resolveBookProseTypography,
} from '@yunpu/shared';
import { CompiledLineageTreeBody } from '../components/CompiledLineageTreeBody';
import type { LineageTreePageScene } from './bookPageScene';
import {
  buildEulerVerticalDiaoxianWindows,
  computeVerticalDiaoxianLayout,
  resolveCrossPageBusSpan,
  resolveDiaoxianNodeCaptions,
  stripClanSurnameForChart,
  type DiaoxianPerson,
} from './diaoxianLayout';
import { drawLineageTreePage } from './pdfLineageTreeRenderer';
import { RecordingDrawContext } from './recordingDrawContext';

function makeWideFiveGenTree(): DiaoxianPerson[] {
  const persons: DiaoxianPerson[] = [
    { id: 'g1-a', name: '志光', sex: 'male', generation: 29, fatherId: null, shixiPageRef: 53 },
    { id: 'g2-a', name: '元青', sex: 'male', generation: 30, fatherId: 'g1-a', shixiPageRef: 54 },
    { id: 'g2-b', name: '元红', sex: 'male', generation: 30, fatherId: 'g1-a', shixiPageRef: 54 },
  ];
  for (let i = 1; i <= 5; i += 1) {
    persons.push({
      id: `g3-a${i}`,
      name: `仲${i}`,
      sex: i === 2 ? 'female' : 'male',
      generation: 31,
      fatherId: 'g2-a',
      shixiPageRef: 57 + i,
    });
  }
  for (let i = 1; i <= 4; i += 1) {
    persons.push({
      id: `g3-b${i}`,
      name: `季${i}`,
      sex: 'male',
      generation: 31,
      fatherId: 'g2-b',
      shixiPageRef: 62 + i,
    });
  }
  return persons;
}

describe('Euler vertical lineage chart (ADR-0186)', () => {
  it('strips clan surname while keeping foreign surnames and single-character names', () => {
    expect(stripClanSurnameForChart('陈志光', '陈')).toBe('志光');
    expect(stripClanSurnameForChart('陈明', '陈')).toBe('明');
    expect(stripClanSurnameForChart('李氏', '陈')).toBe('李氏');
    expect(stripClanSurnameForChart('陈', '陈')).toBe('陈');
    expect(stripClanSurnameForChart('欧阳修', '欧阳')).toBe('修');
  });

  it('slices wide 5-gen windows continuously with ZERO duplicated parents and cross-page buses', () => {
    const persons = makeWideFiveGenTree();
    const slices = buildEulerVerticalDiaoxianWindows({
      persons,
      genCount: 5,
      colsWithPlaque: 4,
      colsWithoutPlaque: 5,
      resolveShowTierPlaques: (winPageIdx) => winPageIdx % 2 === 0,
    });

    expect(slices.length).toBeGreaterThanOrEqual(2);
    // Every person appears in EXACTLY one slice (zero duplicated parents)
    const seen = new Map<string, number>();
    for (const s of slices) {
      expect(s.generations).toEqual([29, 30, 31]);
      for (const p of s.persons) {
        seen.set(p.id, (seen.get(p.id) ?? 0) + 1);
      }
    }
    for (const p of persons) {
      expect(seen.get(p.id)).toBe(1);
    }

    // Spread right page shows plaques, adjacent left continuation hides plaques
    expect(slices[0]!.showTierPlaques).toBe(true);
    expect(slices[1]!.showTierPlaques).toBe(false);

    // Cross-page bus emitted as to_left on page 0 and from_right/through on continuation
    const p0Buses = slices[0]!.crossPageBuses ?? [];
    const p1Buses = slices[1]!.crossPageBuses ?? [];
    expect(p0Buses.some((b) => b.flow === 'to_left' && b.parentOnThisPage)).toBe(true);
    expect(
      p1Buses.some(
        (b) =>
          (b.flow === 'from_right' || b.flow === 'through') && !b.parentOnThisPage,
      ),
    ).toBe(true);
  });

  it('resolves compact Arabic mutual page refs and hides redundant notes in Euler mode', () => {
    const topCont = resolveDiaoxianNodeCaptions({
      person: {
        id: 'a',
        name: '志光',
        generation: 29,
        fatherId: null,
        shixiPageRef: 53,
        continuationFromPageRef: 7,
        inlineBriefBio: '应隐藏的小传',
        kinshipNote: '应隐藏的注记',
      },
      direction: 'vertical',
      pageNumberStyle: 'chinese',
      showSpouse: false,
      isEulerClassic: true,
    });
    expect(topCont.continuationBack).toEqual({ pageNo: 7, label: '︵接7页︶' });
    expect(topCont.bookPageRef).toEqual({ pageNo: 53, label: '53' });
    expect(topCont.inlineBriefBio).toBeNull();
    expect(topCont.kinshipNote).toBeNull();
    expect(topCont.bottomCaption).toBeNull();

    // Terminal tier-5 node with forward continuation shows ︵转Y页︶ without book-page badge
    const bottomFwd = resolveDiaoxianNodeCaptions({
      person: {
        id: 'b',
        name: '尊福',
        generation: 33,
        fatherId: 'a',
        shixiPageRef: 70,
        continuationPageRef: 10,
      },
      direction: 'vertical',
      pageNumberStyle: 'chinese',
      showSpouse: false,
      isEulerClassic: true,
    });
    expect(bottomFwd.continuationForward).toEqual({
      pageNo: 10,
      label: '︵转10页︶',
    });
    expect(bottomFwd.bookPageRef).toBeNull();
  });

  it('renders borderless Euler Web preview with top tier dotless, sub-tier gender dots, red lines, and cross-page bus', () => {
    const persons = makeWideFiveGenTree();
    const slices = buildEulerVerticalDiaoxianWindows({
      persons,
      genCount: 5,
      colsWithPlaque: 4,
      colsWithoutPlaque: 5,
      resolveShowTierPlaques: (winPageIdx) => winPageIdx % 2 === 0,
    });
    const scene0: LineageTreePageScene = {
      kind: 'lineage_tree',
      title: '',
      direction: 'vertical',
      variant: 'style_1',
      chartGeometry: 'euler_grid',
      eulerChartMode: 'split',
      generationsPerPage: 5,
      showSpouse: false,
      typography: resolveBookProseTypography(DEFAULT_BOOK_LAYOUT),
      persons: slices[0]!.persons.map((p) => ({
        ...p,
        ...(p.generation === 29 ? { continuationFromPageRef: 7 } : {}),
      })),
      generations: slices[0]!.generations,
      crossPageBuses: slices[0]!.crossPageBuses,
      showTierPlaques: slices[0]!.showTierPlaques,
    };

    const html0 = renderToStaticMarkup(
      React.createElement(CompiledLineageTreeBody, {
        body: scene0,
        pageNumberStyle: 'chinese',
      }),
    );

    // No horizontal tier dividers (Q1)
    expect(html0).not.toContain('data-testid="euler-tier-divider"');
    // Red connector lines preserved (Q1 override)
    expect(html0).toContain('stroke="#c81e1e"');
    // Cross-page bus rendered extending to left edge
    expect(html0).toContain('data-testid="diaoxian-cross-page-bus"');
    expect(html0).toContain('data-bus-flow="to_left"');
    // Bracketed continuation ref rotates digits 90° clockwise per GB/T 15835 §13 (no text-combine-upright)
    expect(html0).toContain('data-testid="diaoxian-continuation-back"');
    expect(html0).toContain('text-orientation:mixed');
    expect(html0).not.toContain('text-combine-upright');
    expect(html0).toContain('data-testid="diaoxian-book-page-ref"');
    // Plaques shown on right page
    expect(html0).toContain('data-euler-show-plaques="true"');

    // Left continuation page omits plaques
    const scene1: LineageTreePageScene = {
      ...scene0,
      persons: slices[1]!.persons,
      crossPageBuses: slices[1]!.crossPageBuses,
      showTierPlaques: slices[1]!.showTierPlaques,
    };
    const html1 = renderToStaticMarkup(
      React.createElement(CompiledLineageTreeBody, {
        body: scene1,
        pageNumberStyle: 'chinese',
      }),
    );
    expect(html1).toContain('data-euler-show-plaques="false"');
    expect(html1).toContain('data-testid="diaoxian-cross-page-bus"');
  });

  it('draws borderless Euler PDF DisplayList with red bus extending to page edge and no top-tier circle', () => {
    const persons = makeWideFiveGenTree();
    const slices = buildEulerVerticalDiaoxianWindows({
      persons,
      genCount: 5,
      colsWithPlaque: 4,
      colsWithoutPlaque: 5,
      resolveShowTierPlaques: (winPageIdx) => winPageIdx % 2 === 0,
    });
    const measureCtx = {
      font: '12px serif',
      measureText: (t: string) => ({ width: Array.from(t).length * 8 }) as TextMetrics,
    };
    const ctx = new RecordingDrawContext(measureCtx, 699, 1096, 524);
    drawLineageTreePage(
      ctx,
      { x: 40, y: 40, w: 600, h: 900 },
      {
        kind: 'lineage_tree',
        title: '',
        direction: 'vertical',
        variant: 'style_1',
        chartGeometry: 'euler_grid',
        eulerChartMode: 'split',
        generationsPerPage: 5,
        showSpouse: false,
        typography: resolveBookProseTypography(DEFAULT_BOOK_LAYOUT),
        persons: slices[0]!.persons,
        generations: slices[0]!.generations,
        crossPageBuses: slices[0]!.crossPageBuses,
        showTierPlaques: true,
      },
      DEFAULT_BOOK_LAYOUT,
      3.78,
    );

    const ops = ctx.getOps();
    const pxToPt = 524 / 699;
    // Red stroke path reaches the left edge box.x = 40
    const touchesLeftEdge = ops.some(
      (op) =>
        op.op === 'path' &&
        op.stroke === '#c81e1e' &&
        op.cmds.some(
          (c) =>
            (c.t === 'L' || c.t === 'M') &&
            Math.abs(c.x - 40 * pxToPt) < 1.5,
        ),
    );
    expect(touchesLeftEdge).toBe(true);
    // No outer black border stroke around the full box (40,40,600,900)
    const hasOuterGridBorder = ops.some(
      (op) =>
        op.op === 'rect' &&
        op.stroke === '#1c1815' &&
        Math.abs(op.w - 600 * pxToPt) < 2,
    );
    expect(hasOuterGridBorder).toBe(false);
  });

  it('reserves left extent for spouses in Euler mode so left neighbors do not collide', () => {
    const persons: DiaoxianPerson[] = [
      { id: 'root', name: '甲', sex: 'male', generation: 1, fatherId: null },
      {
        id: 'elder',
        name: '乙',
        sex: 'male',
        generation: 2,
        fatherId: 'root',
        spouses: [
          { prefix: '配', name: '王氏' },
          { prefix: '继', name: '李氏' },
        ],
      },
      { id: 'younger', name: '丙', sex: 'male', generation: 2, fatherId: 'root' },
    ];
    const withoutSpouse = computeVerticalDiaoxianLayout(persons, 'rtl_center', {
      showSpouse: false,
      isEulerChart: true,
    });
    const withSpouse = computeVerticalDiaoxianLayout(persons, 'rtl_center', {
      showSpouse: true,
      isEulerChart: true,
    });
    const gapWithout =
      withoutSpouse.nodeById.get('elder')!.centerRatio -
      withoutSpouse.nodeById.get('younger')!.centerRatio;
    const gapWith =
      withSpouse.nodeById.get('elder')!.centerRatio -
      withSpouse.nodeById.get('younger')!.centerRatio;
    expect(withSpouse.totalUnits).toBeGreaterThan(withoutSpouse.totalUnits);
    expect(gapWith).toBeGreaterThan(gapWithout);
  });

  it('keeps right-side pure Chinese plaques even under style_3 variant and emits edgeLabel on >=3-page spans', () => {
    const persons: DiaoxianPerson[] = [
      { id: 'root', name: '甲', sex: 'male', generation: 29, fatherId: null },
    ];
    for (let i = 1; i <= 7; i += 1) {
      persons.push({
        id: `c${i}`,
        name: `子${i}`,
        sex: 'male',
        generation: 30,
        fatherId: 'root',
      });
    }
    const slices = buildEulerVerticalDiaoxianWindows({
      persons,
      genCount: 5,
      colsWithPlaque: 2,
      colsWithoutPlaque: 2,
    });
    expect(slices.length).toBeGreaterThanOrEqual(4);
    expect(
      slices[2]!.crossPageBuses!.some((b) => b.edgeLabel === '承甲'),
    ).toBe(true);

    const html = renderToStaticMarkup(
      React.createElement(CompiledLineageTreeBody, {
        body: {
          kind: 'lineage_tree',
          title: '',
          direction: 'vertical',
          variant: 'style_3',
          chartGeometry: 'euler_grid',
          eulerChartMode: 'split',
          generationsPerPage: 5,
          showSpouse: false,
          typography: resolveBookProseTypography(DEFAULT_BOOK_LAYOUT),
          persons: slices[0]!.persons,
          generations: slices[0]!.generations,
          crossPageBuses: slices[0]!.crossPageBuses,
          showTierPlaques: true,
        },
        pageNumberStyle: 'arabic',
      }),
    );
    expect(html).toContain('二十九世');
    expect(html).not.toContain('第二十九世');
  });

  it('preserves 4-char full names and stops PDF from_right bus before right plaque edge', () => {
    const measureCtx = {
      font: '12px serif',
      measureText: (t: string) => ({ width: Array.from(t).length * 8 }) as TextMetrics,
    };
    const ctx = new RecordingDrawContext(measureCtx, 699, 1096, 524);
    drawLineageTreePage(
      ctx,
      { x: 40, y: 40, w: 600, h: 900 },
      {
        kind: 'lineage_tree',
        title: '',
        direction: 'vertical',
        variant: 'style_1',
        chartGeometry: 'euler_grid',
        eulerChartMode: 'split',
        generationsPerPage: 5,
        showSpouse: false,
        typography: resolveBookProseTypography(DEFAULT_BOOK_LAYOUT),
        persons: [
          { id: 'c-4char', name: '司马迁伯', sex: 'male', generation: 30, fatherId: 'off-page' },
        ],
        generations: [29, 30],
        crossPageBuses: [
          {
            parentId: 'off-page',
            parentName: '父',
            parentGeneration: 29,
            childGeneration: 30,
            flow: 'from_right',
            childIds: ['c-4char'],
            parentOnThisPage: false,
          },
        ],
        showTierPlaques: true,
      },
      DEFAULT_BOOK_LAYOUT,
      3.78,
    );
    const ops = ctx.getOps();
    const drawnText = ops
      .filter((op) => op.op === 'text')
      .map((op) => (op.op === 'text' ? op.text : ''))
      .join('');
    expect(drawnText).toContain('司马迁伯');

    const pxToPt = 524 / 699;
    const busPaths = ops.filter(
      (op) => op.op === 'path' && op.stroke === '#c81e1e',
    );
    const maxBusX = Math.max(
      ...busPaths.flatMap((op) =>
        op.op === 'path'
          ? op.cmds
              .filter((c): c is { t: 'M' | 'L'; x: number; y: number } => c.t === 'M' || c.t === 'L')
              .map((c) => c.x)
          : [],
      ),
    );
    // Must stop at plaque left edge, strictly less than full box right edge (640 * pxToPt)
    expect(maxBusX).toBeLessThan(620 * pxToPt);
  });

  it('rotates vertical continuation digits 90° clockwise in PDF for both Euler and non-Euler charts (GB/T 15835 §13)', () => {
    const measureCtx = {
      font: '12px serif',
      measureText: (t: string) => ({ width: Array.from(t).length * 8 }) as TextMetrics,
    };

    const eulerCtx = new RecordingDrawContext(measureCtx, 699, 1096, 524);
    drawLineageTreePage(
      eulerCtx,
      { x: 40, y: 40, w: 600, h: 900 },
      {
        kind: 'lineage_tree',
        title: '',
        direction: 'vertical',
        variant: 'style_1',
        chartGeometry: 'euler_grid',
        eulerChartMode: 'split',
        generationsPerPage: 5,
        showSpouse: false,
        typography: resolveBookProseTypography(DEFAULT_BOOK_LAYOUT),
        persons: [
          {
            id: 'root',
            name: '志光',
            sex: 'male',
            generation: 29,
            fatherId: null,
            continuationFromPageRef: 28,
          },
          {
            id: 'leaf',
            name: '尊福',
            sex: 'male',
            generation: 30,
            fatherId: 'root',
            continuationPageRef: 35,
          },
        ],
        generations: [29, 30],
        showTierPlaques: true,
      },
      DEFAULT_BOOK_LAYOUT,
      3.78,
    );
    const eulerRotated = eulerCtx
      .getOps()
      .filter((op) => op.op === 'text' && op.rotateDeg === 90)
      .map((op) => (op.op === 'text' ? op.text : ''));
    expect(eulerRotated).toContain('28');
    expect(eulerRotated).toContain('35');

    const suCtx = new RecordingDrawContext(measureCtx, 699, 1096, 524);
    drawLineageTreePage(
      suCtx,
      { x: 40, y: 40, w: 600, h: 900 },
      {
        kind: 'lineage_tree',
        title: '',
        direction: 'vertical',
        variant: 'style_1',
        chartGeometry: 'su_beads',
        eulerChartMode: 'split',
        generationsPerPage: 5,
        showSpouse: false,
        typography: resolveBookProseTypography(DEFAULT_BOOK_LAYOUT),
        persons: [
          {
            id: 'su-root',
            name: '甲',
            sex: 'male',
            generation: 1,
            fatherId: null,
            continuationFromPageRef: 3,
          },
          {
            id: 'su-leaf',
            name: '乙',
            sex: 'male',
            generation: 2,
            fatherId: 'su-root',
            continuationPageRef: 12,
          },
        ],
        generations: [1, 2],
      },
      { ...DEFAULT_BOOK_LAYOUT, pageNumberStyle: 'arabic' },
      3.78,
    );
    const suRotated = suCtx
      .getOps()
      .filter((op) => op.op === 'text' && op.rotateDeg === 90)
      .map((op) => (op.op === 'text' ? op.text : ''));
    expect(suRotated).toContain('3');
    expect(suRotated).toContain('12');

    const suHtml = renderToStaticMarkup(
      React.createElement(CompiledLineageTreeBody, {
        body: {
          kind: 'lineage_tree',
          title: '',
          direction: 'vertical',
          variant: 'style_1',
          chartGeometry: 'su_beads',
          eulerChartMode: 'split',
          generationsPerPage: 5,
          showSpouse: false,
          typography: resolveBookProseTypography(DEFAULT_BOOK_LAYOUT),
          persons: [
            {
              id: 'su-root',
              name: '甲',
              sex: 'male',
              generation: 1,
              fatherId: null,
              continuationFromPageRef: 3,
              continuationPageRef: 12,
            },
          ],
          generations: [1],
        },
        pageNumberStyle: 'arabic',
      }),
    );
    expect(suHtml).toContain('text-orientation:mixed');
  });

  it('preserves global RTL order on continuation windows so from_right and to_left cross-page buses never invert or overlap', () => {
    const persons: DiaoxianPerson[] = [
      { id: 'g9', name: '九祖', sex: 'male', generation: 9, fatherId: null },
      { id: 'g10', name: '十祖', sex: 'male', generation: 10, fatherId: 'g9' },
      { id: 'g11', name: '十一', sex: 'male', generation: 11, fatherId: 'g10' },
      { id: 'g12', name: '十二', sex: 'male', generation: 12, fatherId: 'g11' },
      { id: 's1', name: '世甲', sex: 'male', generation: 13, fatherId: 'g12' },
      { id: 's2', name: '世松', sex: 'male', generation: 13, fatherId: 'g12' },
      { id: 'd1', name: '德甲', sex: 'male', generation: 14, fatherId: 's1' },
      ...Array.from({ length: 12 }, (_, i) => ({
        id: `d1-s${i}`,
        name: `兴甲${i}`,
        sex: 'male' as const,
        generation: 15,
        fatherId: 'd1',
      })),
      { id: 'x-yi', name: '兴义', sex: 'female', generation: 15, fatherId: 'd1' },
      { id: 'x-bi', name: '兴碧', sex: 'female', generation: 15, fatherId: 'd1' },
      { id: 'x-qiong', name: '兴琼', sex: 'female', generation: 15, fatherId: 'd1' },
      { id: 'x-min', name: '兴敏', sex: 'female', generation: 15, fatherId: 'd1' },
      { id: 'df', name: '德富', sex: 'male', generation: 14, fatherId: 's1' },
      { id: 'xc', name: '兴财', sex: 'male', generation: 15, fatherId: 'df' },
      { id: 'xq', name: '兴强', sex: 'male', generation: 15, fatherId: 'df' },
      { id: 'xp', name: '兴平', sex: 'male', generation: 15, fatherId: 'df' },
      { id: 'xl', name: '兴兰', sex: 'female', generation: 15, fatherId: 'df' },
      { id: 'ls', name: '隆水', sex: 'male', generation: 16, fatherId: 'xc' },
      { id: 'lq', name: '隆琴', sex: 'male', generation: 16, fatherId: 'xc' },
      { id: 'lb', name: '隆碧', sex: 'female', generation: 16, fatherId: 'xc' },
      { id: 'lj', name: '隆琼', sex: 'female', generation: 16, fatherId: 'xc' },
      { id: 'dz', name: '德钟', sex: 'male', generation: 14, fatherId: 's2' },
      { id: 'xs', name: '兴恕', sex: 'male', generation: 15, fatherId: 'dz' },
      { id: 'hong', name: '洪', sex: 'male', generation: 16, fatherId: 'xs' },
      { id: 'jin', name: '劲', sex: 'male', generation: 16, fatherId: 'xs' },
      { id: 'bo', name: '波', sex: 'male', generation: 16, fatherId: 'xs' },
      { id: 'dz-c2', name: '兴钟2', sex: 'male', generation: 15, fatherId: 'dz' },
      { id: 'db', name: '德鈵', sex: 'male', generation: 14, fatherId: 's2' },
      { id: 'xb1', name: '兴鈵1', sex: 'male', generation: 15, fatherId: 'db' },
    ];

    const slices = buildEulerVerticalDiaoxianWindows({
      persons,
      genCount: 5,
      colsWithPlaque: 12,
      colsWithoutPlaque: 14,
    });
    const win13Slices = slices.filter((s) => s.startGen === 13);
    expect(win13Slices.length).toBeGreaterThanOrEqual(2);
    const p1 = win13Slices[1]!;
    const layout = computeVerticalDiaoxianLayout(p1.persons, 'rtl_center', {
      fixedGenerations: p1.generations,
      isEulerChart: true,
    });

    const xOf = (id: string) => layout.nodeById.get(id)!.centerRatio;
    expect(xOf('x-yi')).toBeGreaterThan(xOf('x-min'));
    expect(xOf('x-min')).toBeGreaterThan(xOf('df'));
    expect(xOf('df')).toBeGreaterThan(xOf('dz'));
    expect(xOf('df')).toBeGreaterThan(xOf('s2'));

    const busesByGen = new Map<
      number,
      Array<{ flow: string; startX: number; endX: number }>
    >();
    for (const bus of p1.crossPageBuses ?? []) {
      const parentX = layout.nodeById.get(bus.parentId)?.centerRatio ?? null;
      const childXs = bus.childIds
        .map((id) => layout.nodeById.get(id)?.centerRatio)
        .filter((v): v is number => v !== undefined);
      const span = resolveCrossPageBusSpan({
        flow: bus.flow,
        parentX,
        childXs,
        leftEdge: 0,
        rightEdge: 1,
      });
      const list = busesByGen.get(bus.parentGeneration) ?? [];
      list.push({ flow: bus.flow, startX: span.startX, endX: span.endX });
      busesByGen.set(bus.parentGeneration, list);
    }

    let pairedTierCount = 0;
    for (const spans of busesByGen.values()) {
      if (spans.length < 2) continue;
      pairedTierCount += 1;
      const sorted = [...spans].sort((a, b) => a.endX - b.endX);
      for (let i = 1; i < sorted.length; i += 1) {
        expect(sorted[i - 1]!.startX).toBeLessThan(sorted[i]!.endX);
      }
    }
    expect(pairedTierCount).toBeGreaterThanOrEqual(1);
  });
});
