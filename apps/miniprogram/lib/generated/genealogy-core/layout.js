"use strict";
/**
 * 双端共享的谱系布局：只产出结构与次序（世次 / 行 / 列 / 行内序），不产出像素。
 *
 * - 竖版（世系树）：`row` = 世次带，`lane` = 夫妻块列序，`order` = 行内序号；
 * - 横版（大纲）：`row` = 大纲行，`lane` = 世次列，`order` = 行内序号（每行仅一人）。
 *
 * 具体卡片宽高、间距、连线曲率由端侧按设计令牌决定（ADR-0085）。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.layoutTree = layoutTree;
const topology_1 = require("./topology");
/**
 * 按子女实际记录的另一位父辈，把主脉子女拆成「各依附配偶所出」与「生母/生父不详」两组，
 * 与 Web 端 `groupChildrenBySpouse` 完全一致。
 */
function groupChildrenBySpouse(personId, children, attachedSpouses, topology) {
    var _a;
    const childrenBySpouse = new Map();
    const spouseIdSet = new Set(attachedSpouses.map((spouse) => spouse.id));
    for (const spouse of attachedSpouses)
        childrenBySpouse.set(spouse.id, []);
    const unassignedChildren = [];
    for (const child of children) {
        const matchedSpouseEdge = (0, topology_1.getParents)(topology, child.id).find((edge) => edge.parentId !== personId && spouseIdSet.has(edge.parentId));
        if (matchedSpouseEdge)
            (_a = childrenBySpouse.get(matchedSpouseEdge.parentId)) === null || _a === void 0 ? void 0 : _a.push(child);
        else
            unassignedChildren.push(child);
    }
    return { childrenBySpouse, unassignedChildren };
}
function resolvePrimaryRootId(visible) {
    var _a;
    var _b, _c;
    const found = visible.visibleRoots.find((root) => (0, topology_1.getPersonGeneration)(visible.topology, root.id) === visible.minGeneration);
    return (_c = (_b = found === null || found === void 0 ? void 0 : found.id) !== null && _b !== void 0 ? _b : (_a = visible.visibleRoots[0]) === null || _a === void 0 ? void 0 : _a.id) !== null && _c !== void 0 ? _c : null;
}
function isFirstAncestorPerson(visible, personId, primaryRootId, generation) {
    var _a;
    if (personId !== primaryRootId)
        return false;
    if (generation !== visible.minGeneration)
        return false;
    if (generation !== visible.topology.startGeneration)
        return false;
    if ((0, topology_1.getParents)(visible.topology, personId).length > 0)
        return false;
    // 窗口化子图（limit 截断）中仍有图谱外父辈的节点不是真始祖
    if (((_a = visible.topology.parentCountsByPerson.get(personId)) !== null && _a !== void 0 ? _a : 0) > 0)
        return false;
    return !(0, topology_1.resolveAttachedSpouseAnchorId)(visible.topology, personId);
}
function assignOrder(nodes) {
    const byRow = new Map();
    for (const node of nodes) {
        const bucket = byRow.get(node.row);
        if (bucket)
            bucket.push(node);
        else
            byRow.set(node.row, [node]);
    }
    const ordered = new Map();
    for (const bucket of byRow.values()) {
        bucket
            .slice()
            .sort((a, b) => a.lane - b.lane || a.personId.localeCompare(b.personId))
            .forEach((node, index) => {
            ordered.set(node.personId, index);
        });
    }
    return nodes.map((node) => { var _a; return ({
        ...node,
        order: (_a = ordered.get(node.personId)) !== null && _a !== void 0 ? _a : 0,
    }); });
}
function layoutVertical(visible) {
    const { topology, visiblePersons, visibleRoots, minGeneration, maxGeneration, } = visible;
    const primaryRootId = resolvePrimaryRootId(visible);
    const drafts = [];
    const edges = [];
    const placed = new Set();
    let laneCursor = 0;
    const placeCard = (person, spouseGroupId, isAttachedSpouse) => {
        const generation = (0, topology_1.getPersonGeneration)(topology, person.id);
        drafts.push({
            personId: person.id,
            generation,
            row: generation - minGeneration,
            lane: laneCursor,
            spouseGroupId,
            isAttachedSpouse,
        });
        laneCursor += 1;
    };
    const layoutBlock = (person) => {
        var _a, _b;
        if (placed.has(person.id))
            return;
        placed.add(person.id);
        placeCard(person, null, false);
        const attachedSpouses = (_a = visible.visibleSpousesByPartner.get(person.id)) !== null && _a !== void 0 ? _a : [];
        for (const spouse of attachedSpouses) {
            if (placed.has(spouse.id))
                continue;
            placed.add(spouse.id);
            placeCard(spouse, person.id, true);
            edges.push({ from: person.id, to: spouse.id, kind: "marriage" });
        }
        const visibleChildren = visible.getVisibleChildren(person.id);
        const { childrenBySpouse, unassignedChildren } = groupChildrenBySpouse(person.id, visibleChildren, attachedSpouses, topology);
        for (const child of unassignedChildren) {
            edges.push({ from: person.id, to: child.id, kind: "bloodline" });
            layoutBlock(child);
        }
        for (const spouse of attachedSpouses) {
            for (const child of (_b = childrenBySpouse.get(spouse.id)) !== null && _b !== void 0 ? _b : []) {
                edges.push({ from: spouse.id, to: child.id, kind: "bloodline" });
                layoutBlock(child);
            }
        }
    };
    for (const root of visibleRoots)
        layoutBlock(root);
    // 兜底：未连通的可见孤立人物单独占列
    for (const person of visiblePersons) {
        if (placed.has(person.id))
            continue;
        placeCard(person, null, false);
        placed.add(person.id);
    }
    const nodes = assignOrder(drafts).map((node) => ({
        ...node,
        isFirstAncestor: isFirstAncestorPerson(visible, node.personId, primaryRootId, node.generation),
    }));
    const columns = nodes.reduce((max, node) => Math.max(max, node.lane + 1), 0);
    return {
        nodes,
        edges,
        rows: maxGeneration - minGeneration + 1,
        columns,
    };
}
function layoutHorizontal(visible, collapsedPersonIds) {
    const { topology, visibleRoots, minGeneration, maxGeneration } = visible;
    const primaryRootId = resolvePrimaryRootId(visible);
    const drafts = [];
    const edges = [];
    const visited = new Set();
    let rowCursor = 0;
    const traverse = (person, parentId) => {
        var _a, _b;
        if (visited.has(person.id))
            return;
        visited.add(person.id);
        const generation = Math.max((0, topology_1.getPersonGeneration)(topology, person.id), minGeneration);
        const row = rowCursor;
        rowCursor += 1;
        drafts.push({
            personId: person.id,
            generation,
            row,
            lane: generation - minGeneration,
            spouseGroupId: null,
            isAttachedSpouse: false,
        });
        if (parentId)
            edges.push({ from: parentId, to: person.id, kind: "bloodline" });
        const attachedSpouses = (_a = visible.visibleSpousesByPartner.get(person.id)) !== null && _a !== void 0 ? _a : [];
        const visibleChildren = visible.getVisibleChildren(person.id);
        const { childrenBySpouse, unassignedChildren } = groupChildrenBySpouse(person.id, visibleChildren, attachedSpouses, topology);
        for (const spouse of attachedSpouses) {
            if (visited.has(spouse.id))
                continue;
            visited.add(spouse.id);
            const spouseRow = rowCursor;
            rowCursor += 1;
            drafts.push({
                personId: spouse.id,
                generation,
                row: spouseRow,
                lane: generation - minGeneration,
                spouseGroupId: person.id,
                isAttachedSpouse: true,
            });
            edges.push({ from: person.id, to: spouse.id, kind: "marriage" });
            if (collapsedPersonIds.has(spouse.id))
                continue;
            for (const child of (_b = childrenBySpouse.get(spouse.id)) !== null && _b !== void 0 ? _b : []) {
                traverse(child, spouse.id);
            }
        }
        if (collapsedPersonIds.has(person.id))
            return;
        for (const child of unassignedChildren)
            traverse(child, person.id);
    };
    for (const root of visibleRoots)
        traverse(root, null);
    const nodes = assignOrder(drafts).map((node) => ({
        ...node,
        isFirstAncestor: isFirstAncestorPerson(visible, node.personId, primaryRootId, node.generation),
    }));
    const columns = nodes.reduce((max, node) => Math.max(max, node.lane + 1), 0);
    return {
        nodes,
        edges,
        rows: rowCursor,
        columns: Math.max(columns, maxGeneration - minGeneration + 1),
    };
}
/** 计算给定拓扑（及其折叠状态）下的结构与次序布局。 */
function layoutTree(topology, options = {}) {
    var _a, _b, _c;
    const direction = (_a = options.direction) !== null && _a !== void 0 ? _a : "vertical";
    const scope = (_b = options.scope) !== null && _b !== void 0 ? _b : "full";
    const collapsedPersonIds = options.collapsedPersonIds instanceof Set
        ? options.collapsedPersonIds
        : new Set((_c = options.collapsedPersonIds) !== null && _c !== void 0 ? _c : []);
    const visible = (0, topology_1.buildVisibleTree)(topology, collapsedPersonIds);
    const result = direction === "horizontal"
        ? layoutHorizontal(visible, collapsedPersonIds)
        : layoutVertical(visible);
    return {
        ...result,
        direction,
        scope,
        minGeneration: visible.minGeneration,
        maxGeneration: visible.maxGeneration,
    };
}
