import type { CompiledPage } from '../types';

export type DiaoxianPerson = NonNullable<CompiledPage['treePersons']>[number];

export interface HorizontalDiaoxianNode {
  person: DiaoxianPerson;
  colIdx: number;
  rowIdx: number;
}

export interface HorizontalDiaoxianEdge {
  parentId: string;
  childIds: string[];
}

export interface HorizontalDiaoxianLayout {
  minGen: number;
  colCount: number;
  totalRows: number;
  nodes: HorizontalDiaoxianNode[];
  edges: HorizontalDiaoxianEdge[];
  nodeById: Map<string, HorizontalDiaoxianNode>;
}

/**
 * Compute deterministic left-to-right DFS row layout for horizontal lineage trees (ADR-0112/0113).
 * Parents align on the same row as their first child; sibling branches stack downward.
 */
export function computeHorizontalDiaoxianLayout(
  persons: DiaoxianPerson[],
  requestedColCount = 9,
): HorizontalDiaoxianLayout {
  if (persons.length === 0) {
    return {
      minGen: 1,
      colCount: Math.min(9, Math.max(1, requestedColCount)),
      totalRows: 1,
      nodes: [],
      edges: [],
      nodeById: new Map(),
    };
  }

  const minGen = Math.min(...persons.map((p) => p.generation));
  const maxDataGen = Math.max(...persons.map((p) => p.generation));
  const colCount = Math.min(
    9,
    Math.max(1, Math.max(requestedColCount || 9, maxDataGen - minGen + 1)),
  );

  const visiblePersons = persons.filter((p) => p.generation < minGen + colCount);
  const byId = new Map(visiblePersons.map((p) => [p.id, p]));
  const kidsOf = new Map<string, DiaoxianPerson[]>();
  const roots: DiaoxianPerson[] = [];

  for (const p of visiblePersons) {
    if (p.fatherId && byId.has(p.fatherId)) {
      const list = kidsOf.get(p.fatherId) ?? [];
      list.push(p);
      kidsOf.set(p.fatherId, list);
    } else {
      roots.push(p);
    }
  }

  const rowById = new Map<string, number>();
  let nextRow = 0;

  const assignRows = (p: DiaoxianPerson): number => {
    const existing = rowById.get(p.id);
    if (existing !== undefined) return existing;
    const kids = kidsOf.get(p.id) ?? [];
    if (kids.length === 0) {
      const row = nextRow++;
      rowById.set(p.id, row);
      return row;
    }
    const firstRow = assignRows(kids[0]);
    rowById.set(p.id, firstRow);
    for (let i = 1; i < kids.length; i++) {
      assignRows(kids[i]);
    }
    return firstRow;
  };

  for (const root of roots) {
    assignRows(root);
  }
  // Ensure any cyclic or unvisited node still gets a row
  for (const p of visiblePersons) {
    if (!rowById.has(p.id)) {
      assignRows(p);
    }
  }

  const nodes: HorizontalDiaoxianNode[] = visiblePersons.map((person) => ({
    person,
    colIdx: person.generation - minGen,
    rowIdx: rowById.get(person.id) ?? 0,
  }));
  const nodeById = new Map(nodes.map((n) => [n.person.id, n]));
  const edges: HorizontalDiaoxianEdge[] = [];
  for (const [parentId, kids] of kidsOf.entries()) {
    if (kids.length > 0) {
      edges.push({ parentId, childIds: kids.map((k) => k.id) });
    }
  }

  return {
    minGen,
    colCount,
    totalRows: Math.max(1, nextRow),
    nodes,
    edges,
    nodeById,
  };
}

export interface VerticalDiaoxianNode {
  person: DiaoxianPerson;
  tierIdx: number;
  /** Center X in [0, 1] normalized across usable tier width */
  centerRatio: number;
}

export interface VerticalDiaoxianLayout {
  generations: number[];
  nodes: VerticalDiaoxianNode[];
  edges: Array<{ parentId: string; childId: string }>;
  nodeById: Map<string, VerticalDiaoxianNode>;
}

/**
 * Compute normalized tier-by-tier layout for classical top-to-bottom diaoxian trees.
 */
export function computeVerticalDiaoxianLayout(
  persons: DiaoxianPerson[],
): VerticalDiaoxianLayout {
  if (persons.length === 0) {
    return { generations: [], nodes: [], edges: [], nodeById: new Map() };
  }
  const generations = Array.from(new Set(persons.map((p) => p.generation))).sort(
    (a, b) => a - b,
  );
  const nodes: VerticalDiaoxianNode[] = [];

  generations.forEach((gen, tierIdx) => {
    const tierPersons = persons.filter((p) => p.generation === gen);
    const count = Math.max(1, tierPersons.length);
    tierPersons.forEach((person, idx) => {
      nodes.push({
        person,
        tierIdx,
        centerRatio: (idx + 0.5) / count,
      });
    });
  });

  const nodeById = new Map(nodes.map((n) => [n.person.id, n]));
  const edges: Array<{ parentId: string; childId: string }> = [];
  for (const p of persons) {
    if (p.fatherId && nodeById.has(p.fatherId) && nodeById.has(p.id)) {
      edges.push({ parentId: p.fatherId, childId: p.id });
    }
  }

  return { generations, nodes, edges, nodeById };
}
