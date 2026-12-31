import { LINEAGE_TREE_VARIANT_MATRIX } from './bookLayoutPresets';
import { formatCompactDiaoxianLifespan } from './bookLineagePages';
import { describe, expect, it } from 'vitest';
import {
  alignSpouseGroupDotX,
  buildHorizontalDiaoxianWindows,
  buildVerticalDiaoxianWindows,
  computeHorizontalDiaoxianConnectors,
  computeHorizontalDiaoxianLayout,
  computeVerticalDiaoxianConnectors,
  computeVerticalDiaoxianLayout,
  resolveDiaoxianNodeCaptions,
  resolveDiaoxianVariantSpec,
  type DiaoxianPerson,
} from './diaoxianLayout';

describe('diaoxianLayout (ADR-0113 / ADR-0114)', () => {
  const samplePersons = [
    { id: 'p1', name: '箕', generation: 1, fatherId: null, shixiPageRef: 6 },
    { id: 'p2', name: '法清', generation: 2, fatherId: 'p1', shixiPageRef: 6 },
    { id: 'p3', name: '良弼', generation: 3, fatherId: 'p2', shixiPageRef: 7 },
    { id: 'p4', name: '荣祥', generation: 4, fatherId: 'p3', shixiPageRef: 7 },
    { id: 'p5', name: '德祥', generation: 4, fatherId: 'p3', shixiPageRef: 7 },
    { id: 'p6', name: '仁祥', generation: 4, fatherId: 'p3', shixiPageRef: 7 },
  ];

  it('computes horizontal DFS row layout with parent aligned to first child, orthogonal edges, and root flag', () => {
    const layout = computeHorizontalDiaoxianLayout(samplePersons, 9);
    expect(layout.minGen).toBe(1);
    expect(layout.colCount).toBe(9);
    expect(layout.totalRows).toBe(3);

    // Parent aligns with first child row (row 0), siblings stack at rows 1 and 2
    expect(layout.nodeById.get('p1')?.rowIdx).toBe(0);
    expect(layout.nodeById.get('p2')?.rowIdx).toBe(0);
    expect(layout.nodeById.get('p3')?.rowIdx).toBe(0);
    expect(layout.nodeById.get('p4')?.rowIdx).toBe(0);
    expect(layout.nodeById.get('p5')?.rowIdx).toBe(1);
    expect(layout.nodeById.get('p6')?.rowIdx).toBe(2);

    // Only top-level ancestor is marked as root (hollow red ring ○)
    expect(layout.nodeById.get('p1')?.isRoot).toBe(true);
    expect(layout.nodeById.get('p2')?.isRoot).toBe(false);
    expect(layout.nodeById.get('p4')?.isRoot).toBe(false);

    // Edges connect p1->p2, p2->p3, p3->[p4,p5,p6]
    expect(layout.edges).toHaveLength(3);
    const p3Edge = layout.edges.find((e) => e.parentId === 'p3');
    expect(p3Edge?.childIds).toEqual(['p4', 'p5', 'p6']);
  });

  it('partitions lineages deeper than 9 generations into overlapping horizontal windows', () => {
    const deepLineage = Array.from({ length: 12 }, (_, idx) => ({
      id: `g${idx + 1}`,
      name: `第${idx + 1}世`,
      generation: idx + 1,
      fatherId: idx === 0 ? null : `g${idx}`,
      shixiPageRef: 10 + idx,
    }));
    // Add a 9th-gen sibling with no descendants beyond gen 9
    deepLineage.push({
      id: 'g9_leaf',
      name: '九世旁支',
      generation: 9,
      fatherId: 'g8',
      shixiPageRef: 18,
    });

    const windows = buildHorizontalDiaoxianWindows(deepLineage, 9);
    expect(windows).toHaveLength(2);
    expect(windows[0].startGen).toBe(1);
    expect(windows[0].endGen).toBe(9);
    expect(windows[0].persons.map((p) => p.id)).toContain('g9');
    expect(windows[0].persons.map((p) => p.id)).toContain('g9_leaf');

    // Second window starts at gen 9 (overlap) and only carries anchors with gen 10+ descendants
    expect(windows[1].startGen).toBe(9);
    expect(windows[1].endGen).toBe(17);
    expect(windows[1].isHorizontalContinuation).toBe(true);
    expect(windows[1].persons.map((p) => p.id)).toEqual(['g9', 'g10', 'g11', 'g12']);
  });

  it('slices dense windows vertically and marks overflow children for top-down continuation spines', () => {
    const denseTree = [
      { id: 'r1', name: '始祖', generation: 1, fatherId: null, shixiPageRef: 6 },
      { id: 'c1', name: '长房', generation: 2, fatherId: 'r1', shixiPageRef: 7 },
      { id: 'c2', name: '二房', generation: 2, fatherId: 'r1', shixiPageRef: 7 },
      { id: 'c3', name: '三房', generation: 2, fatherId: 'r1', shixiPageRef: 7 },
      { id: 'c4', name: '四房', generation: 2, fatherId: 'r1', shixiPageRef: 7 },
      { id: 'c5', name: '五房', generation: 2, fatherId: 'r1', shixiPageRef: 8 },
      { id: 'c6', name: '六房', generation: 2, fatherId: 'r1', shixiPageRef: 8 },
    ];

    const slices = buildHorizontalDiaoxianWindows(denseTree, 9, 4);
    expect(slices).toHaveLength(2);
    expect(slices[0].isVerticalContinuation).toBe(false);
    expect(slices[1].isVerticalContinuation).toBe(true);

    // Overflow children (c5, c6) carry parentOnPrevPage so page 2 renders a top-down red spine,
    // and the first overflow child carries explicit father attribution (承前页·始祖下).
    expect(slices[1].persons.map((p) => p.id)).toEqual(['c5', 'c6']);
    expect(slices[1].persons.every((p) => p.parentOnPrevPage === true)).toBe(true);
    expect(slices[1].persons[0]?.parentContinuationName).toBe('承前页·始祖下');
    expect(slices[1].persons[1]?.parentContinuationName).toBeUndefined();

    const page2Layout = computeHorizontalDiaoxianLayout(slices[1].persons, 9);
    expect(page2Layout.topContinuationNodes.map((n) => n.person.id)).toEqual(['c5', 'c6']);
    expect(page2Layout.nodes.every((n) => n.isRoot === false)).toBe(true);
  });

  it('marks generation-gap descendants on continuation windows with isolated stub metadata and father attribution', () => {
    const gapLineage = [
      { id: 'g1', name: '始祖', generation: 1, fatherId: null, shixiPageRef: 1 },
      { id: 'g8', name: '八世', generation: 8, fatherId: 'g1', shixiPageRef: 2 },
      { id: 'g10', name: '十世', generation: 10, fatherId: 'g8', shixiPageRef: 3 },
    ];

    const slices = buildHorizontalDiaoxianWindows(gapLineage, 9);
    expect(slices).toHaveLength(2);
    const g10 = slices[1].persons.find((p) => p.id === 'g10');
    expect(g10?.parentOnPrevPage).toBe(true);
    expect(g10?.isGenerationGapContinuation).toBe(true);
    expect(g10?.parentContinuationName).toBe('承前页·八世下');
  });

  it('supports 10-generation horizontal windows (横十世) without clamping to 9', () => {
    const tenGen = Array.from({ length: 10 }, (_, idx) => ({
      id: `t${idx + 1}`,
      name: `第${idx + 1}世`,
      generation: idx + 1,
      fatherId: idx === 0 ? null : `t${idx}`,
      shixiPageRef: 10 + idx,
    }));
    const slices = buildHorizontalDiaoxianWindows(tenGen, 10);
    expect(slices).toHaveLength(1);
    expect(slices[0].startGen).toBe(1);
    expect(slices[0].endGen).toBe(10);

    const layout = computeHorizontalDiaoxianLayout(slices[0].persons, 10);
    expect(layout.colCount).toBe(10);
    expect(layout.nodeById.get('t10')?.colIdx).toBe(9);
  });

  it('computes vertical tier layout with parent-child edges', () => {
    const layout = computeVerticalDiaoxianLayout(samplePersons);
    expect(layout.generations).toEqual([1, 2, 3, 4]);
    expect(layout.edges).toHaveLength(5);
    expect(layout.nodeById.get('p4')?.tierIdx).toBe(3);
    expect(layout.nodeById.get('p5')?.centerRatio).toBeCloseTo(0.5, 4);
  });

  it('expands horizontal spacing for visible spouses and prevents same-tier overlap (ADR-0125 Rev 2026-12-24)', () => {
    const densePersons: DiaoxianPerson[] = [
      { id: 'r', name: '祈远', generation: 1, fatherId: null },
      {
        id: 'a',
        name: '世兴',
        generation: 2,
        fatherId: 'r',
        spouses: [{ prefix: '配', name: '王氏' }],
      },
      {
        id: 'b',
        name: '世钦',
        generation: 2,
        fatherId: 'r',
        spouses: [
          { prefix: '配', name: '王氏' },
          { prefix: '继配', name: '章氏' },
        ],
      },
      { id: 'c', name: '德友', generation: 3, fatherId: 'a' },
    ];

    const withoutSpouse = computeVerticalDiaoxianLayout(densePersons, 'rtl_center', {
      showSpouse: false,
    });
    const withSpouse = computeVerticalDiaoxianLayout(densePersons, 'rtl_center', {
      showSpouse: true,
    });

    expect(withSpouse.totalUnits).toBeGreaterThan(withoutSpouse.totalUnits);
    const aPos = withSpouse.nodeById.get('a')!.centerRatio * withSpouse.totalUnits;
    const bPos = withSpouse.nodeById.get('b')!.centerRatio * withSpouse.totalUnits;
    const [leftPos, rightPos, leftSpouses] =
      aPos < bPos ? [aPos, bPos, 1] : [bPos, aPos, 2];
    expect(rightPos - leftPos).toBeGreaterThanOrEqual(1.24 + leftSpouses * 0.68 - 1e-4);
    // Rightmost node's spouses stay inside [0, 1]
    const rightmost = aPos > bPos ? { pos: aPos, sp: 1 } : { pos: bPos, sp: 2 };
    expect(rightmost.pos + 0.62 + rightmost.sp * 0.68).toBeLessThanOrEqual(
      withSpouse.totalUnits + 1e-4,
    );

    const rtlRight = computeVerticalDiaoxianLayout(densePersons, 'rtl_right', {
      showSpouse: true,
    });
    expect(rtlRight.nodeById.get('r')!.centerRatio).toBeCloseTo(
      rtlRight.nodeById.get('a')!.centerRatio,
      4,
    );
    const ltrLeft = computeVerticalDiaoxianLayout(densePersons, 'ltr_left', {
      showSpouse: true,
    });
    expect(ltrLeft.nodeById.get('r')!.centerRatio).toBeCloseTo(
      ltrLeft.nodeById.get('a')!.centerRatio,
      4,
    );
  });

  it('splits wide vertical diaoxian trees across pages by unit budget while repeating ancestor chains', () => {
    const widePersons: DiaoxianPerson[] = [
      { id: 'root', name: '文祥', generation: 1, fatherId: null },
      ...Array.from({ length: 18 }, (_, i) => ({
        id: `c-${i}`,
        name: `子${i}`,
        generation: 2,
        fatherId: 'root',
        spouses: [{ prefix: '配', name: '王氏' }],
      })),
    ];

    const windows = buildVerticalDiaoxianWindows(widePersons, 5, 16, 'rtl_center', {
      showSpouse: true,
      maxLeavesPerPage: 10,
    });
    expect(windows.length).toBeGreaterThan(1);
    for (const win of windows) {
      const ids = new Set(win.persons.map((p) => p.id));
      expect(ids.has('root')).toBe(true);
      const leafCount = win.persons.filter((p) => p.generation === 2).length;
      expect(leafCount).toBeLessThanOrEqual(10);
      for (const p of win.persons) {
        if (p.fatherId) {
          expect(ids.has(p.fatherId)).toBe(true);
        }
      }
    }

    const plainTwelve = Array.from({ length: 12 }, (_, i) => ({
      id: `p-${i}`,
      name: `甲${i}`,
      generation: 2,
      fatherId: 'root',
    }));
    const capped = buildVerticalDiaoxianWindows(
      [{ id: 'root', name: '祖', generation: 1, fatherId: null }, ...plainTwelve],
      5,
      30,
      'rtl_center',
      { showSpouse: false, maxLeavesPerPage: 10 },
    );
    expect(capped).toHaveLength(2);
    expect(capped[0]!.persons.filter((p) => p.generation === 2)).toHaveLength(10);
    expect(capped[1]!.persons.filter((p) => p.generation === 2)).toHaveLength(2);
  });

  it('keeps a sibling family (e.g. 德钟 and 4 children) whole on the next page instead of splitting it', () => {
    const persons: DiaoxianPerson[] = [
      { id: 'anc', name: '世松', generation: 1, fatherId: null },
      { id: 'f1', name: '长房', generation: 2, fatherId: 'anc' },
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `f1-${i}`,
        name: `甲${i}`,
        generation: 3,
        fatherId: 'f1',
      })),
      { id: 'dz', name: '德钟', generation: 2, fatherId: 'anc' },
      { id: 'dz-1', name: '兴兰', generation: 3, fatherId: 'dz' },
      { id: 'dz-2', name: '兴国', generation: 3, fatherId: 'dz' },
      { id: 'dz-3', name: '兴明', generation: 3, fatherId: 'dz' },
      { id: 'dz-4', name: '兴恕', generation: 3, fatherId: 'dz' },
    ];
    const wins = buildVerticalDiaoxianWindows(persons, 5, 30, 'rtl_center', {
      showSpouse: false,
      maxLeavesPerPage: 10,
    });
    expect(wins).toHaveLength(2);
    // All 4 children of 德钟 must stay together on the same page
    const pageWithDzKids = wins.find((w) => w.persons.some((p) => p.id === 'dz-1'))!;
    const ids = new Set(pageWithDzKids.persons.map((p) => p.id));
    expect(['dz', 'dz-1', 'dz-2', 'dz-3', 'dz-4'].every((id) => ids.has(id))).toBe(true);
    const otherPage = wins.find((w) => w !== pageWithDzKids)!;
    expect(otherPage.persons.some((p) => p.id.startsWith('dz-'))).toBe(false);
  });

  it('guarantees minimum column spacing for 3-digit page numbers (e.g. 105页 / 106页) even without spouses', () => {
    const persons: DiaoxianPerson[] = [
      { id: 'r', name: '父', generation: 1, fatherId: null, shixiPageRef: 100 },
      { id: 'c1', name: '甲', generation: 2, fatherId: 'r', shixiPageRef: 105 },
      { id: 'c2', name: '乙', generation: 2, fatherId: 'r', shixiPageRef: 106 },
    ];
    const layout = computeVerticalDiaoxianLayout(persons, 'rtl_center', {
      showSpouse: false,
    });
    const x1 = layout.nodeById.get('c1')!.centerRatio * layout.totalUnits;
    const x2 = layout.nodeById.get('c2')!.centerRatio * layout.totalUnits;
    expect(Math.abs(x1 - x2)).toBeGreaterThanOrEqual(1.68 - 1e-4);
  });

  it('keeps sibling fathers (e.g. 德钟 & 德容) aligned over their own children with non-overlapping connector buses when lower-tier nodes carry spouses', () => {
    const persons: DiaoxianPerson[] = [
      { id: 'anc', name: '世松', generation: 1, fatherId: null },
      { id: 'dr', name: '德容', generation: 2, fatherId: 'anc' },
      { id: 'dr1', name: '容子一', generation: 3, fatherId: 'dr' },
      { id: 'dz', name: '德钟', generation: 2, fatherId: 'anc' },
      {
        id: 'dz1',
        name: '兴兰',
        generation: 3,
        fatherId: 'dz',
        spouses: [
          { prefix: '配', name: '王氏' },
          { prefix: '继配', name: '李氏' },
        ],
      },
      {
        id: 'dz2',
        name: '兴国',
        generation: 3,
        fatherId: 'dz',
        spouses: [
          { prefix: '配', name: '周氏' },
          { prefix: '继配', name: '吴氏' },
        ],
      },
      {
        id: 'dz3',
        name: '兴明',
        generation: 3,
        fatherId: 'dz',
        spouses: [
          { prefix: '配', name: '郑氏' },
          { prefix: '继配', name: '冯氏' },
        ],
      },
      { id: 'dz1a', name: '孙一', generation: 4, fatherId: 'dz1' },
      { id: 'dz2a', name: '孙二', generation: 4, fatherId: 'dz2' },
      { id: 'dz3a', name: '孙三', generation: 4, fatherId: 'dz3' },
    ];

    for (const mode of ['rtl_center', 'rtl_right', 'ltr_left'] as const) {
      const layout = computeVerticalDiaoxianLayout(persons, mode, {
        showSpouse: true,
      });
      const xOf = (id: string) =>
        layout.nodeById.get(id)!.centerRatio * layout.totalUnits;

      const dzX = xOf('dz');
      const dzKidXs = ['dz1', 'dz2', 'dz3'].map(xOf);
      const dzMin = Math.min(...dzKidXs);
      const dzMax = Math.max(...dzKidXs);

      const drX = xOf('dr');
      const drKidX = xOf('dr1');

      // Each father must sit within his own children's X span
      expect(dzX).toBeGreaterThanOrEqual(dzMin - 1e-4);
      expect(dzX).toBeLessThanOrEqual(dzMax + 1e-4);
      expect(drX).toBeCloseTo(drKidX, 4);

      // Horizontal connector buses of 德钟 and 德容 must be strictly disjoint
      const dzBus = [Math.min(dzX, dzMin), Math.max(dzX, dzMax)] as const;
      const drBus = [Math.min(drX, drKidX), Math.max(drX, drKidX)] as const;
      expect(Math.max(dzBus[0], drBus[0])).toBeGreaterThan(
        Math.min(dzBus[1], drBus[1]) + 1e-3,
      );
    }
  });
});


