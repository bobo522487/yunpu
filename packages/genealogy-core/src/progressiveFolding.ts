/**
 * 统一渐进式本地折叠引擎（ADR-0092）：
 * - 以单一全量 `/graph` 拓扑为真相源，通过 `visibleRootId`（可见树顶）+ `collapsedPersonIds` 联合裁剪；
 * - 「五服视角」与「全谱视角」均为同一棵谱系树的初始折叠预设；
 * - 支持向上 +1 代逐级展开（旁系自动折叠）与搜索/定位最小路径自动展开。
 */

import {
  buildFamilyTree,
  buildVisibleTree,
  getParents,
  getPersonGeneration,
  getPrimaryParentId,
  resolveAttachedSpouseAnchorId,
  type Topology,
} from "./topology";

export type ProgressiveFoldPreset = "wufu" | "full" | "custom";

export interface ProgressiveFoldState {
  /** 当前局部可见树顶（null 表示从谱系顶层始祖/全谱根开始展示）。 */
  readonly visibleRootId: string | null;
  /** 被折叠隐藏后代的人物 ID 集合（主脉父辈或依附配偶）。 */
  readonly collapsedPersonIds: ReadonlySet<string>;
  /** 当前视角预设标签。 */
  readonly preset: ProgressiveFoldPreset;
}

export interface WufuPresetOptions {
  /** 向上追溯高祖父的最大代数，默认 4（本 → 父 → 祖 → 曾祖 → 高祖）。 */
  upDepth?: number;
  /** 从本人向下默认展开的最大代数，默认 4（本人下 4 代，更深后代折叠）。 */
  downDepth?: number;
}

export interface FullPresetOptions {
  /** 全谱人数超过该阈值时默认折叠深层分支；默认 150。 */
  autoFoldThreshold?: number;
  /** 超阈值时从始祖起默认展示的代数；默认 4（即第 4 代节点默认折叠）。 */
  initialDepth?: number;
  /** 显式要求一键展开全谱（忽略 autoFoldThreshold）。 */
  expandAll?: boolean;
}

export const DEFAULT_WUFU_UP_DEPTH = 4;
export const DEFAULT_WUFU_DOWN_DEPTH = 4;
export const DEFAULT_FULL_AUTO_FOLD_THRESHOLD = 150;
export const DEFAULT_FULL_INITIAL_DEPTH = 4;

/** 解析某人在主脉上的锚点（依附配偶借道其主脉伴侣）。 */
function resolveMainLineAnchorId(topology: Topology, personId: string): string {
  const attachedAnchor = resolveAttachedSpouseAnchorId(topology, personId);
  if (attachedAnchor && topology.personById.has(attachedAnchor)) {
    return attachedAnchor;
  }
  return personId;
}

/** 沿主脉父辈向上回溯，返回从 personId 到顶层祖先的链（含自身，防环）。 */
function collectAncestorChain(topology: Topology, startId: string): string[] {
  const chain: string[] = [];
  const visited = new Set<string>();
  let current: string | null = startId;
  while (current && topology.personById.has(current) && !visited.has(current)) {
    visited.add(current);
    chain.push(current);
    current = getPrimaryParentId(topology, current);
  }
  return chain;
}

/** 判断某节点在家族树中是否有需要折叠的主脉子女或依附配偶。 */
function hasCollapsibleContent(
  childrenByParent: ReadonlyMap<string, readonly { id: string }[]>,
  spousesByPartner: ReadonlyMap<string, readonly { id: string }[]>,
  personId: string,
): boolean {
  if ((childrenByParent.get(personId)?.length ?? 0) > 0) return true;
  if ((spousesByPartner.get(personId)?.length ?? 0) > 0) return true;
  return false;
}

/**
 * 五服视角初始折叠预设（ADR-0092）：
 * - 以已绑定本人（依附配偶借道主脉伴侣）向上至多 `upDepth`（默认 4）代的高祖父作为 `visibleRootId`；
 * - 若该高祖父本身已无父辈，则 `visibleRootId = null`；
 * - 向下展开至本人往下 `downDepth`（默认 4）代，达到该边界且仍有子女的节点默认折叠。
 */
