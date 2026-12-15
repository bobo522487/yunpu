"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildTopology = buildTopology;
exports.getParents = getParents;
exports.getChildren = getChildren;
exports.getSpouses = getSpouses;
exports.getPrimaryParentId = getPrimaryParentId;
exports.resolveAttachedSpouseAnchorId = resolveAttachedSpouseAnchorId;
exports.isAttachedSpouseNode = isAttachedSpouseNode;
exports.getPersonGeneration = getPersonGeneration;
exports.resolveDefaultScope = resolveDefaultScope;
exports.buildFamilyTree = buildFamilyTree;
exports.buildVisibleTree = buildVisibleTree;
exports.groupChildrenBySpouse = groupChildrenBySpouse;
const PARENT_RELATION_KINDS = new Set([
    "biological_parent",
    "adoptive_parent",
    "ritual_heir",
    "step_parent",
    "foster_parent",
]);
/** 主父关系白名单（与 `@yunpu/shared` 的 `LINEAGE_PARENT_RELATION_KINDS` 等值，此处内联以避免运行时依赖）。 */
const PRIMARY_PARENT_RELATION_KINDS = new Set([
    "biological_parent",
    "adoptive_parent",
    "ritual_heir",
]);
const SPOUSE_RELATION_KINDS = new Set(["spouse", "partner"]);
const EMPTY_PARENT_EDGES = [];
const EMPTY_SPOUSE_EDGES = [];
function appendToMap(map, key, value) {
    const existing = map.get(key);
    if (existing)
        existing.push(value);
    else
        map.set(key, [value]);
}
/** 构建拓扑索引：同一谱系图内只保留两端人物都存在的关系。 */
function buildTopology(input) {
    var _a, _b, _c, _d, _e;
    const personById = new Map(input.persons.map((person) => [person.id, person]));
    const parentsByChild = new Map();
    const primaryParentByChild = new Map();
    const childrenByParent = new Map();
    const spousesByPerson = new Map();
    const projectionByPerson = new Map(((_a = input.projections) !== null && _a !== void 0 ? _a : []).map((item) => [
        item.personId,
        { personId: item.personId, generation: item.generation },
    ]));
    const parentCountsByPerson = new Map(Object.entries((_b = input.parentCounts) !== null && _b !== void 0 ? _b : {}).filter(([, count]) => typeof count === "number" && count > 0));
    for (const relation of input.relations) {
        if (!personById.has(relation.fromPersonId))
            continue;
        if (!personById.has(relation.toPersonId))
            continue;
        if (SPOUSE_RELATION_KINDS.has(relation.kind)) {
            const { id, fromPersonId, toPersonId, kind, sortOrder } = relation;
            appendToMap(spousesByPerson, fromPersonId, {
                relationId: id,
                personId: fromPersonId,
                spouseId: toPersonId,
                kind: kind,
                sortOrder: sortOrder !== null && sortOrder !== void 0 ? sortOrder : null,
                fromPersonId,
                toPersonId,
            });
            appendToMap(spousesByPerson, toPersonId, {
                relationId: id,
                personId: toPersonId,
                spouseId: fromPersonId,
                kind: kind,
                sortOrder: sortOrder !== null && sortOrder !== void 0 ? sortOrder : null,
                fromPersonId,
                toPersonId,
            });
            continue;
        }
        if (!PARENT_RELATION_KINDS.has(relation.kind))
            continue;
        const edge = {
            relationId: relation.id,
            parentId: relation.fromPersonId,
            childId: relation.toPersonId,
            kind: relation.kind,
            isPrimary: Boolean(relation.isPrimary),
            sortOrder: (_c = relation.sortOrder) !== null && _c !== void 0 ? _c : null,
            toRoleLabel: (_d = relation.toRoleLabel) !== null && _d !== void 0 ? _d : null,
        };
        appendToMap(parentsByChild, edge.childId, edge);
        appendToMap(childrenByParent, edge.parentId, edge);
        if (edge.isPrimary &&
            PRIMARY_PARENT_RELATION_KINDS.has(edge.kind) &&
            !primaryParentByChild.has(edge.childId)) {
            primaryParentByChild.set(edge.childId, edge);
        }
    }
    const rawStart = (_e = input.startGeneration) !== null && _e !== void 0 ? _e : 1;
    const startGeneration = Math.max(1, Math.trunc(rawStart || 1));
    return {
        startGeneration,
        personById,
        parentsByChild,
        primaryParentByChild,
        childrenByParent,
        spousesByPerson,
        projectionByPerson,
        parentCountsByPerson,
    };
}
function getParents(topology, personId) {
    var _a;
    return (_a = topology.parentsByChild.get(personId)) !== null && _a !== void 0 ? _a : EMPTY_PARENT_EDGES;
}
function getChildren(topology, personId) {
    var _a;
    return (_a = topology.childrenByParent.get(personId)) !== null && _a !== void 0 ? _a : EMPTY_PARENT_EDGES;
}
function getSpouses(topology, personId) {
    var _a;
    return (_a = topology.spousesByPerson.get(personId)) !== null && _a !== void 0 ? _a : EMPTY_SPOUSE_EDGES;
}
/** 主脉父辈：优先显式 `is_primary`，否则取第一位非依附配偶父辈。 */
function getPrimaryParentId(topology, personId) {
    var _a;
    const explicit = (_a = topology.primaryParentByChild.get(personId)) === null || _a === void 0 ? void 0 : _a.parentId;
    if (explicit)
        return explicit;
    const parents = getParents(topology, personId);
    if (parents.length === 0)
        return null;
    const mainLineParent = parents.find((edge) => !resolveAttachedSpouseAnchorId(topology, edge.parentId));
    return (mainLineParent !== null && mainLineParent !== void 0 ? mainLineParent : parents[0]).parentId;
}
/**
 * 两位无父辈夫妻之间的稳定锚点排序（严格反对称，杜绝互相认领的死循环）：
 * 图谱外仍有父辈 > 有世系投影 > 显式主父 > 有子女 > 男性 > 原始关系方向 > ID。
 */