describe('computeHorizontalDiaoxianConnectors', () => {
  it('emits orthogonal parent-child and top-continuation red line segments', () => {
    const anchors = new Map([
      ['p1', { dotX: 20, y: 40, rightX: 60 }],
      ['c1', { dotX: 120, y: 40 }],
      ['c2', { dotX: 120, y: 90 }],
      ['t1', { dotX: 220, y: 70 }],
    ]);
    const segs = computeHorizontalDiaoxianConnectors({
      edges: [{ parentId: 'p1', childIds: ['c1', 'c2'] }],
      topContinuationNodes: [
        {
          person: { id: 't1', name: '续支', generation: 3, fatherId: 'p1' },
          colIdx: 2,
          rowIdx: 1,
          isRoot: false,
        },
      ],
      getAnchor: (id) => anchors.get(id),
      getSpineXForColumn: (colIdx) => (colIdx === 2 ? 190 : 90),
      contTopY: 10,
    });
    expect(segs.filter((s) => s.kind === 'parent_child')).toEqual([
      { x1: 60, y1: 40, x2: 90, y2: 40, kind: 'parent_child' },
      { x1: 90, y1: 40, x2: 90, y2: 90, kind: 'parent_child' },
      { x1: 90, y1: 40, x2: 120, y2: 40, kind: 'parent_child' },
      { x1: 90, y1: 90, x2: 120, y2: 90, kind: 'parent_child' },
    ]);
    expect(segs.filter((s) => s.kind === 'top_continuation')).toEqual([
      { x1: 190, y1: 10, x2: 190, y2: 70, kind: 'top_continuation' },
      { x1: 190, y1: 70, x2: 220, y2: 70, kind: 'top_continuation' },
    ]);
  });

  it('never welds sibling families together when a generation-gap descendant sits below in-page fathers', () => {
    const anchors = new Map([
      ['f1', { dotX: 20, y: 40, rightX: 50, colIdx: 0 }],
      ['c1a', { dotX: 120, y: 40, colIdx: 1 }],
      ['c1b', { dotX: 120, y: 90, colIdx: 1 }],
      ['f2', { dotX: 20, y: 140, rightX: 50, colIdx: 0 }],
      ['c2a', { dotX: 120, y: 140, colIdx: 1 }],
      ['c2b', { dotX: 120, y: 190, colIdx: 1 }],
      ['gap', { dotX: 120, y: 240, colIdx: 1 }],
    ]);
    const segs = computeHorizontalDiaoxianConnectors({
      edges: [
        { parentId: 'f1', childIds: ['c1a', 'c1b'] },
        { parentId: 'f2', childIds: ['c2a', 'c2b'] },
      ],
      topContinuationNodes: [
        {
          person: {
            id: 'gap',
            name: '虞水',
            generation: 17,
            fatherId: 'f0',
            parentOnPrevPage: true,
            isGenerationGapContinuation: true,
            parentContinuationName: '承前页·十五世父下',
          },
          colIdx: 1,
          rowIdx: 4,
          isRoot: false,
        },
      ],
      getAnchor: (id) => anchors.get(id),
      getSpineXForColumn: () => 90,
      getAnchorStubStartX: () => 90,
      contTopY: 0,
    });

    // Zero top_continuation vertical lines that would pierce f1 and f2
    expect(segs.filter((s) => s.kind === 'top_continuation')).toEqual([]);
    // Isolated horizontal stub only for the generation-gap descendant
    expect(segs.filter((s) => s.kind === 'anchor_stub')).toEqual([
      { x1: 90, y1: 240, x2: 120, y2: 240, kind: 'anchor_stub' },
    ]);
    // f1 and f2 vertical spines stay strictly disjoint ([40..90] and [140..190])
    const verticalSpines = segs.filter(
      (s) => s.kind === 'parent_child' && s.x1 === s.x2,
    );
    expect(verticalSpines).toEqual([
      { x1: 90, y1: 40, x2: 90, y2: 90, kind: 'parent_child' },
      { x1: 90, y1: 140, x2: 90, y2: 190, kind: 'parent_child' },
    ]);
  });

  it('bounds vertical top_continuation strictly above the first in-page family and downgrades lower orphans to isolated stubs', () => {
    const anchors = new Map([
      ['topOverflow', { dotX: 120, y: 20, colIdx: 1 }],
      ['f1', { dotX: 20, y: 80, rightX: 50, colIdx: 0 }],
      ['c1a', { dotX: 120, y: 80, colIdx: 1 }],
      ['c1b', { dotX: 120, y: 130, colIdx: 1 }],
      ['lowerOrphan', { dotX: 120, y: 190, colIdx: 1 }],
    ]);
    const segs = computeHorizontalDiaoxianConnectors({
      edges: [{ parentId: 'f1', childIds: ['c1a', 'c1b'] }],
      topContinuationNodes: [
        {
          person: {
            id: 'topOverflow',
            name: '上页溢出',
            generation: 17,
            fatherId: 'prevF',
            parentOnPrevPage: true,
          },
          colIdx: 1,
          rowIdx: 0,
          isRoot: false,
        },
        {
          person: {
            id: 'lowerOrphan',
            name: '页底孤立',
            generation: 17,
            fatherId: 'otherF',
            parentOnPrevPage: true,
          },
          colIdx: 1,
          rowIdx: 3,
          isRoot: false,
        },
      ],
      getAnchor: (id) => anchors.get(id),
      getSpineXForColumn: () => 90,
      getAnchorStubStartX: () => 90,
      contTopY: 0,
    });

    // Top overflow child gets a bounded top_continuation spine stopping at y=20 (< f1's y=80)
    expect(segs.filter((s) => s.kind === 'top_continuation')).toEqual([
      { x1: 90, y1: 0, x2: 90, y2: 20, kind: 'top_continuation' },
      { x1: 90, y1: 20, x2: 120, y2: 20, kind: 'top_continuation' },
    ]);
    // Lower orphan below f1 is downgraded to an isolated horizontal stub
    expect(segs.filter((s) => s.kind === 'anchor_stub')).toEqual([
      { x1: 90, y1: 190, x2: 120, y2: 190, kind: 'anchor_stub' },
    ]);
  });
});

