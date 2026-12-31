import { describe, expect, it } from 'vitest';
import type { DiaoxianPerson } from './diaoxianLayout';
import {
  buildHorizontalLineageTreeDrawPlan,
  buildVerticalLineageTreeDrawPlan,
  computeDiaoxianFitMetrics,
  VERTICAL_TREE_NODE_METRICS,
  computeVerticalNodeAnchorMetrics,
  createPdfHorizontalTreeMetrics,
  createPdfVerticalTreeMetrics,
  createWebHorizontalTreeMetrics,
  createWebVerticalTreeMetrics,
} from './lineageTreeDrawPlan';

function makePerson(
  overrides: Partial<DiaoxianPerson> & {
    id: string;
    name: string;
    generation: number;
  },
): DiaoxianPerson {
  return {
    sex: 'male',
    fatherId: null,
    ...overrides,
  };
}

describe('lineageTreeDrawPlan — vertical draw plan (Web & PDF parity)', () => {
  const eulerPersons: DiaoxianPerson[] = [
    makePerson({ id: 'p1', name: '文祥', generation: 1 }),
    makePerson({ id: 'p2', name: '长子', generation: 2, fatherId: 'p1' }),
    makePerson({
      id: 'p3',
      name: '次子',
      generation: 2,
      fatherId: 'p1',
      isDualHeirRef: true,
    }),
    makePerson({ id: 'p4', name: '长孙', generation: 3, fatherId: 'p2' }),
  ];

  const pdfBox = { x: 40, y: 60, w: 480, h: 660 };

  it('deduplicates cross-page bus parent edges, snaps Euler midY deterministically, and flags secondary edges in both Web and PDF', () => {
    const input = {
      persons: eulerPersons,
      variant: 'style_3' as const,
      chartGeometry: 'euler_grid' as const,
      showTierPlaques: true,
      generations: [1, 2, 3],
      crossPageBuses: [
        {
          parentId: 'p1',
          parentName: '文祥',
          parentGeneration: 1,
          childGeneration: 2,
          childIds: ['p2', 'p3'],
          parentOnThisPage: true,
          flow: 'to_left' as const,
          edgeLabel: '续见左页',
        },
      ],
      pageNumberStyle: 'chinese' as const,
      showSpouse: false,
    };

    const webPlan = buildVerticalLineageTreeDrawPlan(
      input,
      createWebVerticalTreeMetrics({ viewportHeight: 600 }),
    );
    const pdfPlan = buildVerticalLineageTreeDrawPlan(
      input,
      createPdfVerticalTreeMetrics({
        box: pdfBox,
        startY: 96,
        pxPerMm: 3,
        badgeFontPx: 14,
        baseNameFontPx: 18,
        refFontPx: 10,
        eulerTopNameFontPx: 22,
        eulerSubNameFontPx: 16,
      }),
    );

    for (const plan of [webPlan, pdfPlan]) {
      // 欧式世数牌匾强制右侧，不受 style_3 左牌匾干扰
      expect(plan.isEulerGrid).toBe(true);
      expect(plan.isLeftBadge).toBe(false);
      expect(plan.tiers.map((t) => t.label)).toEqual(['一世', '二世', '三世']);

      // p1 的直连边被 crossPageBuses 接管，connectors 仅保留 p2 -> p4
      expect(plan.connectors).toHaveLength(1);
      expect(plan.connectors[0]!.parentId).toBe('p2');
      expect(plan.connectors[0]!.childId).toBe('p4');
      expect(plan.connectors[0]!.isSecondary).toBe(false);

      // 欧式跨页横梁：父竖线存在、次子标记虚线、右端不穿透世数牌匾
      expect(plan.crossPageBuses).toHaveLength(1);
      const bus = plan.crossPageBuses[0]!;
      expect(bus.parentDrop).not.toBeNull();
      expect(bus.childDrops).toHaveLength(2);
      expect(bus.childDrops.find((d) => d.childId === 'p2')?.isSecondary).toBe(
        false,
      );
      expect(bus.childDrops.find((d) => d.childId === 'p3')?.isSecondary).toBe(
        true,
      );
      expect(Math.max(bus.busStartX, bus.busEndX)).toBeLessThanOrEqual(
        plan.canvas.rightTreeEdge,
      );
      expect(Math.min(bus.busStartX, bus.busEndX)).toBeGreaterThanOrEqual(
        plan.canvas.leftEdge,
      );
      expect(bus.edgeLabel).toBe('续见左页');

      // 欧式模式不产生非欧式续接顶桩
      expect(plan.prevPageContinuationLines).toHaveLength(0);
    }

    // 同代欧式 midY 严格贴合上下世牌匾之间的中心水平线（tier 0 -> 1 边界）
    expect(webPlan.crossPageBuses[0]!.busY).toBe(
      webPlan.canvas.startY + webPlan.canvas.tierH,
    );
    expect(pdfPlan.crossPageBuses[0]!.busY).toBe(
      pdfPlan.canvas.startY + pdfPlan.canvas.tierH,
    );
  });

  it('produces prevPageContinuationLines for orphan parentOnPrevPage nodes in non-Euler vertical charts', () => {
    const persons: DiaoxianPerson[] = [
      makePerson({
        id: 'orphan1',
        name: '承继',
        generation: 4,
        fatherId: 'missing-parent',
        parentOnPrevPage: true,
      }),
      makePerson({
        id: 'child1',
        name: '后人',
        generation: 5,
        fatherId: 'orphan1',
        isAdoptedOutRef: true,
      }),
    ];

    const input = {
      persons,
      variant: 'style_1' as const,
      chartGeometry: 'su_beads' as const,
      showTierPlaques: true,
      pageNumberStyle: 'arabic' as const,
      showSpouse: false,
    };

    const webPlan = buildVerticalLineageTreeDrawPlan(
      input,
      createWebVerticalTreeMetrics({ viewportHeight: 500 }),
    );
    const pdfPlan = buildVerticalLineageTreeDrawPlan(
      input,
      createPdfVerticalTreeMetrics({
        box: pdfBox,
        startY: 90,
        pxPerMm: 3,
        badgeFontPx: 14,
        baseNameFontPx: 18,
        refFontPx: 10,
        eulerTopNameFontPx: 22,
        eulerSubNameFontPx: 16,
      }),
    );

    expect(webPlan.canvas.topHeaderBandH).toBe(34);
    expect(webPlan.canvas.startY).toBe(34);
    expect(webPlan.prevPageContinuationLines).toHaveLength(1);
    expect(webPlan.prevPageContinuationLines[0]!.personId).toBe('orphan1');
    expect(webPlan.prevPageContinuationLines[0]!.y1).toBe(webPlan.canvas.startY);
    expect(webPlan.connectors[0]!.isSecondary).toBe(true);

    expect(pdfPlan.canvas.topHeaderBandH).toBe(Math.round(3 * 8.5));
    expect(pdfPlan.canvas.startY).toBe(90 + pdfPlan.canvas.topHeaderBandH);
    expect(pdfPlan.prevPageContinuationLines).toHaveLength(1);
    expect(pdfPlan.prevPageContinuationLines[0]!.personId).toBe('orphan1');
    expect(pdfPlan.prevPageContinuationLines[0]!.y1).toBe(pdfPlan.canvas.startY);
    expect(pdfPlan.connectors[0]!.isSecondary).toBe(true);
  });
});

