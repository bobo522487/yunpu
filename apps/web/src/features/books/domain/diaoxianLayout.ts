import { toChineseNumeral } from '@yunpu/genealogy-core';
import type { BookLineageTreeVariant, CompiledPage } from '../types';
import { resolveDiaoxianSpouseItems } from './bookPageScene';
import { formatCompactPageNo } from './bookTypesettingSpec';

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

export interface VerticalDiaoxianLayoutOptions {
  /** Reserve asymmetric right-side column width for upright spouse annotations (1–2 cols). */
  showSpouse?: boolean;
  /** Hard ceiling on leaf columns per vertical diaoxian page for generous whitespace (default 10). */
  maxLeavesPerPage?: number;
}

export interface VerticalDiaoxianLayout {
  generations: number[];
  nodes: VerticalDiaoxianNode[];
  edges: Array<{ parentId: string; childId: string }>;
  nodeById: Map<string, VerticalDiaoxianNode>;
  /** Total horizontal span in normalized single-person column units. */
  totalUnits: number;
}

function computeVerticalNodeExtents(
  p: DiaoxianPerson,
  showSpouse: boolean,
): { leftExtent: number; rightExtent: number } {
  const digits = p.shixiPageRef ? String(p.shixiPageRef).length : 0;
  // Reserve symmetric horizontal half-width for centered bottom page refs (e.g. 105页 / 下接105页)
  // so adjacent vertical columns never overlap even at 3–4 digit page numbers or 承前启后 labels.
  const hasCont = Boolean(p.continuationPageRef || p.continuationFromPageRef);
  const captionHalf = hasCont
    ? 1.08
    : digits >= 4
      ? 0.96
      : digits === 3
        ? 0.84
        : digits >= 1
          ? 0.72
          : 0.62;
  const spouseCount = showSpouse
    ? Math.min(2, resolveDiaoxianSpouseItems(p, true).length)
    : 0;
  const inlineBriefCols = p.inlineBriefBio
    ? Math.min(2, Math.max(1, Math.ceil(Array.from(p.inlineBriefBio).length / 10)))
    : 0;
  const briefExtra = inlineBriefCols > 0 ? inlineBriefCols * 0.66 : 0;
  return {
    leftExtent: Math.max(captionHalf, 0.62 + briefExtra),
    rightExtent: Math.max(captionHalf, 0.62 + spouseCount * 0.68),
  };
}

export interface VerticalDiaoxianWindowSlice {
  startGen: number;
  endGen: number;
  persons: DiaoxianPerson[];
  isHorizontalContinuation: boolean;
  isWidthSplitContinuation: boolean;
}

/**
 * Partition persons for vertical diaoxian trees by:
 * 1. Overlapping generation windows (e.g. 1–8, 8–15), AND
 * 2. Horizontal column-width budget (`maxUnitsPerPage`) inside each generation window.
 * Every width-split page preserves the full in-window ancestor chain of its leaves so
 * zero nodes lose their parent connector line and every column stays readable.
 */