describe('diaoxianLayout horizontal spouse nodes & pagination (ADR-0123)', () => {
  it('stacks attached spouses below partner in same column and aligns branch-grouped children to each spouse', () => {
    const persons = [
      { id: 'p1', name: '文远', sex: 'male' as const, generation: 18, fatherId: null },
      { id: 'sp1', name: '王氏', sex: 'female' as const, generation: 18, fatherId: null, isSpouse: true, spouseOfId: 'p1' },
      { id: 'sp2', name: '李秀兰', sex: 'female' as const, generation: 18, fatherId: null, isSpouse: true, spouseOfId: 'p1' },
      { id: 'c1', name: '志强', sex: 'male' as const, generation: 19, fatherId: 'sp1' },
      { id: 'c2', name: '志明', sex: 'male' as const, generation: 19, fatherId: 'sp2' },
      { id: 'c3', name: '静雅', sex: 'female' as const, generation: 19, fatherId: 'sp2' },
      { id: 'c4', name: '志国', sex: 'male' as const, generation: 19, fatherId: 'p1' },
    ];
    const layout = computeHorizontalDiaoxianLayout(persons, 9);
    expect(layout.totalRows).toBe(5);
    expect(layout.nodeById.get('p1')?.rowIdx).toBe(0);
    expect(layout.nodeById.get('sp1')?.rowIdx).toBe(1);
    expect(layout.nodeById.get('c1')?.rowIdx).toBe(1);
    expect(layout.nodeById.get('sp2')?.rowIdx).toBe(2);
    expect(layout.nodeById.get('c2')?.rowIdx).toBe(2);
    expect(layout.nodeById.get('c3')?.rowIdx).toBe(3);
    expect(layout.nodeById.get('c4')?.rowIdx).toBe(4);
    expect(layout.spouseEdges).toEqual([{ partnerId: 'p1', spouseIds: ['sp1', 'sp2'] }]);

    const anchors = new Map([
      ['p1', { dotX: 20, y: 10, rightX: 50, colIdx: 0 }],
      ['sp1', { dotX: 20, y: 40, rightX: 50, colIdx: 0 }],
      ['sp2', { dotX: 20, y: 70, rightX: 50, colIdx: 0 }],
    ]);
    const segs = computeHorizontalDiaoxianConnectors({
      edges: [],
      spouseEdges: layout.spouseEdges,
      topContinuationNodes: [],
      getAnchor: (id) => anchors.get(id),
      getSpineXForColumn: () => 55,
      contTopY: 0,
    });
    // Direct dot-to-dot vertical solid line with zero elbows when couple dots align
    expect(segs.filter((s) => s.kind === 'spouse_bus')).toEqual([
      { x1: 20, y1: 10, x2: 20, y2: 70, kind: 'spouse_bus' },
    ]);
  });

  it('keeps partner and first spouse on the same vertical page and marks overflow second spouse for continuation', () => {
    const persons = [
      { id: 'r1', name: '始祖', generation: 1, fatherId: null },
      { id: 'a1', name: '长房', generation: 2, fatherId: 'r1' },
      { id: 'a2', name: '二房', generation: 2, fatherId: 'r1' },
      { id: 'a3', name: '三房', generation: 2, fatherId: 'r1' },
      // a4 lands on row 3 (0-indexed); with maxRowsPerPage=4 it would be last row of page 1,
      // so a4 + sp4 must shift together onto page 2!
      { id: 'a4', name: '四房', generation: 2, fatherId: 'r1' },
      { id: 'sp4', name: '赵氏', generation: 2, fatherId: null, isSpouse: true, spouseOfId: 'a4' },
    ];
    const slices = buildHorizontalDiaoxianWindows(persons, 9, 4);
    expect(slices).toHaveLength(2);
    expect(slices[0].persons.map((p) => p.id)).toEqual(['r1', 'a1', 'a2', 'a3']);
    expect(slices[1].persons.map((p) => p.id)).toEqual(['a4', 'sp4']);
    expect(slices[1].persons.find((p) => p.id === 'a4')?.parentOnPrevPage).toBe(true);
    expect(slices[1].persons.find((p) => p.id === 'sp4')?.parentOnPrevPage).toBeUndefined();
  });

  it('carries only spouses with descendants beyond startGen on horizontal continuation windows', () => {
    const lineage = Array.from({ length: 9 }, (_, idx) => ({
      id: `g${idx + 1}`,
      name: `第${idx + 1}世`,
      generation: idx + 1,
      fatherId: idx === 0 ? null : `g${idx}`,
    }));
    lineage.push(
      { id: 'sp9_active', name: '张氏', generation: 9, fatherId: null, isSpouse: true, spouseOfId: 'g9' } as typeof lineage[number],
      { id: 'sp9_leaf', name: '刘氏', generation: 9, fatherId: null, isSpouse: true, spouseOfId: 'g9' } as typeof lineage[number],
      { id: 'g10', name: '第十世', generation: 10, fatherId: 'sp9_active' },
    );

    const windows = buildHorizontalDiaoxianWindows(lineage, 9, 16);
    expect(windows).toHaveLength(2);
    expect(windows[1].persons.map((p) => p.id)).toEqual(['g9', 'sp9_active', 'g10']);
    expect(windows[1].persons.map((p) => p.id)).not.toContain('sp9_leaf');
  });
});