describe('lineageTreeDrawPlan — horizontal draw plan (Web & PDF parity)', () => {
  const horizontalPersons: DiaoxianPerson[] = [
    makePerson({ id: 'h1', name: '始祖', generation: 1 }),
    makePerson({
      id: 'h1-sp',
      name: '王氏',
      generation: 1,
      sex: 'female',
      isSpouse: true,
      spouseOfId: 'h1',
    }),
    makePerson({ id: 'h2', name: '次世', generation: 2, fatherId: 'h1' }),
    makePerson({
      id: 'h3',
      name: '兼祧子',
      generation: 2,
      fatherId: 'h1',
      isDualHeirRef: true,
    }),
  ];

  it('aligns spouse group dotX and flags secondary connector segments in both Web and PDF horizontal plans', () => {
    const input = {
      persons: horizontalPersons,
      generationsPerPage: 4,
      variant: 'style_1' as const,
      pageNumberStyle: 'arabic' as const,
      showSpouse: true,
    };

    const webPlan = buildHorizontalLineageTreeDrawPlan(
      input,
      createWebHorizontalTreeMetrics({ viewportHeight: 500 }),
    );
    const pdfPlan = buildHorizontalLineageTreeDrawPlan(
      input,
      createPdfHorizontalTreeMetrics({
        box: { x: 30, y: 40, w: 500, h: 640 },
        startY: 70,
        pxPerMm: 3,
        plaqueBaseFontPx: 12,
        plaqueMinFontPx: 10,
        plaqueMaxFontPx: 16,
        nodeNameMinFontPx: 12,
        nodeNameMaxFontPx: 18,
        nodeNameFloorFontPx: 9,
        refFontPx: 9,
        measureTextWidth: (text, fontSize) => Array.from(text).length * fontSize,
      }),
    );

    for (const plan of [webPlan, pdfPlan]) {
      expect(plan.generationPlaques.length).toBe(plan.colCount);
      expect(plan.nodes.length).toBeGreaterThanOrEqual(3);

      const h1Node = plan.nodes.find((n) => n.person.id === 'h1');
      const spNode = plan.nodes.find((n) => n.person.id === 'h1-sp');
      if (h1Node && spNode) {
        expect(spNode.dotX).toBe(h1Node.dotX);
      }

      expect(plan.segments.some((s) => s.isSecondary)).toBe(true);
      expect(plan.segments.some((s) => !s.isSecondary)).toBe(true);
    }
  });
});