export function buildVerticalDiaoxianWindows(
  persons: DiaoxianPerson[],
  genCount = 5,
  maxUnitsPerPage = 16,
  mode: VerticalDiaoxianMode = 'rtl_center',
  options?: VerticalDiaoxianLayoutOptions,
): VerticalDiaoxianWindowSlice[] {
  if (persons.length === 0) return [];
  const safeGens = Math.min(10, Math.max(2, genCount || 5));
  const safeBudget = Math.max(4, maxUnitsPerPage || 16);
  const safeMaxLeaves = Math.max(1, options?.maxLeavesPerPage ?? 10);
  const showSpouse = Boolean(options?.showSpouse);
  const step = Math.max(1, safeGens - 1);
  const minGen = Math.min(...persons.map((p) => p.generation));
  const maxGen = Math.max(...persons.map((p) => p.generation));

  const byIdAll = new Map(persons.map((p) => [p.id, p]));
  const kidsAll = new Map<string, DiaoxianPerson[]>();
  for (const p of persons) {
    if (p.fatherId) {
      const list = kidsAll.get(p.fatherId) ?? [];
      list.push(p);
      kidsAll.set(p.fatherId, list);
    }
  }

  const hasDescendantBeyond = (id: string, genLimit: number): boolean => {
    const stack = [...(kidsAll.get(id) ?? [])];
    const visited = new Set<string>();
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur.id)) continue;
      visited.add(cur.id);
      if (cur.generation > genLimit) return true;
      for (const kid of kidsAll.get(cur.id) ?? []) {
        stack.push(kid);
      }
    }
    return false;
  };

  const isRtl = mode !== 'ltr_left';
  const slices: VerticalDiaoxianWindowSlice[] = [];
  let genWinIdx = 0;

  for (let startGen = minGen; startGen <= maxGen; startGen += step) {
    const endGen = startGen + safeGens - 1;
    const isHorizontalContinuation = genWinIdx > 0;

    let windowPersons: DiaoxianPerson[];
    if (!isHorizontalContinuation) {
      windowPersons = persons.filter(
        (p) => p.generation >= startGen && p.generation <= endGen,
      );
    } else {
      const descendants = persons.filter(
        (p) => p.generation > startGen && p.generation <= endGen,
      );
      if (descendants.length === 0) break;

      const anchorIds = new Set<string>();
      for (const p of persons) {
        if (p.generation === startGen && hasDescendantBeyond(p.id, startGen)) {
          anchorIds.add(p.id);
        }
      }
      const anchors = persons.filter((p) => anchorIds.has(p.id));
      const normalizedDescendants = descendants.map((d) => {
        if (d.fatherId && !anchorIds.has(d.fatherId)) {
          const father = byIdAll.get(d.fatherId);
          if (father && father.generation < startGen) {
            return {
              ...d,
              parentOnPrevPage: true,
              parentContinuationName: `承前页·${father.name}下`,
            };
          }
        }
        return d;
      });
      windowPersons = [...anchors, ...normalizedDescendants];
    }

    if (windowPersons.length > 0) {
      const fullLayout = computeVerticalDiaoxianLayout(windowPersons, mode, {
        showSpouse,
      });
      const winParentIds = new Set(
        windowPersons
          .map((p) => p.fatherId)
          .filter((fid): fid is string => Boolean(fid)),
      );
      const totalWinLeaves = windowPersons.filter(
        (p) => !winParentIds.has(p.id),
      ).length;
      if (
        fullLayout.totalUnits <= safeBudget &&
        totalWinLeaves <= safeMaxLeaves
      ) {
        slices.push({
          startGen,
          endGen,
          persons: windowPersons,
          isHorizontalContinuation,
          isWidthSplitContinuation: false,
        });
      } else {
        // Order leaves in visual left-to-right DFS order and pack them into pages
        // while keeping each leaf's in-window ancestor chain so zero edges break.
        const winById = new Map(windowPersons.map((p) => [p.id, p]));
        const winKids = new Map<string, DiaoxianPerson[]>();
        const winRoots: DiaoxianPerson[] = [];
        for (const p of windowPersons) {
          if (p.fatherId && winById.has(p.fatherId)) {
            const list = winKids.get(p.fatherId) ?? [];
            list.push(p);
            winKids.set(p.fatherId, list);
          } else {
            winRoots.push(p);
          }
        }
        const orderedRoots = isRtl ? [...winRoots].reverse() : winRoots;
        const collectWithAncestors = (leaves: DiaoxianPerson[]): DiaoxianPerson[] => {
          const keep = new Set<string>();
          for (const leaf of leaves) {
            let cur: DiaoxianPerson | undefined = leaf;
            while (cur && !keep.has(cur.id)) {
              keep.add(cur.id);
              cur = cur.fatherId ? winById.get(cur.fatherId) : undefined;
            }
          }
          return windowPersons.filter((p) => keep.has(p.id));
        };

        const collectSubtreeLeaves = (root: DiaoxianPerson): DiaoxianPerson[] => {
          const out: DiaoxianPerson[] = [];
          const seenSub = new Set<string>();
          const walkSub = (p: DiaoxianPerson) => {
            if (seenSub.has(p.id)) return;
            seenSub.add(p.id);
            const kids = winKids.get(p.id) ?? [];
            if (kids.length === 0) {
              out.push(p);
              return;
            }
            const nextKids = isRtl ? [...kids].reverse() : kids;
            for (const k of nextKids) walkSub(k);
          };
          walkSub(root);
          return out;
        };

        const fitsChunk = (leaves: DiaoxianPerson[]): boolean => {
          if (leaves.length === 0) return true;
          if (leaves.length > safeMaxLeaves) return false;
          const candidatePersons = collectWithAncestors(leaves);
          return (
            computeVerticalDiaoxianLayout(candidatePersons, mode, {
              showSpouse,
            }).totalUnits <= safeBudget
          );
        };

        let chunkLeaves: DiaoxianPerson[] = [];
        let widthIdx = 0;
        const seenParentIdsInPriorChunks = new Set<string>();
        const flushChunk = () => {
          if (chunkLeaves.length === 0) return;
          const chunkPersons = collectWithAncestors(chunkLeaves);
          const chunkIdSet = new Set(chunkPersons.map((cp) => cp.id));
          const annotatedPersons = chunkPersons.map((cp) => {
            if (
              widthIdx > 0 &&
              !cp.parentContinuationName &&
              cp.fatherId &&
              seenParentIdsInPriorChunks.has(cp.fatherId) &&
              !chunkIdSet.has(cp.fatherId)
            ) {
              const father = winById.get(cp.fatherId);
              return {
                ...cp,
                parentOnPrevPage: true,
                parentContinuationName: father
                  ? `承前页·${father.name}下`
                  : '承前页',
              };
            }
            if (
              widthIdx > 0 &&
              !cp.parentContinuationName &&
              seenParentIdsInPriorChunks.has(cp.id) &&
              winKids.has(cp.id)
            ) {
              return {
                ...cp,
                parentContinuationName: `承前页·${cp.name}下`,
              };
            }
            return cp;
          });
          for (const cp of chunkPersons) {
            if (winKids.has(cp.id)) {
              seenParentIdsInPriorChunks.add(cp.id);
            }
          }
          slices.push({
            startGen,
            endGen,
            persons: annotatedPersons,
            isHorizontalContinuation,
            isWidthSplitContinuation: widthIdx > 0,
          });
          chunkLeaves = [];
          widthIdx += 1;
        };

        // Pack whole sibling subtrees atomically so a single family (e.g. a father
        // with 4 children) is never split across two pages unless that subtree alone
        // exceeds the single-page leaf or width budget.
        const packedLeafIds = new Set<string>();
        const packNode = (node: DiaoxianPerson) => {
          const subLeaves = collectSubtreeLeaves(node).filter(
            (l) => !packedLeafIds.has(l.id),
          );
          if (subLeaves.length === 0) return;

          if (fitsChunk([...chunkLeaves, ...subLeaves])) {
            chunkLeaves.push(...subLeaves);
            for (const l of subLeaves) packedLeafIds.add(l.id);
            return;
          }

          if (chunkLeaves.length > 0) {
            flushChunk();
            if (fitsChunk(subLeaves)) {
              chunkLeaves.push(...subLeaves);
              for (const l of subLeaves) packedLeafIds.add(l.id);
              return;
            }
          }

          const kids = winKids.get(node.id) ?? [];
          if (kids.length === 0) {
            chunkLeaves.push(node);
            packedLeafIds.add(node.id);
            return;
          }
          const nextKids = isRtl ? [...kids].reverse() : kids;
          for (const k of nextKids) packNode(k);
        };

        for (const r of orderedRoots) packNode(r);
        for (const p of windowPersons) {
          if (!packedLeafIds.has(p.id) && (winKids.get(p.id) ?? []).length === 0) {
            packNode(p);
          }
        }
        flushChunk();
      }
    }

    genWinIdx += 1;
    if (endGen >= maxGen) break;
  }

  return slices;
}