export function computeWufuPreset(
  topology: Topology,
  boundPersonId: string,
  options: WufuPresetOptions = {},
): ProgressiveFoldState {
  if (!topology.personById.has(boundPersonId)) {
    return computeFullPreset(topology);
  }

  const upDepth = Math.max(0, options.upDepth ?? DEFAULT_WUFU_UP_DEPTH);
  const downDepth = Math.max(0, options.downDepth ?? DEFAULT_WUFU_DOWN_DEPTH);

  const trunkId = resolveMainLineAnchorId(topology, boundPersonId);
  const chain = collectAncestorChain(topology, trunkId);
  const anchorIndex = Math.min(upDepth, chain.length - 1);
  const candidateRootId = chain[anchorIndex] ?? trunkId;
  const hasParentAbove = Boolean(getPrimaryParentId(topology, candidateRootId));
  const visibleRootId = hasParentAbove ? candidateRootId : null;

  const selfGen = getPersonGeneration(topology, trunkId);
  const maxExpandedGen = selfGen + downDepth;
  const tree = buildFamilyTree(topology);
  const collapsed = new Set<string>();

  // 遍历可见树顶下属子树，对处于 maxExpandedGen 且仍有子女的节点默认折叠
  const visibleRootNode = visibleRootId
    ? topology.personById.get(visibleRootId)
    : undefined;
  const roots = visibleRootNode ? [visibleRootNode] : tree.roots;
  const visited = new Set<string>();
  const walk = (personId: string): void => {
    if (visited.has(personId)) return;
    visited.add(personId);
    const children = tree.childrenByParent.get(personId) ?? [];
    if (children.length === 0) return;
    const gen = getPersonGeneration(topology, personId);
    if (gen >= maxExpandedGen) {
      collapsed.add(personId);
      return;
    }
    for (const child of children) {
      walk(child.id);
    }
  };

  for (const root of roots) {
    walk(root.id);
  }

  return {
    visibleRootId,
    collapsedPersonIds: collapsed,
    preset: "wufu",
  };
}

/**
 * 全谱视角预设（ADR-0092）：
 * - `visibleRootId = null`（从始祖/顶层根开始）；
 * - 当 `expandAll !== true` 且全谱人数 > `autoFoldThreshold`（默认 150）时，
 *   默认展开前 `initialDepth`（默认 4）代，处于第 `initialDepth` 代且有子女的节点自动折叠。
 */
export function computeFullPreset(
  topology: Topology,
  options: FullPresetOptions = {},
): ProgressiveFoldState {
  const expandAll = options.expandAll ?? false;
  const threshold =
    options.autoFoldThreshold ?? DEFAULT_FULL_AUTO_FOLD_THRESHOLD;
  const initialDepth = Math.max(
    1,
    options.initialDepth ?? DEFAULT_FULL_INITIAL_DEPTH,
  );

  if (expandAll || topology.personById.size <= threshold) {
    return {
      visibleRootId: null,
      collapsedPersonIds: new Set<string>(),
      preset: "full",
    };
  }

  const tree = buildFamilyTree(topology);
  const collapsed = new Set<string>();
  let minGen = Number.POSITIVE_INFINITY;
  for (const root of tree.roots) {
    minGen = Math.min(minGen, getPersonGeneration(topology, root.id));
  }
  if (!Number.isFinite(minGen)) {
    return {
      visibleRootId: null,
      collapsedPersonIds: new Set<string>(),
      preset: "full",
    };
  }

  const foldAtGen = minGen + initialDepth - 1;
  const visited = new Set<string>();
  const walk = (personId: string, isTopRoot: boolean): void => {
    if (visited.has(personId)) return;
    visited.add(personId);
    const children = tree.childrenByParent.get(personId) ?? [];
    if (children.length === 0) return;
    const gen = getPersonGeneration(topology, personId);
    if (!isTopRoot && gen >= foldAtGen) {
      collapsed.add(personId);
      return;
    }
    for (const child of children) {
      walk(child.id, false);
    }
  };

  for (const root of tree.roots) {
    walk(root.id, true);
  }

  return {
    visibleRootId: null,
    collapsedPersonIds: collapsed,
    preset: "full",
  };
}