describe('lineageTreeDrawPlan — pure geometry helpers & module boundaries', () => {
  it('exposes computeDiaoxianFitMetrics and computeVerticalNodeAnchorMetrics directly from domain', () => {
    const fit = computeDiaoxianFitMetrics({
      count: 5,
      baseStepPx: 100,
      minStepPx: 70,
      availableHeightPx: 400,
    });
    expect(fit.stepPx).toBe(80);
    expect(fit.scale).toBe(1);

    const anchor = computeVerticalNodeAnchorMetrics({
      tierTopY: 0,
      tierHeightPx: 100,
      hasTopCaption: false,
      hasBottomCaption: false,
      nameLength: 2,
      isFirstTierLarge: true,
    });
    expect(anchor.dotCenterY).toBe(
      VERTICAL_TREE_NODE_METRICS.defaultTopOffsetPx +
        VERTICAL_TREE_NODE_METRICS.dotSizePx / 2,
    );
    expect(anchor.bottomY).toBeGreaterThan(anchor.dotCenterY);

    const withTopCaption = computeVerticalNodeAnchorMetrics({
      tierTopY: 0,
      tierHeightPx: 120,
      hasTopCaption: true,
      hasBottomCaption: false,
      nameLength: 2,
      isFirstTierLarge: false,
    });
    expect(withTopCaption.dotCenterY - anchor.dotCenterY).toBe(
      VERTICAL_TREE_NODE_METRICS.captionHeightPx,
    );
  });

});