/**
 * Compute normalized tier-by-tier layout for classical top-to-bottom diaoxian trees.
 * When `options.showSpouse` is true, reserves asymmetric right-side width for each
 * node's visible spouse columns (max 2) and runs same-tier collision relaxation so
 * spouse annotations never overlap neighboring nodes or clip past the right edge.
 */
export function computeVerticalDiaoxianLayout(
  persons: DiaoxianPerson[],
  mode: VerticalDiaoxianMode = 'rtl_center',
  options?: VerticalDiaoxianLayoutOptions,
): VerticalDiaoxianLayout {
  if (persons.length === 0) {
    return { generations: [], nodes: [], edges: [], nodeById: new Map(), totalUnits: 0 };
  }
  const showSpouse = Boolean(options?.showSpouse);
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

  const leftExtentById = new Map<string, number>();
  const rightExtentById = new Map<string, number>();
  for (const p of persons) {
    const ext = computeVerticalNodeExtents(p, showSpouse);
    leftExtentById.set(p.id, ext.leftExtent);
    rightExtentById.set(p.id, ext.rightExtent);
  }

  // Work directly in visual left-to-right X space so asymmetric right-side spouse extents
  // never invert under RTL reading modes.
  const isRtl = mode !== 'ltr_left';
  const visualKids = (p: DiaoxianPerson): DiaoxianPerson[] => {
    const kids = kidsOf.get(p.id) ?? [];
    return isRtl ? [...kids].reverse() : kids;
  };
  const visualRoots = isRtl ? [...roots].reverse() : roots;

  // Bottom-up rigid subtree bounding-box packing:
  // Every subtree occupies a disjoint horizontal span [minLeft, maxRight] accounting for
  // per-node spouse / inline-brief / page-ref extents at ALL tiers, and every parent's X
  // is derived directly from its children's final shifted positions. This guarantees:
  //   1. Zero same-tier node overlaps across all generations;
  //   2. Every father remains aligned strictly within [minX(kids), maxX(kids)];
  //   3. Sibling fathers' horizontal connector buses at midY never overlap or visually cross.
  interface SubtreeBox {
    xMap: Map<string, number>;
    minLeft: number;
    maxRight: number;
  }

  const visited = new Set<string>();
  const layoutSubtree = (p: DiaoxianPerson): SubtreeBox => {
    visited.add(p.id);
    const leftExt = leftExtentById.get(p.id) ?? 0.5;
    const rightExt = rightExtentById.get(p.id) ?? 0.5;
    const kids = visualKids(p).filter((k) => !visited.has(k.id));

    if (kids.length === 0) {
      return {
        xMap: new Map([[p.id, 0]]),
        minLeft: -leftExt,
        maxRight: rightExt,
      };
    }

    const xMap = new Map<string, number>();
    let minLeft = Number.POSITIVE_INFINITY;
    let maxRight = Number.NEGATIVE_INFINITY;
    const childXs: number[] = [];

    for (const kid of kids) {
      const childBox = layoutSubtree(kid);
      const shift = Number.isFinite(maxRight) ? maxRight - childBox.minLeft : 0;
      for (const [id, cx] of childBox.xMap.entries()) {
        xMap.set(id, cx + shift);
      }
      minLeft = Math.min(minLeft, childBox.minLeft + shift);
      maxRight = Math.max(maxRight, childBox.maxRight + shift);
      childXs.push(xMap.get(kid.id)!);
    }

    const px =
      mode === 'rtl_center'
        ? (childXs[0]! + childXs[childXs.length - 1]!) / 2
        : mode === 'rtl_right'
          ? childXs[childXs.length - 1]!
          : childXs[0]!;
    xMap.set(p.id, px);
    minLeft = Math.min(minLeft, px - leftExt);
    maxRight = Math.max(maxRight, px + rightExt);

    return { xMap, minLeft, maxRight };
  };

  const xById = new Map<string, number>();
  let forestMaxRight = Number.NEGATIVE_INFINITY;
  const placeRoot = (root: DiaoxianPerson) => {
    if (visited.has(root.id)) return;
    const box = layoutSubtree(root);
    const shift = Number.isFinite(forestMaxRight)
      ? forestMaxRight - box.minLeft
      : 0;
    for (const [id, cx] of box.xMap.entries()) {
      xById.set(id, cx + shift);
    }
    forestMaxRight = Math.max(forestMaxRight, box.maxRight + shift);
  };

  for (const root of visualRoots) {
    placeRoot(root);
  }
  for (const p of persons) {
    if (!xById.has(p.id)) {
      placeRoot(p);
    }
  }

  let minLeft = Number.POSITIVE_INFINITY;
  let maxRight = Number.NEGATIVE_INFINITY;
  for (const p of persons) {
    const x = xById.get(p.id) ?? 0;
    minLeft = Math.min(minLeft, x - (leftExtentById.get(p.id) ?? 0.5));
    maxRight = Math.max(maxRight, x + (rightExtentById.get(p.id) ?? 0.5));
  }
  const totalUnits = Math.max(1, maxRight - minLeft);

  const nodes: VerticalDiaoxianNode[] = persons.map((person) => {
    const x = xById.get(person.id) ?? 0;
    return {
      person,
      tierIdx: tierIdxByGen.get(person.generation) ?? 0,
      centerRatio: (x - minLeft) / totalUnits,
    };
  });

  const nodeById = new Map(nodes.map((n) => [n.person.id, n]));
  const edges: Array<{ parentId: string; childId: string }> = [];
  for (const p of persons) {
    if (p.fatherId && nodeById.has(p.fatherId) && nodeById.has(p.id)) {
      edges.push({ parentId: p.fatherId, childId: p.id });
    }
  }

  return { generations, nodes, edges, nodeById, totalUnits };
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
    | 'top_spouse_continuation'
    | 'anchor_stub';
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
  anchorStubNodes?: HorizontalDiaoxianNode[];
  getAnchor: (personId: string) => DiaoxianNodeAnchor | undefined;
  getSpineXForColumn: (
    colIdx: number,
    fallbackParentRightX?: number,
    childColIdx?: number,
  ) => number;
  getSpouseBusXForColumn?: (colIdx: number, fallbackDotX?: number) => number;
  getAnchorStubStartX?: (
    node: HorizontalDiaoxianNode,
    anchor: DiaoxianNodeAnchor,
  ) => number;
  minAnchorStubLength?: number;
  contTopY: number;
  defaultRightOffset?: number;
}): DiaoxianLineSegment[] {
  const {
    edges,
    spouseEdges = [],
    topContinuationNodes,
    topSpouseContinuationNodes = [],
    anchorStubNodes = [],
    getAnchor,
    getSpineXForColumn,
    getSpouseBusXForColumn,
    getAnchorStubStartX,
    minAnchorStubLength = 0,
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
    const childCols = childAnchors
      .map((c) => c.colIdx)
      .filter((col): col is number => col !== undefined);
    const minChildCol = childCols.length > 0 ? Math.min(...childCols) : undefined;
    const spineX = getSpineXForColumn(
      -1,
      Math.min(parentRightX, firstChildX),
      minChildCol,
    );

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

  if (anchorStubNodes.length > 0 && getAnchorStubStartX) {
    for (const node of anchorStubNodes) {
      if (!node.person.continuationFromPageRef) continue;
      const anchor = getAnchor(node.person.id);
      if (!anchor) continue;
      const stubStartX = getAnchorStubStartX(node, anchor);
      if (anchor.dotX - stubStartX >= minAnchorStubLength) {
        segments.push({
          x1: stubStartX,
          y1: anchor.y,
          x2: anchor.dotX,
          y2: anchor.y,
          kind: 'anchor_stub',
        });
      }
    }
  }

  return segments;
}

export interface DiaoxianVariantSpec {
  direction: 'horizontal' | 'vertical';
  variant: BookLineageTreeVariant;
  horizontalAlign: HorizontalDiaoxianAlign;
  verticalMode: VerticalDiaoxianMode;
  isLeftBadge: boolean;
  isDetailed: boolean;
  formatGenerationLabel: (gen: number) => string;
}

/**
 * Single source of truth for diaoxian layout variants (style_1 / style_2 / style_3)
 * shared by both DOM (`CompiledLineageTreeBody`) and PDF (`pdfLineageTreeRenderer`).
 */
export function resolveDiaoxianVariantSpec(
  direction: 'horizontal' | 'vertical',
  variant: BookLineageTreeVariant = 'style_1',
): DiaoxianVariantSpec {
  return {
    direction,
    variant,
    horizontalAlign: variant === 'style_2' ? 'center' : 'top',
    verticalMode:
      variant === 'style_2'
        ? 'rtl_right'
        : variant === 'style_3'
          ? 'ltr_left'
          : 'rtl_center',
    isLeftBadge: variant === 'style_3',
    isDetailed: variant === 'style_3',
    formatGenerationLabel: (gen: number) => {
      const cnGen = toChineseNumeral(gen);
      return variant === 'style_3' ? `第${cnGen}世` : `${cnGen}世`;
    },
  };
}

/**
 * Align dots vertically within each couple group so the same-column marriage bus
 * runs straight dot-to-dot without horizontal elbows (ADR-0123).
 */
export function alignSpouseGroupDotX<T extends { dotX: number }>(
  spouseEdges: HorizontalDiaoxianSpouseEdge[],
  getAnchor: (personId: string) => T | undefined,
): void {
  for (const sEdge of spouseEdges) {
    const groupAnchors = [sEdge.partnerId, ...sEdge.spouseIds]
      .map((id) => getAnchor(id))
      .filter((a): a is T => Boolean(a));
    if (groupAnchors.length > 1) {
      const alignedDotX = Math.min(...groupAnchors.map((a) => a.dotX));
      for (const anchor of groupAnchors) {
        anchor.dotX = alignedDotX;
      }
    }
  }
}

export interface VerticalDiaoxianNodeAnchor {
  x: number;
  topY: number;
  bottomY: number;
}

export interface VerticalDiaoxianConnectorPath {
  parentId: string;
  childId: string;
  x1: number;
  y1: number;
  midY: number;
  x2: number;
  y2: number;
  segments: [
    { x1: number; y1: number; x2: number; y2: number },
    { x1: number; y1: number; x2: number; y2: number },
    { x1: number; y1: number; x2: number; y2: number },
  ];
}

/**
 * Shared 2D orthogonal connector routing for vertical diaoxian trees (default midRatio = 0.5).
 */
export function computeVerticalDiaoxianConnectors(params: {
  edges: Array<{ parentId: string; childId: string }>;
  getAnchor: (personId: string) => VerticalDiaoxianNodeAnchor | undefined;
  midRatio?: number;
}): VerticalDiaoxianConnectorPath[] {
  const { edges, getAnchor, midRatio = 0.5 } = params;
  const paths: VerticalDiaoxianConnectorPath[] = [];
  for (const edge of edges) {
    const parentPos = getAnchor(edge.parentId);
    const childPos = getAnchor(edge.childId);
    if (!parentPos || !childPos) continue;
    const x1 = parentPos.x;
    const y1 = parentPos.bottomY;
    const x2 = childPos.x;
    const y2 = childPos.topY;
    const midY = y1 + (y2 - y1) * midRatio;
    paths.push({
      parentId: edge.parentId,
      childId: edge.childId,
      x1,
      y1,
      midY,
      x2,
      y2,
      segments: [
        { x1, y1, x2: x1, y2: midY },
        { x1, y1: midY, x2, y2: midY },
        { x1: x2, y1: midY, x2, y2 },
      ],
    });
  }
  return paths;
}

export interface DiaoxianNodeCaptions {
  topCaption: string | null;
  bottomCaption: string | null;
  lifespanCaption: string | null;
  inlineBriefBio: string | null;
  kinshipNote: string | null;
  isMissingPlaceholder: boolean;
  isSecondaryRef: boolean;
  parentContinuationName: string | null;
  spouseItems: Array<{ prefix: string; name: string }>;
  continuationForward: { pageNo: number; label: string } | null;
  continuationBack: { pageNo: number; label: string } | null;
}

/**
 * Resolve all variant-specific node captions and continuation refs in one place
 * so DOM and PDF adapters render identical metadata without duplicating style branches.
 */
export function resolveDiaoxianNodeCaptions(params: {
  person: DiaoxianPerson;
  direction: 'horizontal' | 'vertical';
  variant?: BookLineageTreeVariant;
  pageNumberStyle: 'chinese' | 'arabic';
  showSpouse: boolean;
}): DiaoxianNodeCaptions {
  const {
    person,
    direction,
    variant = 'style_1',
    pageNumberStyle,
    showSpouse,
  } = params;
  const isSpouse = Boolean(person.isSpouse);
  const isMissingPlaceholder = Boolean(person.isMissingPlaceholder);
  const isSecondaryRef = Boolean(person.isDualHeirRef || person.isAdoptedOutRef);
  const kinshipNote = person.kinshipNote?.trim() || null;
  const inlineBriefBio =
    !isMissingPlaceholder && person.inlineBriefBio?.trim()
      ? person.inlineBriefBio.trim()
      : null;
  const parentContinuationName = person.parentContinuationName?.trim() || null;
  const pageRefStr =
    !isMissingPlaceholder && person.shixiPageRef
      ? formatCompactPageNo(person.shixiPageRef, pageNumberStyle)
      : null;

  if (direction === 'horizontal') {
    const topCaption =
      !isSpouse && !isMissingPlaceholder && variant === 'style_1' && pageRefStr
        ? `${pageRefStr}页`
        : !isSpouse && variant === 'style_3' && person.rank
          ? person.rank
          : null;
    const bottomCaption =
      !isSpouse && !isMissingPlaceholder && variant === 'style_2' && pageRefStr
        ? `${pageRefStr}页`
        : null;
    const lifespanCaption =
      !isSpouse && !isMissingPlaceholder && variant === 'style_3' && person.briefBio
        ? person.briefBio
        : null;
    const spouseItems =
      !isSpouse && !isMissingPlaceholder && !isSecondaryRef
        ? resolveDiaoxianSpouseItems(person, showSpouse)
        : [];
    const continuationForward = person.continuationPageRef
      ? {
          pageNo: person.continuationPageRef,
          label: `↘${formatCompactPageNo(person.continuationPageRef, pageNumberStyle)}`,
        }
      : null;
    const continuationBack = person.continuationFromPageRef
      ? {
          pageNo: person.continuationFromPageRef,
          label: `↖${formatCompactPageNo(person.continuationFromPageRef, pageNumberStyle)}`,
        }
      : null;

    return {
      topCaption,
      bottomCaption,
      lifespanCaption,
      inlineBriefBio: null,
      kinshipNote,
      isMissingPlaceholder,
      isSecondaryRef,
      parentContinuationName,
      spouseItems,
      continuationForward,
      continuationBack,
    };
  }

  // ADR-0182 / 标准 8.8.5: 竖排世系图必须完整输出「上承/下接」双向页码指示
  const continuationForward = person.continuationPageRef
    ? {
        pageNo: person.continuationPageRef,
        label: `下接${formatCompactPageNo(person.continuationPageRef, pageNumberStyle)}页`,
      }
    : null;
  const continuationBack = person.continuationFromPageRef
    ? {
        pageNo: person.continuationFromPageRef,
        label: `上承${formatCompactPageNo(person.continuationFromPageRef, pageNumberStyle)}页`,
      }
    : null;

  return {
    topCaption:
      !isMissingPlaceholder && variant === 'style_3' && person.rank
        ? person.rank
        : null,
    bottomCaption: pageRefStr ? `${pageRefStr}页` : null,
    lifespanCaption: null,
    inlineBriefBio,
    kinshipNote,
    isMissingPlaceholder,
    isSecondaryRef,
    parentContinuationName,
    spouseItems:
      !isMissingPlaceholder && !isSecondaryRef
        ? resolveDiaoxianSpouseItems(person, showSpouse)
        : [],
    continuationForward,
    continuationBack,
  };
}
