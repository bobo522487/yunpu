"use strict";
/**
 * 统一渐进式本地折叠引擎（ADR-0092）：
 * - 以单一全量 `/graph` 拓扑为真相源，通过 `visibleRootId`（可见树顶）+ `collapsedPersonIds` 联合裁剪；
 * - 「五服视角」与「全谱视角」均为同一棵世系树的初始折叠预设；
 * - 支持向上 +1 代逐级展开（旁系自动折叠）与搜索/定位最小路径自动展开。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_FULL_INITIAL_DEPTH = exports.DEFAULT_FULL_AUTO_FOLD_THRESHOLD = exports.DEFAULT_WUFU_DOWN_DEPTH = exports.DEFAULT_WUFU_UP_DEPTH = void 0;
exports.computeWufuPreset = computeWufuPreset;
exports.computeFullPreset = computeFullPreset;
exports.computeInitialFoldState = computeInitialFoldState;
exports.expandUpwardOneGeneration = expandUpwardOneGeneration;
exports.revealPersonByMinimalPath = revealPersonByMinimalPath;
const topology_1 = require("./topology");
exports.DEFAULT_WUFU_UP_DEPTH = 4;
exports.DEFAULT_WUFU_DOWN_DEPTH = 4;
exports.DEFAULT_FULL_AUTO_FOLD_THRESHOLD = 150;
exports.DEFAULT_FULL_INITIAL_DEPTH = 4;
/** 解析某人在主脉上的锚点（依附配偶借道其主脉伴侣）。 */
function resolveMainLineAnchorId(topology, personId) {
    const attachedAnchor = (0, topology_1.resolveAttachedSpouseAnchorId)(topology, personId);
    if (attachedAnchor && topology.personById.has(attachedAnchor)) {
        return attachedAnchor;
    }
    return personId;
}
/** 沿主脉父辈向上回溯，返回从 personId 到顶层祖先的链（含自身，防环）。 */
function collectAncestorChain(topology, startId) {
    const chain = [];
    const visited = new Set();
    let current = startId;
    while (current && topology.personById.has(current) && !visited.has(current)) {
        visited.add(current);
        chain.push(current);
        current = (0, topology_1.getPrimaryParentId)(topology, current);
    }
    return chain;
}
/** 判断某节点在家族树中是否有需要折叠的主脉子女或依附配偶。 */
function hasCollapsibleContent(childrenByParent, spousesByPartner, personId) {
    var _a, _b;
    var _c, _d;
    if (((_c = (_a = childrenByParent.get(personId)) === null || _a === void 0 ? void 0 : _a.length) !== null && _c !== void 0 ? _c : 0) > 0)
        return true;
    if (((_d = (_b = spousesByPartner.get(personId)) === null || _b === void 0 ? void 0 : _b.length) !== null && _d !== void 0 ? _d : 0) > 0)
        return true;
    return false;
}
/**
 * 五服视角初始折叠预设（ADR-0092）：
 * - 以已绑定本人（依附配偶借道主脉伴侣）向上至多 `upDepth`（默认 4）代的高祖父作为 `visibleRootId`；
 * - 若该高祖父本身已无父辈，则 `visibleRootId = null`；
 * - 向下展开至本人往下 `downDepth`（默认 4）代，达到该边界且仍有子女的节点默认折叠。
 */