function compareRootSpouseAnchorPriority(topology, aId, bId, edge) {
    var _a, _b;
    var _c, _d;
    const aExternalParents = ((_c = topology.parentCountsByPerson.get(aId)) !== null && _c !== void 0 ? _c : 0) > 0 ? 1 : 0;
    const bExternalParents = ((_d = topology.parentCountsByPerson.get(bId)) !== null && _d !== void 0 ? _d : 0) > 0 ? 1 : 0;
    if (aExternalParents !== bExternalParents)
        return bExternalParents - aExternalParents;
    const aHasProjection = topology.projectionByPerson.has(aId) ? 1 : 0;
    const bHasProjection = topology.projectionByPerson.has(bId) ? 1 : 0;
    if (aHasProjection !== bHasProjection)
        return bHasProjection - aHasProjection;
    const aPrimaryParent = getChildren(topology, aId).some((child) => child.isPrimary)
        ? 1
        : 0;
    const bPrimaryParent = getChildren(topology, bId).some((child) => child.isPrimary)
        ? 1
        : 0;
    if (aPrimaryParent !== bPrimaryParent)
        return bPrimaryParent - aPrimaryParent;
    const aHasChildren = getChildren(topology, aId).length > 0 ? 1 : 0;
    const bHasChildren = getChildren(topology, bId).length > 0 ? 1 : 0;
    if (aHasChildren !== bHasChildren)
        return bHasChildren - aHasChildren;
    const aMale = ((_a = topology.personById.get(aId)) === null || _a === void 0 ? void 0 : _a.sex) === "male" ? 1 : 0;
    const bMale = ((_b = topology.personById.get(bId)) === null || _b === void 0 ? void 0 : _b.sex) === "male" ? 1 : 0;
    if (aMale !== bMale)
        return bMale - aMale;
    if (edge.fromPersonId === aId && edge.toPersonId === bId)
        return -1;
    if (edge.fromPersonId === bId && edge.toPersonId === aId)
        return 1;
    return aId.localeCompare(bId);
}
/**
 * 判定 `personId` 是否为依附配偶（入嫁 / 入赘）：
 * 图谱内无父辈，且配偶有父辈或严格赢得根级锚点比较。
 */
