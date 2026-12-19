import {
  type ProjectTx,
  resolvePersonDisplayName,
  type SubgraphResult,
} from "./person-views";
import {
  fetchAncestors,
  fetchDescendants,
  fetchDirectDescendantIds,
  fetchDisconnectedPersonIds,
  fetchRootContext,
  fetchSpouseEdges,
  fetchWufuAnchor,
  hydrateSubgraphPayload,
} from "./subgraph-queries";
import {
  computeAbsoluteGenerations,
  computeEffectiveDownDepth,
  type GenerationInputRow,
  resolveWufuTrunk,
  type SubgraphAncestorCandidate,
  type SubgraphDescendantCandidate,
  type SubgraphDirection,
  type SubgraphEngineQueryOptions,
  type SubgraphMode,
  type SubgraphProjectionNode,
  type SubgraphSliceInput,
  type SubgraphSliceOutput,
  type SubgraphSpouseEdge,
  selectSubgraphSlice,
} from "./subgraph-slice";

/**
 * 世系子图查询协调器与统一门面（P4-3）：
 * 内部拆分为零 DB 依赖的 `subgraph-slice.ts` 与顺序窄查询层 `subgraph-queries.ts`，
 * 完整保留原有全部公开导出契约。
 */

export {
  computeAbsoluteGenerations,
  computeEffectiveDownDepth,
  type GenerationInputRow,
  resolvePersonDisplayName as resolveSubgraphDisplayName,
  resolveWufuTrunk,
  type SubgraphAncestorCandidate,
  type SubgraphDescendantCandidate,
  type SubgraphDirection,
  type SubgraphEngineQueryOptions,
  type SubgraphMode,
  type SubgraphProjectionNode,
  type SubgraphSliceInput,
  type SubgraphSliceOutput,
  type SubgraphSpouseEdge,
  selectSubgraphSlice,
};

/** 执行五服/窗口模式世系子图查询并水合视图载荷。 */
export async function executeSubgraphQuery(
  tx: ProjectTx,
  options: SubgraphEngineQueryOptions,
): Promise<SubgraphResult | null> {
  const { effectiveRootPersonId, mode, upDepth, downDepth, limit, lineageId } =
    options;
  const isWufu = mode === "wufu";
  const effectiveDownDepth = computeEffectiveDownDepth(
    mode,
    upDepth,
    downDepth,
  );

  const rootCtx = await fetchRootContext(tx, effectiveRootPersonId, isWufu);
  if (!rootCtx.rootOk) return null;

  const wufuTrunk = resolveWufuTrunk({
    rootProjection: rootCtx.rootProjection,
    spouseProjections: rootCtx.spouseProjections,
    isWufu,
  });

  const wufuAnchor =
    isWufu && wufuTrunk ? await fetchWufuAnchor(tx, wufuTrunk, upDepth) : null;

  const descendantRoot =
    isWufu && wufuAnchor ? wufuAnchor : rootCtx.rootProjection;

  const ancestorRes = await fetchAncestors(tx, {
    rootPersonId: effectiveRootPersonId,
    isWufu,
    upDepth,
    wufuTrunk,
    wufuAnchor,
  });
  const descendantRes = await fetchDescendants(
    tx,
    descendantRoot,
    effectiveDownDepth,
  );
  const directDescendantIds = isWufu
    ? await fetchDirectDescendantIds(tx, wufuTrunk, effectiveDownDepth)
    : new Set<string>();
  const disconnectedPersonIds =
    !isWufu && lineageId
      ? await fetchDisconnectedPersonIds(tx, lineageId, wufuTrunk)
      : [];

  const coreIds = Array.from(
    new Set([
      ...ancestorRes.ancestors.map((a) => a.personId),
      ...descendantRes.descendants.map((d) => d.personId),
    ]),
  );

  const spouseEdges = await fetchSpouseEdges(tx, coreIds);

  const slice = selectSubgraphSlice({
    rootPersonId: effectiveRootPersonId,
    mode,
    upDepth,
    downDepth,
    limit,
    ancestors: ancestorRes.ancestors,
    descendants: descendantRes.descendants,
    directDescendantIds,
    spouseEdges,
    disconnectedPersonIds,
    hasParentBeyondUpDepth: ancestorRes.hasParentBeyondUpDepth,
    hasChildBeyondDownDepth: descendantRes.hasChildBeyondDownDepth,
  });

  const hydrated = await hydrateSubgraphPayload(tx, slice.selectedPersonIds);

  return {
    rootPersonId: effectiveRootPersonId,
    persons: hydrated.persons,
    relations: hydrated.relations,
    hasMoreAncestors: slice.hasMoreAncestors,
    hasMoreDescendants: slice.hasMoreDescendants,
    parentCounts: hydrated.parentCounts,
    childCounts: hydrated.childCounts,
    generations: hydrated.generations,
  };
}
