export interface ParentChildOrderEdge {
  id: string;
  fromPersonId: string;
  toPersonId: string;
  sortOrder: number | null;
}

export interface ChildOrderUpdate {
  relationId: string;
  sortOrder: number;
}

function compareExistingEdges(
  a: ParentChildOrderEdge,
  b: ParentChildOrderEdge,
  birthYearByChildId?: ReadonlyMap<string, number | null>,
): number {
  const aHas = typeof a.sortOrder === "number";
  const bHas = typeof b.sortOrder === "number";
  if (aHas && bHas && a.sortOrder !== b.sortOrder) {
    return (a.sortOrder as number) - (b.sortOrder as number);
  }
  if (aHas && !bHas) return -1;
  if (!aHas && bHas) return 1;
  const aBirth = birthYearByChildId?.get(a.toPersonId) ?? null;
  const bBirth = birthYearByChildId?.get(b.toPersonId) ?? null;
  if (aBirth !== null && bBirth !== null && aBirth !== bBirth) {
    return aBirth - bBirth;
  }
  return a.toPersonId.localeCompare(b.toPersonId);
}

/**
 * 计算调整某位父母的儿女排行所需更新的全部亲子边 `sortOrder`：
 * 1. 当前父母名下：按 `requestedChildIds` 顺序赋 0, 1, 2…（未提及的既有儿女按原序顺延）；
 * 2. 共同父母同步：若另一位父母（如主父或配偶）与当前父母共享 >= 2 名儿女，
 *    仅在共同儿女占用的槽位内按新顺序重排，完整保留同父异母 / 同母异父非共同子女的相对位置。
 */
export function computeChildOrderUpdates(
  parentId: string,
  requestedChildIds: readonly string[],
  allRelevantEdges: readonly ParentChildOrderEdge[],
  birthYearByChildId?: ReadonlyMap<string, number | null>,
): ChildOrderUpdate[] {
  const edgesByParent = new Map<string, ParentChildOrderEdge[]>();
  for (const edge of allRelevantEdges) {
    const list = edgesByParent.get(edge.fromPersonId) ?? [];
    list.push(edge);
    edgesByParent.set(edge.fromPersonId, list);
  }

  const ownEdges = [...(edgesByParent.get(parentId) ?? [])].sort((a, b) =>
    compareExistingEdges(a, b, birthYearByChildId),
  );
  if (ownEdges.length === 0) return [];

  const ownByChild = new Map<string, ParentChildOrderEdge[]>();
  for (const edge of ownEdges) {
    const list = ownByChild.get(edge.toPersonId) ?? [];
    list.push(edge);
    ownByChild.set(edge.toPersonId, list);
  }

  const seen = new Set<string>();
  const finalChildOrder: string[] = [];
  for (const cid of requestedChildIds) {
    if (ownByChild.has(cid) && !seen.has(cid)) {
      seen.add(cid);
      finalChildOrder.push(cid);
    }
  }
  for (const edge of ownEdges) {
    if (!seen.has(edge.toPersonId)) {
      seen.add(edge.toPersonId);
      finalChildOrder.push(edge.toPersonId);
    }
  }

  const orderIndex = new Map<string, number>(
    finalChildOrder.map((cid, idx) => [cid, idx]),
  );

  const updates: ChildOrderUpdate[] = [];
  const pushIfChanged = (edge: ParentChildOrderEdge, nextOrder: number) => {
    if (edge.sortOrder !== nextOrder) {
      updates.push({ relationId: edge.id, sortOrder: nextOrder });
    }
  };

  for (let idx = 0; idx < finalChildOrder.length; idx += 1) {
    const cid = finalChildOrder[idx];
    for (const edge of ownByChild.get(cid) ?? []) {
      pushIfChanged(edge, idx);
    }
  }

  for (const [coParentId, rawCoEdges] of edgesByParent) {
    if (coParentId === parentId) continue;
    const sortedCoEdges = [...rawCoEdges].sort((a, b) =>
      compareExistingEdges(a, b, birthYearByChildId),
    );
    // Deduplicate by child while keeping all edges to that child grouped
    const coChildList: string[] = [];
    const coByChild = new Map<string, ParentChildOrderEdge[]>();
    for (const edge of sortedCoEdges) {
      if (!coByChild.has(edge.toPersonId)) {
        coChildList.push(edge.toPersonId);
      }
      const list = coByChild.get(edge.toPersonId) ?? [];
      list.push(edge);
      coByChild.set(edge.toPersonId, list);
    }

    const sharedSlots: number[] = [];
    const sharedChildIds: string[] = [];
    for (let i = 0; i < coChildList.length; i += 1) {
      const cid = coChildList[i];
      if (orderIndex.has(cid)) {
        sharedSlots.push(i);
        sharedChildIds.push(cid);
      }
    }
    if (sharedChildIds.length < 2) continue;

    sharedChildIds.sort(
      (a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0),
    );
    const nextCoChildList = [...coChildList];
    for (let i = 0; i < sharedSlots.length; i += 1) {
      nextCoChildList[sharedSlots[i]] = sharedChildIds[i];
    }

    for (let idx = 0; idx < nextCoChildList.length; idx += 1) {
      const cid = nextCoChildList[idx];
      for (const edge of coByChild.get(cid) ?? []) {
        pushIfChanged(edge, idx);
      }
    }
  }

  return updates;
}
