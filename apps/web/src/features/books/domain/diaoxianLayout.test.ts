import { describe, expect, it } from 'vitest';
import {
  computeHorizontalDiaoxianLayout,
  computeVerticalDiaoxianLayout,
} from './diaoxianLayout';

describe('diaoxianLayout (ADR-0113)', () => {
  const samplePersons = [
    { id: 'p1', name: '箕', generation: 1, fatherId: null, shixiPageRef: 6 },
    { id: 'p2', name: '法清', generation: 2, fatherId: 'p1', shixiPageRef: 6 },
    { id: 'p3', name: '良弼', generation: 3, fatherId: 'p2', shixiPageRef: 7 },
    { id: 'p4', name: '荣祥', generation: 4, fatherId: 'p3', shixiPageRef: 7 },
    { id: 'p5', name: '德祥', generation: 4, fatherId: 'p3', shixiPageRef: 7 },
    { id: 'p6', name: '仁祥', generation: 4, fatherId: 'p3', shixiPageRef: 7 },
  ];

  it('computes horizontal DFS row layout with parent aligned to first child and orthogonal edges', () => {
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

    // Edges connect p1->p2, p2->p3, p3->[p4,p5,p6]
    expect(layout.edges).toHaveLength(3);
    const p3Edge = layout.edges.find((e) => e.parentId === 'p3');
    expect(p3Edge?.childIds).toEqual(['p4', 'p5', 'p6']);
  });

  it('computes vertical tier layout with parent-child edges', () => {
    const layout = computeVerticalDiaoxianLayout(samplePersons);
    expect(layout.generations).toEqual([1, 2, 3, 4]);
    expect(layout.edges).toHaveLength(5);
    expect(layout.nodeById.get('p4')?.tierIdx).toBe(3);
    expect(layout.nodeById.get('p5')?.centerRatio).toBeCloseTo(0.5, 4);
  });
});