describe('LINEAGE_TREE_VARIANT_MATRIX & formatCompactDiaoxianLifespan (ADR-0124 Rev 2)', () => {
  it('uses standardized layout-only labels and descriptions without stale plaque border terms', () => {
    const allSpecs = [
      ...LINEAGE_TREE_VARIANT_MATRIX.vertical,
      ...LINEAGE_TREE_VARIANT_MATRIX.horizontal,
    ];
    expect(allSpecs).toHaveLength(7);
    for (const spec of allSpecs) {
      expect(spec.label).not.toMatch(/回纹|黑标|黑牌|双线黑框/);
      expect(spec.desc).not.toMatch(/回纹|黑标|黑牌|双线黑框/);
    }
    expect(LINEAGE_TREE_VARIANT_MATRIX.vertical.map((s) => s.label)).toEqual([
      '欧式 · 素纸正交吊线',
      '样式一 · 左标直下吊线',
      '样式二 · 右标长子直下',
      '样式三 · 左标侧注排行',
    ]);
    expect(LINEAGE_TREE_VARIANT_MATRIX.horizontal.map((s) => s.label)).toEqual([
      '样式一 · 顶对齐简注',
      '样式二 · 居中树形',
      '样式三 · 生卒内嵌吊线',
    ]);
  });

  it('formats compact lifespan matching lineage cards for style_3 nodes', () => {
    expect(
      formatCompactDiaoxianLifespan(
        { birthYear: 1943, deathYear: 2015, isLiving: false },
        2026,
      ),
    ).toBe('1943-2015 | 73');
    expect(
      formatCompactDiaoxianLifespan(
        { birthYear: 1968, deathYear: null, isLiving: true },
        2026,
      ),
    ).toBe('1968 | 58');
    expect(
      formatCompactDiaoxianLifespan(
        { birthYear: 1943, deathYear: null, isLiving: false },
        2026,
      ),
    ).toBe('1943-歿');
    expect(
      formatCompactDiaoxianLifespan(
        { birthYear: null, deathYear: 2015, isLiving: false },
        2026,
      ),
    ).toBe('卒2015');
    expect(
      formatCompactDiaoxianLifespan(
        { birthYear: null, deathYear: null, isLiving: true },
        2026,
      ),
    ).toBeUndefined();
  });
});


