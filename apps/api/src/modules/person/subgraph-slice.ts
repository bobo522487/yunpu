/**
 * 世系子图切片纯内存核心（P4-3）：
 * 零数据库依赖，负责五服/窗口双模式深度折算、主干选择、候选优先级截断与绝对世次计算。
 */

export type SubgraphMode = "window" | "wufu";
export type SubgraphDirection = "up" | "down" | "spouse" | "disconnected";

export type SubgraphProjectionNode = {
  personId: string;
  primaryPath: string;
  generation: number;
  hasChildren: boolean;
};

export type SubgraphAncestorCandidate = {
  personId: string;
  depth: number;
};

export type SubgraphDescendantCandidate = {
  personId: string;
  depth: number;
  hasChildrenAtBoundary?: boolean;
};

export type SubgraphSpouseEdge = {
  fromPersonId: string;
  toPersonId: string;
};

export type SubgraphSliceInput = {
  rootPersonId: string;
  mode: SubgraphMode;
  upDepth: number;
  downDepth: number;
  limit: number;
  ancestors: SubgraphAncestorCandidate[];
  descendants: SubgraphDescendantCandidate[];
  directDescendantIds: ReadonlySet<string>;
  spouseEdges: SubgraphSpouseEdge[];
  disconnectedPersonIds: string[];
  hasParentBeyondUpDepth: boolean;
  hasChildBeyondDownDepth: boolean;
};

export type SubgraphSliceOutput = {
  selectedPersonIds: string[];
  hasMoreAncestors: boolean;
  hasMoreDescendants: boolean;
};

export type GenerationInputRow = {
  personId: string;
  startGeneration: number | null;
  generation: number | null;
  hasProjectionChildren: boolean;
  maxPositiveSpouseGeneration: number | null;
};

export type SubgraphEngineQueryOptions = {
  effectiveRootPersonId: string;
  lineageId?: string;
  mode: SubgraphMode;
  upDepth: number;
  downDepth: number;
  limit: number;
};

const DIRECTION_RANK: Record<SubgraphDirection, number> = {
  up: 0,
  down: 1,
  spouse: 2,
  disconnected: 3,
};

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 计算给定模式下的有效向下遍历深度（wufu 上限 20）。 */
export function computeEffectiveDownDepth(
  mode: SubgraphMode,
  upDepth: number,
  downDepth: number,
): number {
  return mode === "wufu"
    ? Math.min(20, Math.max(0, upDepth + downDepth))
    : downDepth;
}

/**
 * 确定五服模式上溯的主干节点：
 * 1. 本人有主干祖先（generation > 0）或名下有直系后代，优先以本人主干上溯；
 * 2. 若本人为外姓入嫁/入赘配偶，借道伴侣的 primary_path 上溯高祖父；
 * 3. 兜底回退到本人 projection。
 */
export function resolveWufuTrunk(input: {
  rootProjection: SubgraphProjectionNode | null;
  spouseProjections: SubgraphProjectionNode[];
  isWufu: boolean;
}): SubgraphProjectionNode | null {
  type TrunkCandidate = {
    node: SubgraphProjectionNode;
    prio: number;
  };
  const candidates: TrunkCandidate[] = [];
  const { rootProjection, spouseProjections, isWufu } = input;

  if (rootProjection) {
    if (rootProjection.generation > 0 || rootProjection.hasChildren) {
      candidates.push({ node: rootProjection, prio: 0 });
    }
    candidates.push({ node: rootProjection, prio: 2 });
  }

  if (isWufu) {
    for (const sp of spouseProjections) {
      if (sp.generation > 0 || sp.hasChildren) {
        candidates.push({ node: sp, prio: 1 });
      }
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.prio !== b.prio) return a.prio - b.prio;
    if (a.node.generation !== b.node.generation) {
      return b.node.generation - a.node.generation;
    }
    return compareLex(a.node.personId, b.node.personId);
  });

  return candidates[0]?.node ?? null;
}

type OrderedCandidate = {
  personId: string;
  depth: number;
  direction: SubgraphDirection;
  prio: number;
};

/**
 * 纯内存子图切片引擎：统一处理 window / wufu 双模式候选优先级、
 * 配偶挂载与边界裁剪、LIMIT 截断、游离配偶清理及 hasMore 标志计算。
 */