describe('lineageTreeDrawPlan — horizontal PDF childColIdx & vertical lower-tier continuation safety', () => {
  it('places horizontal PDF parent-child spine before childColIdx even for 1-char parent names or generation gaps', () => {
    const persons: DiaoxianPerson[] = [
      makePerson({ id: 'p1', name: '林', generation: 1 }),
      makePerson({ id: 'c1', name: '建刚', generation: 3, fatherId: 'p1' }),
    ];
    const box = { x: 30, y: 40, w: 480, h: 600 };
    const pdfPlan = buildHorizontalLineageTreeDrawPlan(
      {
        persons,
        generationsPerPage: 4,
        variant: 'style_1',
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createPdfHorizontalTreeMetrics({
        box,
        startY: 70,
        pxPerMm: 3,
        plaqueBaseFontPx: 12,
        plaqueMinFontPx: 10,
        plaqueMaxFontPx: 16,
        nodeNameMinFontPx: 12,
        nodeNameMaxFontPx: 18,
        nodeNameFloorFontPx: 9,
        refFontPx: 9,
        measureTextWidth: (text, fontSize) => Array.from(text).length * fontSize,
      }),
    );

    const p1Node = pdfPlan.nodes.find((n) => n.person.id === 'p1')!;
    const c1Node = pdfPlan.nodes.find((n) => n.person.id === 'c1')!;
    const parentOut = pdfPlan.segments.find(
      (s) => s.kind === 'parent_child' && s.y1 === p1Node.y && s.y2 === p1Node.y && s.x1 === p1Node.rightX,
    );
    expect(parentOut).toBeDefined();
    // Spine X must be strictly between p1 (col 0) and c1 (col 2), specifically near col 2 left edge
    expect(parentOut!.x2).toBeGreaterThan(p1Node.rightX);
    expect(parentOut!.x2).toBeLessThan(c1Node.dotX);
    const col2Plaque = pdfPlan.generationPlaques[2]!;
    expect(Math.abs(parentOut!.x2 - col2Plaque.x)).toBeLessThan(20);
  });

  it('keeps non-Euler vertical prevPageContinuationLines local to the tier when tierIdx > 0', () => {
    const persons: DiaoxianPerson[] = [
      makePerson({ id: 'top1', name: '一世', generation: 1 }),
      makePerson({ id: 'mid1', name: '二世', generation: 2, fatherId: 'top1' }),
      makePerson({
        id: 'tier2-orphan',
        name: '三世承续',
        generation: 3,
        fatherId: 'prev-father',
        parentOnPrevPage: true,
      }),
    ];
    const webPlan = buildVerticalLineageTreeDrawPlan(
      {
        persons,
        variant: 'style_1',
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createWebVerticalTreeMetrics({ viewportHeight: 600 }),
    );
    expect(webPlan.prevPageContinuationLines).toHaveLength(1);
    const line = webPlan.prevPageContinuationLines[0]!;
    expect(line.personId).toBe('tier2-orphan');
    // Must not start at page top (y1 === 0) and pierce tier 0 & tier 1
    expect(line.y1).toBeGreaterThan(webPlan.canvas.tierH);
    expect(line.y1).toBeLessThan(line.y2);
  });

  it('distributes 5/6/7/8 vertical generations evenly across full viewport height without bottom whitespace, even on sparse pages', () => {
    for (const genCount of [5, 6, 7, 8]) {
      const fixedGens = Array.from({ length: genCount }, (_, i) => i + 1);
      const plan = buildVerticalLineageTreeDrawPlan(
        {
          persons: [
            { id: 'p4', name: '上金', generation: 4, fatherId: null, sex: 'male' },
          ],
          variant: 'style_1',
          generations: fixedGens,
          pageNumberStyle: 'arabic',
          showSpouse: false,
        },
        createWebVerticalTreeMetrics({ viewportHeight: 800 }),
      );
      expect(plan.tiers).toHaveLength(genCount);
      expect(plan.isLeftBadge).toBe(true);
      expect(plan.variantSpec.verticalMode).toBe('ltr_left');
      expect(plan.canvas.lineColor).toBe('black');
      expect(plan.canvas.strokeColor).toBe('#1c1815');
      expect(plan.canvas.topHeaderBandH).toBe(34);
      expect(plan.canvas.startY).toBe(34);
      expect(plan.canvas.height).toBeCloseTo(800, 1);
      expect(plan.canvas.tierH).toBeCloseTo((800 - 34) / genCount, 1);
    }
  });

  it('supports lineageLineColor (black/red) and lineagePersonPageRef (below_arabic/beside_chinese/none) in vertical and horizontal draw plans', () => {
    const vRedBeside = buildVerticalLineageTreeDrawPlan(
      {
        persons: [
          { id: 'r1', name: '李渊', generation: 1, fatherId: null, sex: 'male', shixiPageRef: 12 },
          { id: 'r2', name: '建成', generation: 2, fatherId: 'r1', sex: 'male', shixiPageRef: 15 },
        ],
        variant: 'style_1',
        generations: [1, 2, 3, 4, 5],
        pageNumberStyle: 'arabic',
        showSpouse: false,
        lineColor: 'red',
        personPageRefMode: 'beside_chinese',
      },
      createWebVerticalTreeMetrics({ viewportHeight: 750 }),
    );
    expect(vRedBeside.canvas.lineColor).toBe('red');
    expect(vRedBeside.canvas.strokeColor).toBe('#c81e1e');
    expect(vRedBeside.nodes[0]?.captions.ancestorLabel).toBe('始祖');
    expect(vRedBeside.nodes[0]?.captions.besidePageRef).toEqual({
      pageNo: 12,
      label: '十二',
    });
    expect(vRedBeside.nodes[0]?.captions.bottomCaption).toBeNull();

    const vBlackBelow = buildVerticalLineageTreeDrawPlan(
      {
        persons: [
          { id: 'r1', name: '李渊', generation: 1, fatherId: null, sex: 'male', shixiPageRef: 12 },
        ],
        variant: 'style_1',
        generations: [1, 2, 3, 4, 5],
        pageNumberStyle: 'chinese',
        showSpouse: false,
        lineColor: 'black',
        personPageRefMode: 'below_arabic',
      },
      createWebVerticalTreeMetrics({ viewportHeight: 750 }),
    );
    expect(vBlackBelow.canvas.lineColor).toBe('black');
    expect(vBlackBelow.nodes[0]?.captions.bottomCaption).toBe('12');
    expect(vBlackBelow.nodes[0]?.captions.besidePageRef).toBeNull();
  });

  it('centers vertical connector midY between generation plaques and skips piercing top continuation line when continuationBackMeta is shown', () => {
    const plan = buildVerticalLineageTreeDrawPlan(
      {
        persons: [
          makePerson({
            id: 'top-cont',
            name: '建业',
            generation: 6,
            fatherId: 'prev-father',
            parentContinuationName: '承前页·李渊下',
            parentOnPrevPage: true,
            continuationFromPageRef: 4,
            continuationPageRef: 8,
          }),
          makePerson({
            id: 'child-a',
            name: '长子',
            generation: 7,
            fatherId: 'top-cont',
          }),
          makePerson({
            id: 'child-b',
            name: '次子',
            generation: 7,
            fatherId: 'top-cont',
          }),
        ],
        variant: 'style_1',
        generations: [6, 7, 8, 9, 10],
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createWebVerticalTreeMetrics({ viewportHeight: 800 }),
    );

    // 顶部保留区域呈现 父名之子 / 4（无 P 前缀），不再画穿过上接文字的竖桩，且不渲染下接
    expect(plan.prevPageContinuationLines).toHaveLength(0);
    expect(plan.nodes[0]!.captions.continuationBackMeta).toEqual({
      fatherNote: '李渊之子',
      pageTag: '4',
    });
    expect(plan.nodes[0]!.captions.continuationForward).toBeNull();

    // 所有谱名统一字号，且按世数行高居中对齐世数牌匾
    expect(plan.nodes[0]!.isFirstTierLarge).toBe(false);
    expect(plan.nodes[1]!.isFirstTierLarge).toBe(false);
    expect(plan.nodes[0]!.nameFont).toBe(13);
    expect(plan.nodes[1]!.nameFont).toBe(13);
    expect(plan.nodes[0]!.dotCenterY).toBeGreaterThan(plan.tiers[0]!.topY + 20);
    expect(plan.nodes[1]!.dotCenterY).toBeGreaterThan(plan.tiers[1]!.topY + 20);

    // 同代横线 midY 严格落在 tier 0 与 tier 1 牌匾间隙正中（tiers[1].topY）
    expect(plan.connectors).toHaveLength(2);
    for (const c of plan.connectors) {
      expect(c.midY).toBe(plan.tiers[1]!.topY);
    }

    // PDF 侧同样保持统一字号与居中对齐世数牌匾
    const pdfPlan = buildVerticalLineageTreeDrawPlan(
      {
        persons: [
          makePerson({ id: 'p1', name: '建业', generation: 6 }),
          makePerson({ id: 'p2', name: '长子', generation: 7, fatherId: 'p1' }),
        ],
        variant: 'style_1',
        generations: [6, 7, 8, 9, 10],
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createPdfVerticalTreeMetrics({
        box: { x: 40, y: 60, w: 480, h: 640 },
        startY: 80,
        pxPerMm: 3,
        badgeFontPx: 14,
        baseNameFontPx: 16,
        refFontPx: 10,
        eulerTopNameFontPx: 22,
        eulerSubNameFontPx: 16,
      }),
    );
    expect(pdfPlan.nodes[0]!.isFirstTierLarge).toBe(false);
    expect(pdfPlan.nodes[0]!.nameFont).toBe(pdfPlan.nodes[1]!.nameFont);
    expect(pdfPlan.nodes[0]!.dotCenterY).toBeGreaterThan(
      pdfPlan.tiers[0]!.topY + 15,
    );
  });
});
