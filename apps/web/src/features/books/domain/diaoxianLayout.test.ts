import { describe, expect, it } from 'vitest';
import {
  buildHorizontalDiaoxianWindows,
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
    expect(windows[1].persons.map((p) => p.id)).toEqual(['g9', 'g10', 'g11', 'g12']);
  });

  it('computes vertical tier layout with parent-child edges', () => {
    const layout = computeVerticalDiaoxianLayout(samplePersons);
    expect(layout.generations).toEqual([1, 2, 3, 4]);
    expect(layout.edges).toHaveLength(5);
    expect(layout.nodeById.get('p4')?.tierIdx).toBe(3);
    expect(layout.nodeById.get('p5')?.centerRatio).toBeCloseTo(0.5, 4);
  });
});