export function selectSubgraphSlice(
  input: SubgraphSliceInput,
): SubgraphSliceOutput {
  const isWufu = input.mode === "wufu";
  const effectiveDownDepth = computeEffectiveDownDepth(
    input.mode,
    input.upDepth,
    input.downDepth,
  );

  // 1. 聚合祖先 / 后代最小深度
  const ancestorMinDepth = new Map<string, number>();
  for (const a of input.ancestors) {
    const prev = ancestorMinDepth.get(a.personId);
    if (prev === undefined || a.depth < prev) {
      ancestorMinDepth.set(a.personId, a.depth);
    }
  }

  const descendantMinDepth = new Map<string, number>();
  for (const d of input.descendants) {
    const prev = descendantMinDepth.get(d.personId);
    if (prev === undefined || d.depth < prev) {
      descendantMinDepth.set(d.personId, d.depth);
    }
  }

  // 2. 构建 spouse_of_core 邻接表（仅核心节点触发配偶挂载，并遵守 window 下边界规则）
  const spouseAdjacency = new Map<string, string[]>();
  for (const edge of input.spouseEdges) {
    const fromList = spouseAdjacency.get(edge.fromPersonId);
    if (fromList) {
      fromList.push(edge.toPersonId);
    } else {
      spouseAdjacency.set(edge.fromPersonId, [edge.toPersonId]);
    }
    const toList = spouseAdjacency.get(edge.toPersonId);
    if (toList) {
      toList.push(edge.fromPersonId);
    } else {
      spouseAdjacency.set(edge.toPersonId, [edge.fromPersonId]);
    }
  }

  const spouseAgg = new Map<string, { depth: number; isPriority: boolean }>();
  const registerSpousesForCore = (
    corePersonId: string,
    depth: number,
    isPriority: boolean,
  ) => {
    const partners = spouseAdjacency.get(corePersonId);
    if (!partners) return;
    for (const partnerId of partners) {
      const prev = spouseAgg.get(partnerId);
      if (!prev) {
        spouseAgg.set(partnerId, { depth, isPriority });
      } else {
        if (depth < prev.depth) prev.depth = depth;
        if (isPriority) prev.isPriority = true;
      }
    }
  };

  for (const a of input.ancestors) {
    registerSpousesForCore(a.personId, a.depth, true);
  }
  for (const d of input.descendants) {
    const skipAtWindowBoundary =
      !isWufu &&
      effectiveDownDepth > 0 &&
      d.depth === effectiveDownDepth &&
      Boolean(d.hasChildrenAtBoundary);
    if (skipAtWindowBoundary) continue;
    registerSpousesForCore(
      d.personId,
      d.depth,
      input.directDescendantIds.has(d.personId),
    );
  }

  // 3. 合并四类候选并按 (prio, direction, depth) 去重
  const bestByPerson = new Map<string, OrderedCandidate>();
  const consider = (candidate: OrderedCandidate) => {
    const prev = bestByPerson.get(candidate.personId);
    if (!prev) {
      bestByPerson.set(candidate.personId, candidate);
      return;
    }
    if (candidate.prio !== prev.prio) {
      if (candidate.prio < prev.prio) {
        bestByPerson.set(candidate.personId, candidate);
      }
      return;
    }
    const rankDiff =
      DIRECTION_RANK[candidate.direction] - DIRECTION_RANK[prev.direction];
    if (rankDiff !== 0) {
      if (rankDiff < 0) bestByPerson.set(candidate.personId, candidate);
      return;
    }
    if (candidate.depth < prev.depth) {
      bestByPerson.set(candidate.personId, candidate);
    }
  };

  for (const [personId, depth] of ancestorMinDepth) {
    consider({
      personId,
      depth,
      direction: "up",
      prio: isWufu ? 0 : 1,
    });
  }

  for (const [personId, depth] of descendantMinDepth) {
    consider({
      personId,
      depth,
      direction: "down",
      prio: isWufu && input.directDescendantIds.has(personId) ? 1 : 2,
    });
  }

  for (const [personId, agg] of spouseAgg) {
    consider({
      personId,
      depth: agg.depth,
      direction: "spouse",
      prio: isWufu && agg.isPriority ? 1 : 2,
    });
  }

  if (!isWufu) {
    for (const personId of input.disconnectedPersonIds) {
      consider({
        personId,
        depth: 999,
        direction: "disconnected",
        prio: 3,
      });
    }
  }

  // 4. 排序并按 limit 截断
  const ordered = Array.from(bestByPerson.values());
  ordered.sort((a, b) => {
    const aRoot = a.personId === input.rootPersonId ? 0 : 1;
    const bRoot = b.personId === input.rootPersonId ? 0 : 1;
    if (aRoot !== bRoot) return aRoot - bRoot;

    const aPrio = isWufu ? a.prio : 1;
    const bPrio = isWufu ? b.prio : 1;
    if (aPrio !== bPrio) return aPrio - bPrio;

    if (a.depth !== b.depth) return a.depth - b.depth;

    const dirDiff = DIRECTION_RANK[a.direction] - DIRECTION_RANK[b.direction];
    if (dirDiff !== 0) return dirDiff;

    return compareLex(a.personId, b.personId);
  });

  const limit = Math.max(0, input.limit);
  const limitedRaw = ordered.slice(0, limit);
  const nonSpouseRawIds = new Set(
    limitedRaw
      .filter((item) => item.direction !== "spouse")
      .map((item) => item.personId),
  );

  // 5. 裁剪因 LIMIT 截断导致伴侣缺失的游离配偶节点
  const limited = limitedRaw.filter((item) => {
    if (item.direction !== "spouse") return true;
    if (item.personId === input.rootPersonId) return true;
    const partners = spouseAdjacency.get(item.personId);
    if (!partners) return false;
    return partners.some((partnerId) => nonSpouseRawIds.has(partnerId));
  });

  const limitedIdSet = new Set(limited.map((item) => item.personId));
  const truncated = ordered.length > limit;

  const hasMoreAncestors =
    input.hasParentBeyondUpDepth ||
    (truncated &&
      ordered.some(
        (item) => item.direction === "up" && !limitedIdSet.has(item.personId),
      ));

  const hasMoreDescendants =
    input.hasChildBeyondDownDepth ||
    (truncated &&
      ordered.some(
        (item) => item.direction === "down" && !limitedIdSet.has(item.personId),
      ));

  return {
    selectedPersonIds: limited.map((item) => item.personId),
    hasMoreAncestors,
    hasMoreDescendants,
  };
}

/**
 * 计算每个谱系人物的绝对世次：
 * 本身有主干世次或名下有直系后代时直接用自身 generation，
 * 否则（入嫁/入赘配偶）回退取其伴侣的正世次最大值。
 */
export function computeAbsoluteGenerations(
  rows: GenerationInputRow[],
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const row of rows) {
    const startGen = row.startGeneration ?? 1;
    const selfGen = row.generation ?? 0;
    const offset =
      selfGen > 0
        ? selfGen
        : row.hasProjectionChildren
          ? selfGen
          : (row.maxPositiveSpouseGeneration ?? selfGen);
    result[row.personId] = Math.max(1, startGen + offset);
  }
  return result;
}
