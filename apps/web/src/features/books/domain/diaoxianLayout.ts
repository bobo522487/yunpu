import type { CompiledPage } from '../types';

export type DiaoxianPerson = NonNullable<CompiledPage['treePersons']>[number];

export interface HorizontalDiaoxianNode {
  person: DiaoxianPerson;
  colIdx: number;
  rowIdx: number;
  /** True for top-level lineage ancestors rendered with a hollow red ring ○ */
  isRoot: boolean;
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
  /** Nodes on vertical continuation pages whose parent was rendered on an earlier page */
  topContinuationNodes: HorizontalDiaoxianNode[];
}

export interface HorizontalDiaoxianWindowSlice {
  startGen: number;
  endGen: number;
  persons: DiaoxianPerson[];
  isHorizontalContinuation: boolean;
  isVerticalContinuation: boolean;
}

/**
 * Partition persons into overlapping horizontal generation windows (e.g. 1–9, 9–17, 17–25)
 * AND vertically slice any window whose DFS row count exceeds `maxRowsPerPage` (ADR-0114).
 * Nodes whose parent resides on an earlier vertical slice are marked `parentOnPrevPage: true`
 * so renderers draw a top-down red continuation spine directly into their red dots.
 */
export function buildHorizontalDiaoxianWindows(
  persons: DiaoxianPerson[],
  colCount = 9,
  maxRowsPerPage = 16,
): HorizontalDiaoxianWindowSlice[] {
  if (persons.length === 0) return [];
  const safeCols = Math.min(10, Math.max(2, colCount || 9));
  const safeMaxRows = Math.max(4, maxRowsPerPage || 16);
  const step = Math.max(1, safeCols - 1);
  const minGen = Math.min(...persons.map((p) => p.generation));
  const maxGen = Math.max(...persons.map((p) => p.generation));

  const byIdAll = new Map(persons.map((p) => [p.id, p]));
  const childrenByParent = new Map<string, DiaoxianPerson[]>();
  for (const p of persons) {
    if (p.fatherId) {
      const list = childrenByParent.get(p.fatherId) ?? [];
      list.push(p);
      childrenByParent.set(p.fatherId, list);
    }
  }

  const hasDescendantBeyond = (personId: string, genLimit: number): boolean => {
    const stack = [...(childrenByParent.get(personId) ?? [])];
    const visited = new Set<string>();
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur.id)) continue;
      visited.add(cur.id);
      if (cur.generation > genLimit) return true;
      for (const kid of childrenByParent.get(cur.id) ?? []) {
        stack.push(kid);
      }
    }
    return false;
  };

  const slices: HorizontalDiaoxianWindowSlice[] = [];
  let genWinIdx = 0;

  for (let startGen = minGen; startGen <= maxGen; startGen += step) {
    const endGen = startGen + safeCols - 1;
    const isHorizontalContinuation = genWinIdx > 0;
    let windowPersons: DiaoxianPerson[];

    if (!isHorizontalContinuation) {
      windowPersons = persons.filter(
        (p) => p.generation >= startGen && p.generation <= endGen,
      );
    } else {
      // For continuation windows (e.g. 9–17), include anchors at startGen that have
      // descendants in (startGen..endGen], plus all persons in (startGen..endGen].
      const descendants = persons.filter(
        (p) => p.generation > startGen && p.generation <= endGen,
      );
      if (descendants.length === 0) break;

      const anchorMap = new Map<string, DiaoxianPerson>();
      for (const p of persons) {
        if (p.generation === startGen && hasDescendantBeyond(p.id, startGen)) {
          anchorMap.set(p.id, p);
        }
      }
      // If any descendant has a generation-gap father (< startGen), keep an anchor/flag so no dot is left unlinked
      const normalizedDescendants = descendants.map((d) => {
        if (d.fatherId && !anchorMap.has(d.fatherId)) {
          const father = byIdAll.get(d.fatherId);
          if (father && father.generation < startGen) {
            return { ...d, parentOnPrevPage: true };
          }
        }
        return d;
      });
      windowPersons = [...anchorMap.values(), ...normalizedDescendants];
    }

    if (windowPersons.length > 0) {
      const fullLayout = computeHorizontalDiaoxianLayout(windowPersons, safeCols);
      if (fullLayout.totalRows <= safeMaxRows) {
        slices.push({
          startGen,
          endGen,
          persons: windowPersons,
          isHorizontalContinuation,
          isVerticalContinuation: false,
        });
      } else {
        // Vertically paginate by row slices so dense branches never clip and continue cleanly across pages
        for (let rowStart = 0; rowStart < fullLayout.totalRows; rowStart += safeMaxRows) {
          const rowEnd = rowStart + safeMaxRows;
          const sliceNodes = fullLayout.nodes.filter(
            (n) => n.rowIdx >= rowStart && n.rowIdx < rowEnd,
          );
          if (sliceNodes.length === 0) continue;
          const sliceIds = new Set(sliceNodes.map((n) => n.person.id));
          const isVerticalContinuation = rowStart > 0;
          const slicePersons = sliceNodes.map((n) => {
            const hasParentOnPrevSlice =
              isVerticalContinuation &&
              Boolean(n.person.fatherId) &&
              !sliceIds.has(n.person.fatherId!) &&
              fullLayout.nodeById.has(n.person.fatherId!);
            return hasParentOnPrevSlice
              ? { ...n.person, parentOnPrevPage: true }
              : n.person;
          });
          slices.push({
            startGen,
            endGen,
            persons: slicePersons,
            isHorizontalContinuation,
            isVerticalContinuation,
          });
        }
      }
    }

    genWinIdx += 1;
    if (endGen >= maxGen) break;
  }

  return slices;
}

