import { LINEAGE_TREE_VARIANT_MATRIX } from './bookLayoutPresets';
import { formatCompactDiaoxianLifespan } from './bookLineagePages';
import { describe, expect, it } from 'vitest';
import {
  buildHorizontalDiaoxianWindows,
  computeHorizontalDiaoxianConnectors,
  computeHorizontalDiaoxianLayout,
  computeVerticalDiaoxianLayout,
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

    // Overflow children (c5, c6) carry parentOnPrevPage so page 2 renders a top-down red spine
    expect(slices[1].persons.map((p) => p.id)).toEqual(['c5', 'c6']);
    expect(slices[1].persons.every((p) => p.parentOnPrevPage === true)).toBe(true);

    const page2Layout = computeHorizontalDiaoxianLayout(slices[1].persons, 9);
    expect(page2Layout.topContinuationNodes.map((n) => n.person.id)).toEqual(['c5', 'c6']);
    expect(page2Layout.nodes.every((n) => n.isRoot === false)).toBe(true);
  });

  it('marks generation-gap descendants on continuation windows with parentOnPrevPage', () => {
    const gapLineage = [
      { id: 'g1', name: '始祖', generation: 1, fatherId: null, shixiPageRef: 1 },
      { id: 'g8', name: '八世', generation: 8, fatherId: 'g1', shixiPageRef: 2 },
      { id: 'g10', name: '十世', generation: 10, fatherId: 'g8', shixiPageRef: 3 },
    ];

    const slices = buildHorizontalDiaoxianWindows(gapLineage, 9);
    expect(slices).toHaveLength(2);
    const g10 = slices[1].persons.find((p) => p.id === 'g10');
    expect(g10?.parentOnPrevPage).toBe(true);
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
    expect(allSpecs).toHaveLength(6);
    for (const spec of allSpecs) {
      expect(spec.label).not.toMatch(/回纹|黑标|黑牌|双线黑框/);
      expect(spec.desc).not.toMatch(/回纹|黑标|黑牌|双线黑框/);
    }
    expect(LINEAGE_TREE_VARIANT_MATRIX.vertical.map((s) => s.label)).toEqual([
      '样式一 · 右标居中垂丝',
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
