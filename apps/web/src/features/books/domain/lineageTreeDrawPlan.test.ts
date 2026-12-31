import { describe, expect, it } from 'vitest';
import type { DiaoxianPerson } from './diaoxianLayout';
import {
  buildHorizontalLineageTreeDrawPlan,
  buildVerticalLineageTreeDrawPlan,
  computeDiaoxianFitMetrics,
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

    // 同代欧式 midY 严格贴合同一水平线（tier 0 -> 1）
    const expectedWebBusY =
      webPlan.canvas.startY +
      webPlan.canvas.tierH -
      Math.max(10, Math.round(webPlan.canvas.tierH * 0.14));
    expect(webPlan.crossPageBuses[0]!.busY).toBe(expectedWebBusY);

    const expectedPdfBusY =
      pdfPlan.canvas.startY +
      pdfPlan.canvas.tierH -
      Math.max(10, Math.round(pdfPlan.canvas.tierH * 0.14));
    expect(pdfPlan.crossPageBuses[0]!.busY).toBe(expectedPdfBusY);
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

    expect(webPlan.prevPageContinuationLines).toHaveLength(1);
    expect(webPlan.prevPageContinuationLines[0]!.personId).toBe('orphan1');
    expect(webPlan.prevPageContinuationLines[0]!.y1).toBe(0);
    expect(webPlan.connectors[0]!.isSecondary).toBe(true);

    expect(pdfPlan.prevPageContinuationLines).toHaveLength(1);
    expect(pdfPlan.prevPageContinuationLines[0]!.personId).toBe('orphan1');
    expect(pdfPlan.prevPageContinuationLines[0]!.y1).toBe(90);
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
    expect(anchor.dotCenterY).toBe(5);
    expect(anchor.bottomY).toBeGreaterThan(anchor.dotCenterY);
  });

  it('shifts horizontal web dot Y down when top captions or parentContinuationName are rendered', () => {
    const basePerson = makePerson({
      id: 'h-plain',
      name: '长子',
      generation: 1,
    });
    const contPerson = makePerson({
      id: 'h-cont',
      name: '续子',
      generation: 1,
      parentContinuationName: '承前页·始祖下',
      isGenerationGapContinuation: true,
      parentOnPrevPage: true,
    });
    const plainPlan = buildHorizontalLineageTreeDrawPlan(
      {
        persons: [basePerson],
        generationsPerPage: 4,
        variant: 'style_1',
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createWebHorizontalTreeMetrics({ viewportHeight: 500 }),
    );
    const contPlan = buildHorizontalLineageTreeDrawPlan(
      {
        persons: [contPerson],
        generationsPerPage: 4,
        variant: 'style_1',
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createWebHorizontalTreeMetrics({ viewportHeight: 500 }),
    );
    expect(contPlan.nodes[0]!.y).toBeGreaterThan(plainPlan.nodes[0]!.y);
  });

  it('accounts for continuation and kinship captions in vertical anchor metrics', () => {
    const plain = computeVerticalNodeAnchorMetrics({
      tierTopY: 0,
      tierHeightPx: 200,
      hasTopCaption: false,
      hasBottomCaption: false,
      nameLength: 2,
      isFirstTierLarge: false,
    });
    const withCont = computeVerticalNodeAnchorMetrics({
      tierTopY: 0,
      tierHeightPx: 200,
      hasTopCaption: false,
      hasBottomCaption: false,
      hasContinuationBack: true,
      continuationBackLength: 5,
      hasKinshipNote: true,
      hasContinuationForward: true,
      continuationForwardLength: 5,
      nameLength: 2,
      isFirstTierLarge: false,
    });
    expect(withCont.dotCenterY).toBeGreaterThan(plain.dotCenterY);
    expect(withCont.bottomY).toBeGreaterThan(plain.bottomY);
  });

  it('skips generation-gap continuation nodes and flags isSecondary on prevPageContinuationLines', () => {
    const persons: DiaoxianPerson[] = [
      makePerson({
        id: 'sec-orphan',
        name: '嗣子',
        generation: 3,
        fatherId: 'missing-p',
        parentOnPrevPage: true,
        isDualHeirRef: true,
      }),
      makePerson({
        id: 'gap-orphan',
        name: '跨世子',
        generation: 3,
        fatherId: 'missing-p2',
        parentOnPrevPage: true,
        isGenerationGapContinuation: true,
      }),
    ];
    const webPlan = buildVerticalLineageTreeDrawPlan(
      {
        persons,
        variant: 'style_1',
        chartGeometry: 'su_beads',
        showTierPlaques: true,
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createWebVerticalTreeMetrics({ viewportHeight: 500 }),
    );
    expect(webPlan.prevPageContinuationLines).toHaveLength(1);
    expect(webPlan.prevPageContinuationLines[0]!.personId).toBe('sec-orphan');
    expect(webPlan.prevPageContinuationLines[0]!.isSecondary).toBe(true);
  });

  it('reserves extra topPad in non-Euler vertical PDF when continuationBack is present on tier 0', () => {
    const plainPlan = buildVerticalLineageTreeDrawPlan(
      {
        persons: [makePerson({ id: 'v1', name: '甲', generation: 1 })],
        variant: 'style_1',
        chartGeometry: 'su_beads',
        showTierPlaques: true,
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createPdfVerticalTreeMetrics({
        box: { x: 40, y: 60, w: 480, h: 660 },
        startY: 90,
        pxPerMm: 3,
        badgeFontPx: 14,
        baseNameFontPx: 18,
        refFontPx: 10,
        eulerTopNameFontPx: 22,
        eulerSubNameFontPx: 16,
      }),
    );
    const backPlan = buildVerticalLineageTreeDrawPlan(
      {
        persons: [
          makePerson({
            id: 'v2',
            name: '乙',
            generation: 1,
            continuationFromPageRef: { pageNo: 2, label: 'P2' },
          }),
        ],
        variant: 'style_1',
        chartGeometry: 'su_beads',
        showTierPlaques: true,
        pageNumberStyle: 'arabic',
        showSpouse: false,
      },
      createPdfVerticalTreeMetrics({
        box: { x: 40, y: 60, w: 480, h: 660 },
        startY: 90,
        pxPerMm: 3,
        badgeFontPx: 14,
        baseNameFontPx: 18,
        refFontPx: 10,
        eulerTopNameFontPx: 22,
        eulerSubNameFontPx: 16,
      }),
    );
    expect(backPlan.nodes[0]!.dotCenterY).toBeGreaterThan(
      plainPlan.nodes[0]!.dotCenterY + 20,
    );
  });
});