function resolveAttachedSpouseAnchorId(topology, personId) {
    if (getParents(topology, personId).length > 0)
        return null;
    const spouses = getSpouses(topology, personId);
    if (spouses.length === 0)
        return null;
    for (const edge of spouses) {
        if (getParents(topology, edge.spouseId).length > 0)
            return edge.spouseId;
    }
    for (const edge of spouses) {
        if (compareRootSpouseAnchorPriority(topology, personId, edge.spouseId, edge) >
            0) {
            return edge.spouseId;
        }
    }
    return null;
}
function isAttachedSpouseNode(topology, personId) {
    return Boolean(resolveAttachedSpouseAnchorId(topology, personId));
}
/** 绝对世次：依附配偶继承主脉伴侣的投影世次，再叠加起始世次。 */
function getPersonGeneration(topology, personId) {
    var _a;
    var _b;
    const baseGeneration = Math.max(1, Math.trunc(topology.startGeneration || 1));
    const anchorId = (_b = resolveAttachedSpouseAnchorId(topology, personId)) !== null && _b !== void 0 ? _b : personId;
    const generation = (_a = topology.projectionByPerson.get(anchorId)) === null || _a === void 0 ? void 0 : _a.generation;
    return typeof generation === "number"
        ? generation + baseGeneration
        : baseGeneration;
}
/** 双端一致的默认视图范围：已绑定本人 → 五服，否则 → 全谱。 */
function resolveDefaultScope(hasBoundPerson) {
    return hasBoundPerson ? "wufu" : "full";
}
function buildTreeTopology(topology) {
    var _a, _b;
    const { personById: indexById } = topology;
    const personById = new Map(indexById);
    const childrenByParent = new Map();
    const spousesByPartner = new Map();
    for (const person of personById.values()) {
        const primaryKids = [];
        for (const edge of getChildren(topology, person.id)) {
            if (getPrimaryParentId(topology, edge.childId) !== person.id)
                continue;
            const kid = personById.get(edge.childId);
            if (kid)
                primaryKids.push({
                    kid,
                    order: (_a = edge.sortOrder) !== null && _a !== void 0 ? _a : Number.MAX_SAFE_INTEGER,
                });
        }
        if (primaryKids.length > 0) {
            primaryKids.sort((a, b) => a.order !== b.order
                ? a.order - b.order
                : a.kid.id.localeCompare(b.kid.id));
            childrenByParent.set(person.id, primaryKids.map((entry) => entry.kid));
        }
        const attachedSpouses = [];
        for (const edge of getSpouses(topology, person.id)) {
            if (resolveAttachedSpouseAnchorId(topology, edge.spouseId) !== person.id)
                continue;
            const spouse = personById.get(edge.spouseId);
            if (spouse)
                attachedSpouses.push({ spouse, order: (_b = edge.sortOrder) !== null && _b !== void 0 ? _b : 50 });
        }
        if (attachedSpouses.length > 0) {
            attachedSpouses.sort((a, b) => a.order !== b.order
                ? a.order - b.order
                : a.spouse.id.localeCompare(b.spouse.id));
            spousesByPartner.set(person.id, attachedSpouses.map((entry) => entry.spouse));
        }
    }
    const memo = new Map();
    const count = (personId, stack) => {
        var _a;
        const cached = memo.get(personId);
        if (cached !== undefined)
            return cached;
        if (stack.has(personId))
            return 0;
        stack.add(personId);
        let total = 0;
        for (const kid of (_a = childrenByParent.get(personId)) !== null && _a !== void 0 ? _a : []) {
            if (stack.has(kid.id))
                continue;
            total += 1 + count(kid.id, stack);
        }
        stack.delete(personId);
        memo.set(personId, total);
        return total;
    };
    const roots = [...personById.values()]
        .filter((person) => {
        const anchorId = resolveAttachedSpouseAnchorId(topology, person.id);
        if (anchorId && personById.has(anchorId))
            return false;
        const primaryParent = getPrimaryParentId(topology, person.id);
        return !primaryParent || !personById.has(primaryParent);
    })
        .sort((a, b) => {
        const generationDiff = getPersonGeneration(topology, a.id) -
            getPersonGeneration(topology, b.id);
        if (generationDiff !== 0)
            return generationDiff;
        const descendantsDiff = count(b.id, new Set()) - count(a.id, new Set());
        if (descendantsDiff !== 0)
            return descendantsDiff;
        return a.id.localeCompare(b.id);
    });
    return {
        personById,
        childrenByParent,
        spousesByPartner,
        roots,
        countDescendants: (personId) => count(personId, new Set()),
    };
}
/** 构建竖版 / 横版共享的规范家族树（未考虑折叠）。 */
function buildFamilyTree(topology) {
    const tree = buildTreeTopology(topology);
    return {
        topology,
        childrenByParent: tree.childrenByParent,
        spousesByPartner: tree.spousesByPartner,
        roots: tree.roots,
        countDescendants: tree.countDescendants,
    };
}
function resolveMinGeneration(persons, topology) {
    const baseGeneration = Math.max(1, Math.trunc(topology.startGeneration || 1));
    if (persons.length === 0)
        return baseGeneration;
    let min = Number.POSITIVE_INFINITY;
    for (const person of persons) {
        const generation = Math.max(1, getPersonGeneration(topology, person.id));
        if (generation < min)
            min = generation;
    }
    return Number.isFinite(min) ? min : baseGeneration;
}
/**
 * 折叠裁剪后的可见家族树（ADR-0084 统一口径）：
 * - 主脉父辈折叠：隐藏其全部依附配偶与全部后代；
 * - 依附配偶折叠：只隐藏「该配偶所出」的子女分支，不影响其他配偶与主脉。
 */