/**
 * 统一初始折叠态：已绑定本人且在本谱内 → 五服视角；否则 → 全谱视角。
 */
export function computeInitialFoldState(
  topology: Topology,
  boundPersonId: string | null | undefined,
  options?: { wufu?: WufuPresetOptions; full?: FullPresetOptions },
): ProgressiveFoldState {
  if (boundPersonId && topology.personById.has(boundPersonId)) {
    return computeWufuPreset(topology, boundPersonId, options?.wufu);
  }
  return computeFullPreset(topology, options?.full);
}

/**
 * 向上展开 1 代（ADR-0092）：
 * - 将 `visibleRootId` 上移到其主脉父辈；
 * - 若新树顶已无父辈，则 `visibleRootId` 收口为 `null`（进入全谱顶层）；
 * - 将新露出的其余旁系兄弟房支默认折叠，保持当前正在浏览的主线展开。
 */
function collapseCollateralSiblings(
  tree: ReturnType<typeof buildFamilyTree>,
  parentId: string,
  excludeIds: ReadonlySet<string>,
  nextCollapsed: Set<string>,
): void {
  for (const sibling of tree.childrenByParent.get(parentId) ?? []) {
    if (excludeIds.has(sibling.id)) continue;
    if (
      hasCollapsibleContent(
        tree.childrenByParent,
        tree.spousesByPartner,
        sibling.id,
      )
    ) {
      nextCollapsed.add(sibling.id);
    }
  }
}

export function expandUpwardOneGeneration(
  topology: Topology,
  state: ProgressiveFoldState,
): ProgressiveFoldState {
  if (!state.visibleRootId || !topology.personById.has(state.visibleRootId)) {
    return state;
  }

  const oldRootId = state.visibleRootId;
  const parentId = getPrimaryParentId(topology, oldRootId);
  if (!parentId || !topology.personById.has(parentId)) {
    return {
      visibleRootId: null,
      collapsedPersonIds: new Set(state.collapsedPersonIds),
      preset: "custom",
    };
  }

  const tree = buildFamilyTree(topology);
  const nextCollapsed = new Set(state.collapsedPersonIds);
  // 确保新露出的父辈本身处于展开状态，以便看到其子女与当前支线
  nextCollapsed.delete(parentId);
  // 同时也确保父辈的依附配偶若为 oldRootId 的另一父辈未被误折叠
  for (const edge of getParents(topology, oldRootId)) {
    nextCollapsed.delete(edge.parentId);
  }

  // 新露出的旁系兄弟（非 oldRootId）若有后代或配偶，默认折叠
  collapseCollateralSiblings(
    tree,
    parentId,
    new Set([oldRootId]),
    nextCollapsed,
  );

  const parentHasParent = Boolean(getPrimaryParentId(topology, parentId));
  return {
    visibleRootId: parentHasParent ? parentId : null,
    collapsedPersonIds: nextCollapsed,
    preset: "custom",
  };
}

/**
 * 最小路径自动展开（ADR-0092）：
 * 当搜索或「定位到我」命中当前被折叠或位于 `visibleRootId` 之上的族人时：
 * - 若目标已在当前可见树内，直接返回原状态；
 * - 若目标位于 `visibleRootId` 之上/旁系，将 `visibleRootId` 上移到两者的最近公共祖先
 *   （跨孤立树时退回 `null`），沿途新露出的无关旁系保持折叠；
 * - 仅移除通往目标人物路径上的折叠标记（含主脉祖先及对应依附配偶），并对新打开路径上的无关旁系保持折叠。
 */