function computeWufuPreset(topology, boundPersonId, options = {}) {
    var _a, _b, _c;
    if (!topology.personById.has(boundPersonId)) {
        return computeFullPreset(topology);
    }
    const upDepth = Math.max(0, (_a = options.upDepth) !== null && _a !== void 0 ? _a : exports.DEFAULT_WUFU_UP_DEPTH);
    const downDepth = Math.max(0, (_b = options.downDepth) !== null && _b !== void 0 ? _b : exports.DEFAULT_WUFU_DOWN_DEPTH);
    const trunkId = resolveMainLineAnchorId(topology, boundPersonId);
    const chain = collectAncestorChain(topology, trunkId);
    const anchorIndex = Math.min(upDepth, chain.length - 1);
    const candidateRootId = (_c = chain[anchorIndex]) !== null && _c !== void 0 ? _c : trunkId;
    const hasParentAbove = Boolean((0, topology_1.getPrimaryParentId)(topology, candidateRootId));
    const visibleRootId = hasParentAbove ? candidateRootId : null;
    const selfGen = (0, topology_1.getPersonGeneration)(topology, trunkId);
    const maxExpandedGen = selfGen + downDepth;
    const tree = (0, topology_1.buildFamilyTree)(topology);
    const collapsed = new Set();
    // 遍历可见树顶下属子树，对处于 maxExpandedGen 且仍有子女的节点默认折叠
    const visibleRootNode = visibleRootId
        ? topology.personById.get(visibleRootId)
        : undefined;
    const roots = visibleRootNode ? [visibleRootNode] : tree.roots;
    const visited = new Set();
    const walk = (personId) => {
        var _a;
        if (visited.has(personId))
            return;
        visited.add(personId);
        const children = (_a = tree.childrenByParent.get(personId)) !== null && _a !== void 0 ? _a : [];
        if (children.length === 0)
            return;
        const gen = (0, topology_1.getPersonGeneration)(topology, personId);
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
function computeFullPreset(topology, options = {}) {
    var _a, _b, _c;
    const expandAll = (_a = options.expandAll) !== null && _a !== void 0 ? _a : false;
    const threshold = (_b = options.autoFoldThreshold) !== null && _b !== void 0 ? _b : exports.DEFAULT_FULL_AUTO_FOLD_THRESHOLD;
    const initialDepth = Math.max(1, (_c = options.initialDepth) !== null && _c !== void 0 ? _c : exports.DEFAULT_FULL_INITIAL_DEPTH);
    if (expandAll || topology.personById.size <= threshold) {
        return {
            visibleRootId: null,
            collapsedPersonIds: new Set(),
            preset: "full",
        };
    }
    const tree = (0, topology_1.buildFamilyTree)(topology);
    const collapsed = new Set();
    let minGen = Number.POSITIVE_INFINITY;
    for (const root of tree.roots) {
        minGen = Math.min(minGen, (0, topology_1.getPersonGeneration)(topology, root.id));
    }
    if (!Number.isFinite(minGen)) {
        return {
            visibleRootId: null,
            collapsedPersonIds: new Set(),
            preset: "full",
        };
    }
    const foldAtGen = minGen + initialDepth - 1;
    const visited = new Set();
    const walk = (personId, isTopRoot) => {
        var _a;
        if (visited.has(personId))
            return;
        visited.add(personId);
        const children = (_a = tree.childrenByParent.get(personId)) !== null && _a !== void 0 ? _a : [];
        if (children.length === 0)
            return;
        const gen = (0, topology_1.getPersonGeneration)(topology, personId);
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
function computeInitialFoldState(topology, boundPersonId, options) {
    if (boundPersonId && topology.personById.has(boundPersonId)) {
        return computeWufuPreset(topology, boundPersonId, options === null || options === void 0 ? void 0 : options.wufu);
    }
    return computeFullPreset(topology, options === null || options === void 0 ? void 0 : options.full);
}
/**
 * 向上展开 1 代（ADR-0092）：
 * - 将 `visibleRootId` 上移到其主脉父辈；
 * - 若新树顶已无父辈，则 `visibleRootId` 收口为 `null`（进入全谱顶层）；
 * - 将新露出的其余旁系兄弟房支默认折叠，保持当前正在浏览的主线展开。
 */
function collapseCollateralSiblings(tree, parentId, excludeIds, nextCollapsed) {
    var _a;
    for (const sibling of (_a = tree.childrenByParent.get(parentId)) !== null && _a !== void 0 ? _a : []) {
        if (excludeIds.has(sibling.id))
            continue;
        if (hasCollapsibleContent(tree.childrenByParent, tree.spousesByPartner, sibling.id)) {
            nextCollapsed.add(sibling.id);
        }
    }
}
function expandUpwardOneGeneration(topology, state) {
    if (!state.visibleRootId || !topology.personById.has(state.visibleRootId)) {
        return state;
    }
    const oldRootId = state.visibleRootId;
    const parentId = (0, topology_1.getPrimaryParentId)(topology, oldRootId);
    if (!parentId || !topology.personById.has(parentId)) {
        return {
            visibleRootId: null,
            collapsedPersonIds: new Set(state.collapsedPersonIds),
            preset: "custom",
        };
    }
    const tree = (0, topology_1.buildFamilyTree)(topology);
    const nextCollapsed = new Set(state.collapsedPersonIds);
    // 确保新露出的父辈本身处于展开状态，以便看到其子女与当前支线
    nextCollapsed.delete(parentId);
    // 同时也确保父辈的依附配偶若为 oldRootId 的另一父辈未被误折叠
    for (const edge of (0, topology_1.getParents)(topology, oldRootId)) {
        nextCollapsed.delete(edge.parentId);
    }
    // 新露出的旁系兄弟（非 oldRootId）若有后代或配偶，默认折叠
    collapseCollateralSiblings(tree, parentId, new Set([oldRootId]), nextCollapsed);
    const parentHasParent = Boolean((0, topology_1.getPrimaryParentId)(topology, parentId));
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
function revealPersonByMinimalPath(topology, state, targetPersonId) {
    if (!topology.personById.has(targetPersonId))
        return state;
    const currentVisible = (0, topology_1.buildVisibleTree)(topology, state.collapsedPersonIds, {
        visibleRootId: state.visibleRootId,
    });
    if (currentVisible.allVisibleIds.has(targetPersonId)) {
        return state;
    }
    const targetAnchorId = resolveMainLineAnchorId(topology, targetPersonId);
    const targetChain = collectAncestorChain(topology, targetAnchorId);
    const targetAncestorSet = new Set(targetChain);
    const tree = (0, topology_1.buildFamilyTree)(topology);
    const nextCollapsed = new Set(state.collapsedPersonIds);
    let nextVisibleRootId = state.visibleRootId;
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
            if (!childOnRootPath || !stepParent)
                continue;
            const exclude = new Set([childOnRootPath, ...targetAncestorSet]);
            collapseCollateralSiblings(tree, stepParent, exclude, nextCollapsed);
        }
        if (lcaIndex === -1) {
            // 跨孤立树，退回全谱顶层，并折叠其他无关顶层根子树
            nextVisibleRootId = null;
            const keepTopRoots = new Set();
            const oldTopRoot = rootChain[rootChain.length - 1];
            const targetTopRoot = targetChain[targetChain.length - 1];
            if (oldTopRoot)
                keepTopRoots.add(oldTopRoot);
            if (targetTopRoot)
                keepTopRoots.add(targetTopRoot);
            for (const topRoot of tree.roots) {
                if (keepTopRoots.has(topRoot.id))
                    continue;
                if (hasCollapsibleContent(tree.childrenByParent, tree.spousesByPartner, topRoot.id)) {
                    nextCollapsed.add(topRoot.id);
                }
            }
        }
        else {
            const lcaId = rootChain[lcaIndex];
            nextVisibleRootId =
                lcaId && (0, topology_1.getPrimaryParentId)(topology, lcaId) ? lcaId : null;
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
        if (!ancestorId || !childOnPath)
            continue;
        nextCollapsed.delete(ancestorId);
        for (const edge of (0, topology_1.getParents)(topology, childOnPath)) {
            nextCollapsed.delete(edge.parentId);
        }
        const exclude = new Set([
            childOnPath,
            ...rootChainSet,
            ...currentVisible.allVisibleIds,
        ]);
        collapseCollateralSiblings(tree, ancestorId, exclude, nextCollapsed);
        if (ancestorId === nextVisibleRootId)
            break;
    }
    return {
        visibleRootId: nextVisibleRootId,
        collapsedPersonIds: nextCollapsed,
        preset: "custom",
    };
}