describe('deepened diaoxian geometry IR helpers', () => {
  it('resolves variant spec consistently across horizontal and vertical styles', () => {
    const h1 = resolveDiaoxianVariantSpec('horizontal', 'style_1');
    expect(h1.horizontalAlign).toBe('top');
    expect(h1.formatGenerationLabel(3)).toBe('三世');

    const h2 = resolveDiaoxianVariantSpec('horizontal', 'style_2');
    expect(h2.horizontalAlign).toBe('center');
    expect(h2.verticalMode).toBe('rtl_right');

    const v3 = resolveDiaoxianVariantSpec('vertical', 'style_3');
    expect(v3.verticalMode).toBe('ltr_left');
    expect(v3.isLeftBadge).toBe(true);
    expect(v3.isDetailed).toBe(true);
    expect(v3.formatGenerationLabel(5)).toBe('第五世');
  });

  it('aligns spouse group dots to minimum X and emits anchor_stub segments', () => {
    const anchors = new Map([
      ['p1', { dotX: 24, y: 20, rightX: 50, colIdx: 0 }],
      ['sp1', { dotX: 18, y: 60, rightX: 50, colIdx: 0 }],
    ]);
    alignSpouseGroupDotX([{ partnerId: 'p1', spouseIds: ['sp1'] }], (id) =>
      anchors.get(id),
    );
    expect(anchors.get('p1')?.dotX).toBe(18);
    expect(anchors.get('sp1')?.dotX).toBe(18);

    const segs = computeHorizontalDiaoxianConnectors({
      edges: [],
      topContinuationNodes: [],
      anchorStubNodes: [
        {
          person: {
            id: 'p1',
            name: '文远',
            generation: 9,
            fatherId: null,
            continuationFromPageRef: 4,
          },
          colIdx: 0,
          rowIdx: 0,
          isRoot: false,
        },
      ],
      getAnchor: (id) => anchors.get(id),
      getSpineXForColumn: () => 2,
      getAnchorStubStartX: () => 6,
      minAnchorStubLength: 3,
      contTopY: 0,
    });
    expect(segs).toEqual([
      { x1: 6, y1: 20, x2: 18, y2: 20, kind: 'anchor_stub' },
    ]);
  });

  it('computes vertical orthogonal connectors with symmetric 0.5 midpoint by default', () => {
    const anchors = new Map([
      ['p1', { x: 100, topY: 10, bottomY: 60 }],
      ['c1', { x: 220, topY: 100, bottomY: 150 }],
    ]);
    const conns = computeVerticalDiaoxianConnectors({
      edges: [{ parentId: 'p1', childId: 'c1' }],
      getAnchor: (id) => anchors.get(id),
    });
    expect(conns).toHaveLength(1);
    expect(conns[0].midY).toBe(80);
    expect(conns[0].segments).toEqual([
      { x1: 100, y1: 60, x2: 100, y2: 80 },
      { x1: 100, y1: 80, x2: 220, y2: 80 },
      { x1: 220, y1: 80, x2: 220, y2: 100 },
    ]);
  });

  it('resolves variant-specific node captions identically for horizontal and vertical trees', () => {
    const person = {
      id: 'p1',
      name: '陈文祥',
      generation: 1,
      fatherId: null,
      rank: '长子',
      briefBio: '1943-2015 | 73',
      shixiPageRef: 12,
      continuationPageRef: 15,
      continuationFromPageRef: 8,
    };

    const h1 = resolveDiaoxianNodeCaptions({
      person,
      direction: 'horizontal',
      variant: 'style_1',
      pageNumberStyle: 'arabic',
      showSpouse: false,
    });
    expect(h1.topCaption).toBe('12页');
    expect(h1.bottomCaption).toBeNull();
    expect(h1.continuationForward).toEqual({ pageNo: 15, label: '↘15' });
    expect(h1.continuationBack).toEqual({ pageNo: 8, label: '↖8' });

    const h2 = resolveDiaoxianNodeCaptions({
      person,
      direction: 'horizontal',
      variant: 'style_2',
      pageNumberStyle: 'arabic',
      showSpouse: false,
    });
    expect(h2.topCaption).toBeNull();
    expect(h2.bottomCaption).toBe('12页');

    const h3 = resolveDiaoxianNodeCaptions({
      person,
      direction: 'horizontal',
      variant: 'style_3',
      pageNumberStyle: 'arabic',
      showSpouse: false,
    });
    expect(h3.topCaption).toBe('长子');
    expect(h3.lifespanCaption).toBe('1943-2015 | 73');

    const v3 = resolveDiaoxianNodeCaptions({
      person,
      direction: 'vertical',
      variant: 'style_3',
      pageNumberStyle: 'arabic',
      showSpouse: false,
    });
    expect(v3.topCaption).toBe('长子');
    expect(v3.bottomCaption).toBe('12页');
  });

  it('emits classical 上承/下接 continuation labels for vertical style_2/style_3 and omits 下接 for vertical style_1', () => {
    const person = {
      id: 'p-v',
      name: '承继子',
      generation: 5,
      fatherId: 'p-4',
      parentContinuationName: '承前页·父名下',
      continuationFromPageRef: 3,
      continuationPageRef: 7,
    };
    const vStyle2 = resolveDiaoxianNodeCaptions({
      person,
      direction: 'vertical',
      variant: 'style_2',
      pageNumberStyle: 'arabic',
      showSpouse: false,
    });
    expect(vStyle2.continuationBack).toEqual({ pageNo: 3, label: '上承3页' });
    expect(vStyle2.continuationForward).toEqual({ pageNo: 7, label: '下接7页' });

    const vStyle1 = resolveDiaoxianNodeCaptions({
      person,
      direction: 'vertical',
      variant: 'style_1',
      pageNumberStyle: 'arabic',
      showSpouse: false,
    });
    expect(vStyle1.continuationBack).toEqual({ pageNo: 3, label: '上承3页' });
    expect(vStyle1.continuationBackMeta).toEqual({
      fatherNote: '父名之子',
      pageTag: '3',
    });
    expect(vStyle1.continuationForward).toBeNull();
  });

  it('annotates overlapping startGen anchors with parentContinuationName so style_1 continuationBackMeta includes fatherNote', () => {
    const chain: DiaoxianPerson[] = [
      { id: 'g1', name: '一世祖', generation: 1, fatherId: null, sex: 'male' },
      { id: 'g2', name: '二世祖', generation: 2, fatherId: 'g1', sex: 'male' },
      { id: 'g3', name: '三世祖', generation: 3, fatherId: 'g2', sex: 'male' },
      { id: 'g4', name: '四世祖', generation: 4, fatherId: 'g3', sex: 'male' },
      { id: 'g5m', name: '五世男', generation: 5, fatherId: 'g4', sex: 'male' },
      { id: 'g5f', name: '五世女', generation: 5, fatherId: 'g4', sex: 'female' },
      { id: 'g6', name: '六世孙', generation: 6, fatherId: 'g5m', sex: 'male' },
      { id: 'g6f', name: '六世外孙', generation: 6, fatherId: 'g5f', sex: 'male' },
    ];
    const windows = buildVerticalDiaoxianWindows(chain, 5, 16);
    expect(windows.length).toBeGreaterThanOrEqual(2);
    const secondWindow = windows[1]!;
    const anchorMale = secondWindow.persons.find((p) => p.id === 'g5m');
    const anchorFemale = secondWindow.persons.find((p) => p.id === 'g5f');
    expect(anchorMale?.parentContinuationName).toBe('承前页·四世祖下');
    expect(anchorFemale?.parentContinuationName).toBe('承前页·四世祖下');

    const maleMeta = resolveDiaoxianNodeCaptions({
      person: { ...anchorMale!, continuationFromPageRef: 2 },
      direction: 'vertical',
      variant: 'style_1',
      pageNumberStyle: 'arabic',
      showSpouse: false,
    }).continuationBackMeta;
    expect(maleMeta).toEqual({ fatherNote: '四世祖之子', pageTag: '2' });

    const femaleMeta = resolveDiaoxianNodeCaptions({
      person: { ...anchorFemale!, continuationFromPageRef: 2 },
      direction: 'vertical',
      variant: 'style_1',
      pageNumberStyle: 'arabic',
      showSpouse: false,
    }).continuationBackMeta;
    expect(femaleMeta).toEqual({ fatherNote: '四世祖之女', pageTag: '2' });
  });
});