/**
 * Compute deterministic left-to-right DFS row layout for horizontal lineage trees (ADR-0112/0113/0114).
 * Parents align on the same row as their first child; sibling branches stack downward.
 */
export function computeHorizontalDiaoxianLayout(
  persons: DiaoxianPerson[],
  requestedColCount = 9,
): HorizontalDiaoxianLayout {
  if (persons.length === 0) {
    return {
      minGen: 1,
      colCount: Math.min(10, Math.max(1, requestedColCount)),
      totalRows: 1,
      nodes: [],
      edges: [],
      nodeById: new Map(),
      topContinuationNodes: [],
    };
  }

  const minGen = Math.min(...persons.map((p) => p.generation));
  const maxDataGen = Math.max(...persons.map((p) => p.generation));
  const colCount = Math.min(
    10,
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

  const rootIds = new Set(roots.map((r) => r.id));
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
  for (const p of visiblePersons) {
    if (!rowById.has(p.id)) {
      assignRows(p);
    }
  }

  const nodes: HorizontalDiaoxianNode[] = visiblePersons.map((person) => {
    const colIdx = person.generation - minGen;
    return {
      person,
      colIdx,
      rowIdx: rowById.get(person.id) ?? 0,
      isRoot:
        colIdx === 0 &&
        rootIds.has(person.id) &&
        !person.fatherId &&
        !person.continuationFromPageRef &&
        !person.parentOnPrevPage,
    };
  });
  const nodeById = new Map(nodes.map((n) => [n.person.id, n]));
  const edges: HorizontalDiaoxianEdge[] = [];
  for (const [parentId, kids] of kidsOf.entries()) {
    if (kids.length > 0) {
      edges.push({ parentId, childIds: kids.map((k) => k.id) });
    }
  }
  const topContinuationNodes = nodes.filter(
    (n) => Boolean(n.person.parentOnPrevPage) && (!n.person.fatherId || !byId.has(n.person.fatherId)),
  );

  return {
    minGen,
    colCount,
    totalRows: Math.max(1, nextRow),
    nodes,
    edges,
    nodeById,
    topContinuationNodes,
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
