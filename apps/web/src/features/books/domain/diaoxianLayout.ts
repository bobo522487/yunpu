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

export interface HorizontalDiaoxianSpouseEdge {
  partnerId: string;
  spouseIds: string[];
}

export interface HorizontalDiaoxianLayout {
  minGen: number;
  colCount: number;
  totalRows: number;
  nodes: HorizontalDiaoxianNode[];
  edges: HorizontalDiaoxianEdge[];
  /** Same-column marriage bus edges from a main-line partner to attached spouse rows (ADR-0123) */
  spouseEdges: HorizontalDiaoxianSpouseEdge[];
  nodeById: Map<string, HorizontalDiaoxianNode>;
  /** Nodes on vertical continuation pages whose bloodline parent was rendered on an earlier page */
  topContinuationNodes: HorizontalDiaoxianNode[];
  /** Spouse nodes on vertical continuation pages whose main-line partner was rendered on an earlier page */
  topSpouseContinuationNodes: HorizontalDiaoxianNode[];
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
 * AND vertically slice any window whose DFS row count exceeds `maxRowsPerPage` (ADR-0114 / ADR-0123).
 * - Horizontal continuation anchors carry only spouses that have descendants beyond `startGen`
 *   (along with their main-line partner) so no child bloodline edge is left dangling.
 * - Vertical pagination avoids splitting a main-line partner from their first spouse across pages.
 * - Nodes whose parent/partner resides on an earlier vertical slice are marked `parentOnPrevPage: true`
 *   so renderers draw a top-down continuation line directly into their dot.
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
  const spousesByPartnerAll = new Map<string, DiaoxianPerson[]>();
  for (const p of persons) {
    if (p.isSpouse && p.spouseOfId) {
      const list = spousesByPartnerAll.get(p.spouseOfId) ?? [];
      list.push(p);
      spousesByPartnerAll.set(p.spouseOfId, list);
    } else if (p.fatherId) {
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
      for (const sp of spousesByPartnerAll.get(cur.id) ?? []) {
        for (const spKid of childrenByParent.get(sp.id) ?? []) {
          stack.push(spKid);
        }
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

      const anchorIds = new Set<string>();
      for (const p of persons) {
        if (p.generation !== startGen) continue;
        if (p.isSpouse) {
          if (hasDescendantBeyond(p.id, startGen)) {
            anchorIds.add(p.id);
            if (p.spouseOfId && byIdAll.has(p.spouseOfId)) {
              anchorIds.add(p.spouseOfId);
            }
          }
        } else {
          const directHasDesc = hasDescendantBeyond(p.id, startGen);
          const spouseHasDesc = (spousesByPartnerAll.get(p.id) ?? []).some(
            (sp) => hasDescendantBeyond(sp.id, startGen),
          );
          if (directHasDesc || spouseHasDesc) {
            anchorIds.add(p.id);
          }
        }
      }
      // Preserve original ordering so partners always precede their spouses
      const anchors = persons.filter((p) => anchorIds.has(p.id));
      // If any descendant has a generation-gap father (< startGen), keep a flag so no dot is left unlinked
      const normalizedDescendants = descendants.map((d) => {
        if (!d.isSpouse && d.fatherId && !anchorIds.has(d.fatherId)) {
          const father = byIdAll.get(d.fatherId);
          if (father && father.generation < startGen) {
            return { ...d, parentOnPrevPage: true };
          }
        }
        return d;
      });
      windowPersons = [...anchors, ...normalizedDescendants];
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
        // Avoid splitting a main-line partner from their first spouse across vertical page breaks (ADR-0123)
        const noBreakAfterRow = new Set<number>();
        for (const sEdge of fullLayout.spouseEdges) {
          const partnerNode = fullLayout.nodeById.get(sEdge.partnerId);
          const firstSpouseNode = sEdge.spouseIds[0]
            ? fullLayout.nodeById.get(sEdge.spouseIds[0])
            : undefined;
          if (
            partnerNode &&
            firstSpouseNode &&
            firstSpouseNode.rowIdx === partnerNode.rowIdx + 1
          ) {
            noBreakAfterRow.add(partnerNode.rowIdx);
          }
        }

        // Vertically paginate by row slices so dense branches never clip and continue cleanly across pages
        let rowStart = 0;
        while (rowStart < fullLayout.totalRows) {
          let rowEnd = Math.min(fullLayout.totalRows, rowStart + safeMaxRows);
          if (
            rowEnd < fullLayout.totalRows &&
            rowEnd - 1 > rowStart &&
            noBreakAfterRow.has(rowEnd - 1)
          ) {
            rowEnd -= 1;
          }
          const sliceNodes = fullLayout.nodes.filter(
            (n) => n.rowIdx >= rowStart && n.rowIdx < rowEnd,
          );
          const isVerticalContinuation = rowStart > 0;
          rowStart = rowEnd;
          if (sliceNodes.length === 0) continue;

          const sliceIds = new Set(sliceNodes.map((n) => n.person.id));
          const slicePersons = sliceNodes.map((n) => {
            const hasParentOnPrevSlice = n.person.isSpouse
              ? isVerticalContinuation &&
                Boolean(n.person.spouseOfId) &&
                !sliceIds.has(n.person.spouseOfId!) &&
                fullLayout.nodeById.has(n.person.spouseOfId!)
              : isVerticalContinuation &&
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
 * Compute deterministic left-to-right DFS row layout for horizontal lineage trees (ADR-0112/0113/0114/0123).
 * - Unmarried members & spouse nodes align on the same row as their first child.
 * - Main-line members with attached spouses occupy their own row, followed immediately below
 *   in the same generation column by each spouse (whose children align with that spouse's row),
 *   and then any unassigned children.
 */
export type HorizontalDiaoxianAlign = 'top' | 'center';
export type VerticalDiaoxianMode = 'rtl_center' | 'rtl_right' | 'ltr_left';

export function computeHorizontalDiaoxianLayout(
  persons: DiaoxianPerson[],
  requestedColCount = 9,
  align: HorizontalDiaoxianAlign = 'top',
): HorizontalDiaoxianLayout {
  if (persons.length === 0) {
    return {
      minGen: 1,
      colCount: Math.min(10, Math.max(1, requestedColCount)),
      totalRows: 1,
      nodes: [],
      edges: [],
      spouseEdges: [],
      nodeById: new Map(),
      topContinuationNodes: [],
      topSpouseContinuationNodes: [],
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
  const spousesOf = new Map<string, DiaoxianPerson[]>();
  const roots: DiaoxianPerson[] = [];

  for (const p of visiblePersons) {
    if (p.isSpouse) {
      if (p.spouseOfId && byId.has(p.spouseOfId)) {
        const list = spousesOf.get(p.spouseOfId) ?? [];
        list.push(p);
        spousesOf.set(p.spouseOfId, list);
      } else {
        // Continuation spouse whose partner was rendered on an earlier vertical slice
        roots.push(p);
      }
    } else if (p.fatherId && byId.has(p.fatherId)) {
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
    const attachedSpouses = spousesOf.get(p.id) ?? [];
    const kids = kidsOf.get(p.id) ?? [];

    if (attachedSpouses.length === 0) {
      if (kids.length === 0) {
        const row = nextRow++;
        rowById.set(p.id, row);
        return row;
      }
      const kidRows = kids.map((k) => assignRows(k));
      const targetRow =
        align === 'center'
          ? (kidRows[0]! + kidRows[kidRows.length - 1]!) / 2
          : kidRows[0]!;
      rowById.set(p.id, targetRow);
      return targetRow;
    }

    const selfRow = nextRow++;
    rowById.set(p.id, selfRow);
    for (const sp of attachedSpouses) {
      assignRows(sp);
    }
    for (const kid of kids) {
      assignRows(kid);
    }
    return selfRow;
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
        !person.isSpouse &&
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
  const spouseEdges: HorizontalDiaoxianSpouseEdge[] = [];
  for (const [partnerId, sps] of spousesOf.entries()) {
    if (sps.length > 0) {
      spouseEdges.push({ partnerId, spouseIds: sps.map((s) => s.id) });
    }
  }
  const topContinuationNodes = nodes.filter(
    (n) =>
      !n.person.isSpouse &&
      Boolean(n.person.parentOnPrevPage) &&
      (!n.person.fatherId || !byId.has(n.person.fatherId)),
  );
  const topSpouseContinuationNodes = nodes.filter(
    (n) =>
      Boolean(n.person.isSpouse) &&
      Boolean(n.person.parentOnPrevPage) &&
      (!n.person.spouseOfId || !byId.has(n.person.spouseOfId)),
  );

  return {
    minGen,
    colCount,
    totalRows: Math.max(1, nextRow),
    nodes,
    edges,
    spouseEdges,
    nodeById,
    topContinuationNodes,
    topSpouseContinuationNodes,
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
  mode: VerticalDiaoxianMode = 'rtl_center',
): VerticalDiaoxianLayout {
  if (persons.length === 0) {
    return { generations: [], nodes: [], edges: [], nodeById: new Map() };
  }
  const generations = Array.from(new Set(persons.map((p) => p.generation))).sort(
    (a, b) => a - b,
  );
  const tierIdxByGen = new Map(generations.map((g, i) => [g, i]));
  const byId = new Map(persons.map((p) => [p.id, p]));
  const kidsOf = new Map<string, DiaoxianPerson[]>();
  const roots: DiaoxianPerson[] = [];

  for (const p of persons) {
    if (p.fatherId && byId.has(p.fatherId)) {
      const list = kidsOf.get(p.fatherId) ?? [];
      list.push(p);
      kidsOf.set(p.fatherId, list);
    } else {
      roots.push(p);
    }
  }

  const colById = new Map<string, number>();
  let nextCol = 0;

  const assignCols = (p: DiaoxianPerson): number => {
    const existing = colById.get(p.id);
    if (existing !== undefined) return existing;
    const kids = kidsOf.get(p.id) ?? [];
    if (kids.length === 0) {
      const col = nextCol++;
      colById.set(p.id, col);
      return col;
    }
    const kidCols = kids.map((k) => assignCols(k));
    const col =
      mode === 'rtl_center'
        ? (kidCols[0]! + kidCols[kidCols.length - 1]!) / 2
        : kidCols[0]!;
    colById.set(p.id, col);
    return col;
  };

  for (const root of roots) {
    assignCols(root);
  }
  for (const p of persons) {
    if (!colById.has(p.id)) {
      assignCols(p);
    }
  }

  const totalCols = Math.max(1, nextCol);
  const isRtl = mode !== 'ltr_left';
  const nodes: VerticalDiaoxianNode[] = persons.map((person) => {
    const col = colById.get(person.id) ?? 0;
    const rawRatio = (col + 0.5) / totalCols;
    return {
      person,
      tierIdx: tierIdxByGen.get(person.generation) ?? 0,
      centerRatio: isRtl ? 1 - rawRatio : rawRatio,
    };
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

export interface DiaoxianLineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind:
    | 'parent_child'
    | 'top_continuation'
    | 'spouse_bus'
    | 'top_spouse_continuation';
}

export interface DiaoxianNodeAnchor {
  dotX: number;
  y: number;
  rightX?: number;
  colIdx?: number;
}

/**
 * Pure 2D orthogonal connector routing shared by both SVG (`CompiledPageRenderer`)
 * and Canvas (`pdfLineageRenderer`) adapters so bloodline forks, marriage buses,
 * and vertical top-continuation spines stay pixel-identical across preview and PDF Export.
 */
export function computeHorizontalDiaoxianConnectors(params: {
  edges: HorizontalDiaoxianEdge[];
  spouseEdges?: HorizontalDiaoxianSpouseEdge[];
  topContinuationNodes: HorizontalDiaoxianNode[];
  topSpouseContinuationNodes?: HorizontalDiaoxianNode[];
  getAnchor: (personId: string) => DiaoxianNodeAnchor | undefined;
  getSpineXForColumn: (colIdx: number, fallbackParentRightX?: number) => number;
  getSpouseBusXForColumn?: (colIdx: number, fallbackDotX?: number) => number;
  contTopY: number;
  defaultRightOffset?: number;
}): DiaoxianLineSegment[] {
  const {
    edges,
    spouseEdges = [],
    topContinuationNodes,
    topSpouseContinuationNodes = [],
    getAnchor,
    getSpineXForColumn,
    getSpouseBusXForColumn,
    contTopY,
    defaultRightOffset = 0,
  } = params;
  const segments: DiaoxianLineSegment[] = [];

  for (const edge of edges) {
    const parentPos = getAnchor(edge.parentId);
    if (!parentPos) continue;
    const childAnchors = edge.childIds
      .map((id) => getAnchor(id))
      .filter((a): a is DiaoxianNodeAnchor => Boolean(a));
    if (childAnchors.length === 0) continue;

    const firstChildX = childAnchors[0].dotX;
    const parentRightX = parentPos.rightX ?? parentPos.dotX + defaultRightOffset;
    const spineX = getSpineXForColumn(-1, Math.min(parentRightX, firstChildX));

    const ys = [parentPos.y, ...childAnchors.map((c) => c.y)];
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    segments.push({
      x1: parentRightX,
      y1: parentPos.y,
      x2: spineX,
      y2: parentPos.y,
      kind: 'parent_child',
    });
    if (maxY > minY) {
      segments.push({
        x1: spineX,
        y1: minY,
        x2: spineX,
        y2: maxY,
        kind: 'parent_child',
      });
    }
    for (const c of childAnchors) {
      segments.push({
        x1: spineX,
        y1: c.y,
        x2: c.dotX,
        y2: c.y,
        kind: 'parent_child',
      });
    }
  }

  for (const sEdge of spouseEdges) {
    const partnerPos = getAnchor(sEdge.partnerId);
    if (!partnerPos) continue;
    const spAnchors = sEdge.spouseIds
      .map((id) => getAnchor(id))
      .filter((a): a is DiaoxianNodeAnchor => Boolean(a));
    if (spAnchors.length === 0) continue;

    const busX =
      getSpouseBusXForColumn?.(partnerPos.colIdx ?? 0, partnerPos.dotX) ??
      partnerPos.dotX;
    const ys = [partnerPos.y, ...spAnchors.map((a) => a.y)];
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    if (busX !== partnerPos.dotX) {
      segments.push({
        x1: busX,
        y1: partnerPos.y,
        x2: partnerPos.dotX,
        y2: partnerPos.y,
        kind: 'spouse_bus',
      });
    }
    if (maxY > minY) {
      segments.push({
        x1: busX,
        y1: minY,
        x2: busX,
        y2: maxY,
        kind: 'spouse_bus',
      });
    }
    for (const sp of spAnchors) {
      if (busX !== sp.dotX) {
        segments.push({
          x1: busX,
          y1: sp.y,
          x2: sp.dotX,
          y2: sp.y,
          kind: 'spouse_bus',
        });
      }
    }
  }

  if (topContinuationNodes.length > 0) {
    const byCol = new Map<number, DiaoxianNodeAnchor[]>();
    for (const tn of topContinuationNodes) {
      const anchor = getAnchor(tn.person.id);
      if (!anchor) continue;
      const list = byCol.get(tn.colIdx) ?? [];
      list.push(anchor);
      byCol.set(tn.colIdx, list);
    }
    for (const [colIdx, anchors] of byCol.entries()) {
      const spineX = getSpineXForColumn(colIdx);
      const maxY = Math.max(...anchors.map((a) => a.y));
      segments.push({
        x1: spineX,
        y1: contTopY,
        x2: spineX,
        y2: maxY,
        kind: 'top_continuation',
      });
      for (const a of anchors) {
        segments.push({
          x1: spineX,
          y1: a.y,
          x2: a.dotX,
          y2: a.y,
          kind: 'top_continuation',
        });
      }
    }
  }

  if (topSpouseContinuationNodes.length > 0) {
    const byCol = new Map<number, DiaoxianNodeAnchor[]>();
    for (const tn of topSpouseContinuationNodes) {
      const anchor = getAnchor(tn.person.id);
      if (!anchor) continue;
      const list = byCol.get(tn.colIdx) ?? [];
      list.push(anchor);
      byCol.set(tn.colIdx, list);
    }
    for (const [colIdx, anchors] of byCol.entries()) {
      const busX =
        getSpouseBusXForColumn?.(colIdx, anchors[0]?.dotX) ??
        anchors[0]?.dotX ??
        0;
      const maxY = Math.max(...anchors.map((a) => a.y));
      segments.push({
        x1: busX,
        y1: contTopY,
        x2: busX,
        y2: maxY,
        kind: 'top_spouse_continuation',
      });
      for (const a of anchors) {
        if (busX !== a.dotX) {
          segments.push({
            x1: busX,
            y1: a.y,
            x2: a.dotX,
            y2: a.y,
            kind: 'top_spouse_continuation',
          });
        }
      }
    }
  }

  return segments;
}