describe('horizontal & vertical lineage tree continuation / extent optimizations', () => {
  it('separates multiple overflow fathers in the same horizontal column instead of welding them to one top spine', () => {
    const persons: DiaoxianPerson[] = [
      { id: 'a1', name: '甲一', generation: 2, fatherId: 'fa', parentOnPrevPage: true },
      { id: 'a2', name: '甲二', generation: 2, fatherId: 'fa', parentOnPrevPage: true },
      { id: 'b1', name: '乙一', generation: 2, fatherId: 'fb', parentOnPrevPage: true },
      { id: 'b2', name: '乙二', generation: 2, fatherId: 'fb', parentOnPrevPage: true },
      { id: 'c1', name: '丙一', generation: 2, fatherId: 'fc', parentOnPrevPage: true },
    ];
    const layout = computeHorizontalDiaoxianLayout(persons, 4);
    const yById = new Map<string, number>([
      ['a1', 20],
      ['a2', 60],
      ['b1', 120],
      ['b2', 160],
      ['c1', 220],
    ]);
    const segs = computeHorizontalDiaoxianConnectors({
      edges: layout.edges,
      topContinuationNodes: layout.topContinuationNodes,
      getAnchor: (id) => ({ dotX: 80, y: yById.get(id) ?? 0, colIdx: 0 }),
      getSpineXForColumn: () => 50,
      getAnchorStubStartX: () => 50,
      contTopY: 0,
    });

    const verticalSpines = segs.filter(
      (s) => s.kind === 'top_continuation' && s.x1 === s.x2,
    );
    // Father A gets [0, 60] from contTopY; Father B gets isolated [120, 160]; Father C (single child) gets isolated anchor_stub only
    expect(verticalSpines).toEqual([
      { x1: 50, y1: 0, x2: 50, y2: 60, kind: 'top_continuation' },
      { x1: 50, y1: 120, x2: 50, y2: 160, kind: 'top_continuation' },
    ]);
    expect(
      segs.some(
        (s) => s.kind === 'anchor_stub' && s.y1 === 220 && s.y2 === 220,
      ),
    ).toBe(true);
  });

  it('prevents topSpouseContinuationNodes below an in-page spouse group from drawing a full-height top spine', () => {
    const persons: DiaoxianPerson[] = [
      { id: 'p1', name: '主一', generation: 1, fatherId: null },
      { id: 'p1s', name: '配一', generation: 1, fatherId: null, isSpouse: true, spouseOfId: 'p1' },
      { id: 'p2s', name: '承配', generation: 1, fatherId: null, isSpouse: true, spouseOfId: 'p0', parentOnPrevPage: true },
    ];
    const layout = computeHorizontalDiaoxianLayout(persons, 4);
    const yById = new Map<string, number>([
      ['p1', 20],
      ['p1s', 60],
      ['p2s', 140],
    ]);
    const segs = computeHorizontalDiaoxianConnectors({
      edges: layout.edges,
      spouseEdges: layout.spouseEdges,
      topContinuationNodes: layout.topContinuationNodes,
      topSpouseContinuationNodes: layout.topSpouseContinuationNodes,
      getAnchor: (id) => ({ dotX: 80, y: yById.get(id) ?? 0, colIdx: 0 }),
      getSpineXForColumn: () => 40,
      getSpouseBusXForColumn: () => 70,
      contTopY: 0,
    });
    // Must not draw a top_spouse_continuation vertical line from y=0 down to y=140 across p1/p1s
    expect(
      segs.some(
        (s) =>
          s.kind === 'top_spouse_continuation' &&
          s.x1 === s.x2 &&
          s.y1 === 0 &&
          s.y2 === 140,
      ),
    ).toBe(false);
    // Still draws the horizontal tick into p2s
    expect(
      segs.some(
        (s) =>
          s.kind === 'top_spouse_continuation' &&
          s.y1 === 140 &&
          s.y2 === 140 &&
          s.x2 === 80,
      ),
    ).toBe(true);
  });

  it('reserves extra horizontal extent in vertical layout when parentContinuationName is present', () => {
    const plain = computeVerticalDiaoxianLayout(
      [
        { id: 'n1', name: '甲', generation: 2, fatherId: null },
        { id: 'n2', name: '乙', generation: 2, fatherId: null },
      ],
      'rtl_center',
    );
    const withContLabel = computeVerticalDiaoxianLayout(
      [
        {
          id: 'n1',
          name: '甲',
          generation: 2,
          fatherId: null,
          parentContinuationName: '承前页·隆均下',
        },
        { id: 'n2', name: '乙', generation: 2, fatherId: null },
      ],
      'rtl_center',
    );
    expect(withContLabel.totalUnits).toBeGreaterThan(plain.totalUnits);
  });
});