export function revealPersonByMinimalPath(
  topology: Topology,
  state: ProgressiveFoldState,
  targetPersonId: string,
): ProgressiveFoldState {
  if (!topology.personById.has(targetPersonId)) return state;

  const currentVisible = buildVisibleTree(topology, state.collapsedPersonIds, {
    visibleRootId: state.visibleRootId,
  });
  if (currentVisible.allVisibleIds.has(targetPersonId)) {
    return state;
  }

  const targetAnchorId = resolveMainLineAnchorId(topology, targetPersonId);
  const targetChain = collectAncestorChain(topology, targetAnchorId);
  const targetAncestorSet = new Set(targetChain);
  const tree = buildFamilyTree(topology);

  const nextCollapsed = new Set(state.collapsedPersonIds);
  let nextVisibleRootId: string | null = state.visibleRootId;
  const rootChain = nextVisibleRootId
    ? collectAncestorChain(topology, nextVisibleRootId)
    : [];
  const rootChainSet = new Set(rootChain);

  if (nextVisibleRootId && !targetAncestorSet.has(nextVisibleRootId)) {
    // 从当前 visibleRootId 向上寻找与 targetChain 的最近公共祖先（LCA）
    const lcaIndex = rootChain.findIndex((id) => targetAncestorSet.has(id));
    const climbLimit = lcaIndex === -1 ? rootChain.length - 1 : lcaIndex;

    // 沿 rootChain[0 -> climbLimit] 逐步上移，对沿途新露出的无关旁系自动折叠
    for (let i = 0; i < climbLimit; i++) {
      const childOnRootPath = rootChain[i];
      const stepParent = rootChain[i + 1];
      if (!childOnRootPath || !stepParent) continue;
      const exclude = new Set<string>([childOnRootPath, ...targetAncestorSet]);
      collapseCollateralSiblings(tree, stepParent, exclude, nextCollapsed);
    }

    if (lcaIndex === -1) {
      // 跨孤立树，退回全谱顶层，并折叠其他无关顶层根子树
      nextVisibleRootId = null;
      const keepTopRoots = new Set<string>();
      const oldTopRoot = rootChain[rootChain.length - 1];
      const targetTopRoot = targetChain[targetChain.length - 1];
      if (oldTopRoot) keepTopRoots.add(oldTopRoot);
      if (targetTopRoot) keepTopRoots.add(targetTopRoot);
      for (const topRoot of tree.roots) {
        if (keepTopRoots.has(topRoot.id)) continue;
        if (
          hasCollapsibleContent(
            tree.childrenByParent,
            tree.spousesByPartner,
            topRoot.id,
          )
        ) {
          nextCollapsed.add(topRoot.id);
        }
      }
    } else {
      const lcaId = rootChain[lcaIndex];
      nextVisibleRootId =
        lcaId && getPrimaryParentId(topology, lcaId) ? lcaId : null;
    }
  }

  // 展开从目标锚点到新树顶路径上的所有主脉祖先（以及该路径上对应的依附配偶）
  // 同时对沿途新露出的（此前不可见的）旁系兄弟保持折叠，避免无关深层分支一次性全展开
  if (targetAnchorId !== targetPersonId) {
    nextCollapsed.delete(targetAnchorId);
  }
  for (let i = 1; i < targetChain.length; i++) {
    const ancestorId = targetChain[i];
    const childOnPath = targetChain[i - 1];
    if (!ancestorId || !childOnPath) continue;
    nextCollapsed.delete(ancestorId);
    for (const edge of getParents(topology, childOnPath)) {
      nextCollapsed.delete(edge.parentId);
    }
    const exclude = new Set<string>([
      childOnPath,
      ...rootChainSet,
      ...currentVisible.allVisibleIds,
    ]);
    collapseCollateralSiblings(tree, ancestorId, exclude, nextCollapsed);
    if (ancestorId === nextVisibleRootId) break;
  }

  return {
    visibleRootId: nextVisibleRootId,
    collapsedPersonIds: nextCollapsed,
    preset: "custom",
  };
}