function buildVisibleTree(topology, collapsedPersonIds = [], options = {}) {
    var _a, _b;
    var _c, _d, _e, _f;
    const tree = buildFamilyTree(topology);
    const collapsed = collapsedPersonIds instanceof Set
        ? collapsedPersonIds
        : new Set(collapsedPersonIds);
    const { childrenByParent, spousesByPartner } = tree;
    const hiddenPersonIds = new Set();
    const markDescendantsHidden = (personId, stack) => {
        var _a, _b, _c;
        if (stack.has(personId))
            return;
        stack.add(personId);
        const anchorId = resolveAttachedSpouseAnchorId(topology, personId);
        if (anchorId) {
            for (const child of (_a = childrenByParent.get(anchorId)) !== null && _a !== void 0 ? _a : []) {
                const isThisSpouseChild = getParents(topology, child.id).some((edge) => edge.parentId === personId);
                if (isThisSpouseChild)
                    markChildAndSubtreeHidden(child, stack);
            }
        }
        else {
            for (const spouse of (_b = spousesByPartner.get(personId)) !== null && _b !== void 0 ? _b : []) {
                hiddenPersonIds.add(spouse.id);
            }
            for (const child of (_c = childrenByParent.get(personId)) !== null && _c !== void 0 ? _c : []) {
                markChildAndSubtreeHidden(child, stack);
            }
        }
        stack.delete(personId);
    };
    const markChildAndSubtreeHidden = (child, stack) => {
        var _a;
        hiddenPersonIds.add(child.id);
        for (const spouse of (_a = spousesByPartner.get(child.id)) !== null && _a !== void 0 ? _a : []) {
            hiddenPersonIds.add(spouse.id);
            markDescendantsHidden(spouse.id, stack);
        }
        markDescendantsHidden(child.id, stack);
    };
    const rawVisibleRootId = (_c = options.visibleRootId) !== null && _c !== void 0 ? _c : null;
    const effectiveVisibleRootId = rawVisibleRootId && topology.personById.has(rawVisibleRootId)
        ? rawVisibleRootId
        : null;
    if (effectiveVisibleRootId) {
        const subtreeIds = new Set();
        const collectSubtree = (personId) => {
            var _a, _b;
            if (subtreeIds.has(personId))
                return;
            subtreeIds.add(personId);
            for (const spouse of (_a = spousesByPartner.get(personId)) !== null && _a !== void 0 ? _a : []) {
                subtreeIds.add(spouse.id);
            }
            for (const child of (_b = childrenByParent.get(personId)) !== null && _b !== void 0 ? _b : []) {
                collectSubtree(child.id);
            }
        };
        collectSubtree(effectiveVisibleRootId);
        for (const personId of topology.personById.keys()) {
            if (!subtreeIds.has(personId)) {
                hiddenPersonIds.add(personId);
            }
        }
    }
    for (const personId of collapsed)
        markDescendantsHidden(personId, new Set());
    const visiblePersons = [...topology.personById.values()].filter((person) => !hiddenPersonIds.has(person.id));
    const allVisibleIds = new Set(visiblePersons.map((person) => person.id));
    const visibleSpousesByPartner = new Map();
    for (const [partnerId, spouses] of spousesByPartner) {
        if (!allVisibleIds.has(partnerId))
            continue;
        const visibleSpouses = spouses.filter((spouse) => allVisibleIds.has(spouse.id));
        if (visibleSpouses.length > 0)
            visibleSpousesByPartner.set(partnerId, visibleSpouses);
    }
    const minGeneration = resolveMinGeneration(visiblePersons, topology);
    const maxGeneration = visiblePersons.reduce((max, person) => Math.max(max, getPersonGeneration(topology, person.id)), minGeneration);
    const effectiveRootPerson = effectiveVisibleRootId
        ? topology.personById.get(effectiveVisibleRootId)
        : undefined;
    const filteredRoots = effectiveRootPerson
        ? [effectiveRootPerson].filter((root) => allVisibleIds.has(root.id))
        : tree.roots.filter((root) => allVisibleIds.has(root.id));
    const visibleRoots = filteredRoots.length > 0
        ? filteredRoots
        : visiblePersons.filter((person) => {
            const anchor = resolveAttachedSpouseAnchorId(topology, person.id);
            return (getPersonGeneration(topology, person.id) === minGeneration &&
                !(anchor && allVisibleIds.has(anchor)));
        });
    const rawHiddenParentId = effectiveVisibleRootId
        ? getPrimaryParentId(topology, effectiveVisibleRootId)
        : null;
    const hiddenParentId = rawHiddenParentId && topology.personById.has(rawHiddenParentId)
        ? rawHiddenParentId
        : null;
    const hasHiddenAncestors = Boolean(hiddenParentId);
    const getVisibleChildren = (personId) => {
        var _a;
        if (collapsed.has(personId))
            return [];
        return ((_a = childrenByParent.get(personId)) !== null && _a !== void 0 ? _a : []).filter((child) => {
            const anchor = resolveAttachedSpouseAnchorId(topology, child.id);
            return (!hiddenPersonIds.has(child.id) && !(anchor && allVisibleIds.has(anchor)));
        });
    };
    const primaryRootId = (_e = (_d = (_a = visibleRoots.find((root) => getPersonGeneration(topology, root.id) === minGeneration)) === null || _a === void 0 ? void 0 : _a.id) !== null && _d !== void 0 ? _d : (_b = visibleRoots[0]) === null || _b === void 0 ? void 0 : _b.id) !== null && _e !== void 0 ? _e : null;
    const firstAncestorIds = new Set();
    if (primaryRootId) {
        const rootGen = getPersonGeneration(topology, primaryRootId);
        if (rootGen === minGeneration &&
            rootGen === topology.startGeneration &&
            getParents(topology, primaryRootId).length === 0 &&
            // 窗口化子图（limit 截断）中仍有图谱外父辈的节点不是真始祖
            ((_f = topology.parentCountsByPerson.get(primaryRootId)) !== null && _f !== void 0 ? _f : 0) === 0 &&
            !resolveAttachedSpouseAnchorId(topology, primaryRootId)) {
            firstAncestorIds.add(primaryRootId);
        }
    }
    return {
        topology,
        childrenByParent,
        spousesByPartner,
        roots: tree.roots,
        countDescendants: tree.countDescendants,
        visibleRootId: effectiveVisibleRootId,
        hasHiddenAncestors,
        hiddenParentId,
        hiddenPersonIds,
        visiblePersons,
        allVisibleIds,
        visibleSpousesByPartner,
        visibleRoots,
        firstAncestorIds,
        minGeneration,
        maxGeneration,
        getVisibleChildren,
    };
}
/**
 * 按子女实际记录的另一位父辈，把主脉子女拆成「各依附配偶所出」与「生母/生父不详」两组。
 * Web 画布引擎与核心结构布局共享同一实现（ADR-0085）。
 */
function groupChildrenBySpouse(personId, children, attachedSpouses, topology) {
    var _a;
    const childrenBySpouse = new Map();
    const spouseIdSet = new Set(attachedSpouses.map((spouse) => spouse.id));
    for (const spouse of attachedSpouses)
        childrenBySpouse.set(spouse.id, []);
    const unassignedChildren = [];
    for (const child of children) {
        const matchedSpouseEdge = getParents(topology, child.id).find((edge) => edge.parentId !== personId && spouseIdSet.has(edge.parentId));
        if (matchedSpouseEdge)
            (_a = childrenBySpouse.get(matchedSpouseEdge.parentId)) === null || _a === void 0 ? void 0 : _a.push(child);
        else
            unassignedChildren.push(child);
    }
    return { childrenBySpouse, unassignedChildren };
}
