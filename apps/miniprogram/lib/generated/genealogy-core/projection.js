"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveSubgraphProjections = resolveSubgraphProjections;
const PARENT_RELATION_KINDS = new Set([
    "biological_parent",
    "adoptive_parent",
    "ritual_heir",
    "step_parent",
    "foster_parent",
]);
const SPOUSE_RELATION_KINDS = new Set(["spouse", "partner"]);
function readPositiveInt(value) {
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
        return null;
    }
    return value;
}
/**
 * 推导子图内每位人物的相对世次投影（0 起，与 `TopologyInput.projections` 同构）：
 * 1. 先按亲子 DAG 做 Kahn 拓扑定层（无父辈节点为 0 层，环或孤立节点兜底为 0 层）。
 * 2. 对无本支父母的入嫁/入赘配偶对齐其伴侣相对层，避免兜底 `anchorOffset` 被配偶偏移。
 * 3. 若存在服务端权威绝对世次，优先选有亲子边的主干节点计算 `anchorOffset`，缺失节点按偏移补齐，
 *    并对 `absGen < startGeneration` 的异常数据统一钳制为 0。
 * 4. 终态再次对齐无本支父母的入嫁/入赘配偶至其伴侣世次（含顶层高祖夫妻），防止夫妻被拆框。
 */
function resolveSubgraphProjections(input) {
    var _a, _b, _c;
    var _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v;
    const personIds = new Set();
    const childrenByParent = new Map();
    const parentsByChild = new Map();
    const spousesByPerson = new Map();
    const inDegree = new Map();
    for (const person of input.persons) {
        personIds.add(person.id);
        inDegree.set(person.id, 0);
    }
    for (const rel of input.relations) {
        if (!personIds.has(rel.fromPersonId) || !personIds.has(rel.toPersonId)) {
            continue;
        }
        if (PARENT_RELATION_KINDS.has(rel.kind)) {
            const children = childrenByParent.get(rel.fromPersonId);
            if (children)
                children.push(rel.toPersonId);
            else
                childrenByParent.set(rel.fromPersonId, [rel.toPersonId]);
            const parents = parentsByChild.get(rel.toPersonId);
            if (parents)
                parents.push(rel.fromPersonId);
            else
                parentsByChild.set(rel.toPersonId, [rel.fromPersonId]);
            inDegree.set(rel.toPersonId, ((_d = inDegree.get(rel.toPersonId)) !== null && _d !== void 0 ? _d : 0) + 1);
        }
        else if (SPOUSE_RELATION_KINDS.has(rel.kind)) {
            const fromSpouses = spousesByPerson.get(rel.fromPersonId);
            if (fromSpouses)
                fromSpouses.push(rel.toPersonId);
            else
                spousesByPerson.set(rel.fromPersonId, [rel.toPersonId]);
            const toSpouses = spousesByPerson.get(rel.toPersonId);
            if (toSpouses)
                toSpouses.push(rel.fromPersonId);
            else
                spousesByPerson.set(rel.toPersonId, [rel.fromPersonId]);
        }
    }
    // 1. Kahn 拓扑排序推导相对层（0 起）
    const relativeGen = new Map();
    const queue = [];
    for (const [id, deg] of inDegree.entries()) {
        if (deg === 0) {
            relativeGen.set(id, 0);
            queue.push(id);
        }
    }
    for (let head = 0; head < queue.length; head += 1) {
        const currentId = queue[head];
        if (!currentId)
            continue;
        const currentGen = (_e = relativeGen.get(currentId)) !== null && _e !== void 0 ? _e : 0;
        for (const childId of (_f = childrenByParent.get(currentId)) !== null && _f !== void 0 ? _f : []) {
            const prevGen = (_g = relativeGen.get(childId)) !== null && _g !== void 0 ? _g : 0;
            if (currentGen + 1 > prevGen) {
                relativeGen.set(childId, currentGen + 1);
            }
            const nextDeg = ((_h = inDegree.get(childId)) !== null && _h !== void 0 ? _h : 1) - 1;
            inDegree.set(childId, nextDeg);
            if (nextDeg === 0) {
                queue.push(childId);
            }
        }
    }
    // 2. 对齐无本支父母的入嫁/入赘配偶相对层，避免 anchorOffset 被配偶偏移
    for (const person of input.persons) {
        if (((_j = (_a = parentsByChild.get(person.id)) === null || _a === void 0 ? void 0 : _a.length) !== null && _j !== void 0 ? _j : 0) > 0)
            continue;
        const curGen = (_k = relativeGen.get(person.id)) !== null && _k !== void 0 ? _k : 0;
        if (curGen > 0)
            continue;
        for (const spouseId of (_l = spousesByPerson.get(person.id)) !== null && _l !== void 0 ? _l : []) {
            const spouseGen = (_m = relativeGen.get(spouseId)) !== null && _m !== void 0 ? _m : 0;
            if (spouseGen > 0) {
                relativeGen.set(person.id, spouseGen);
                break;
            }
        }
    }
    // 3. 结合服务端权威绝对世次计算 0-indexed 投影世次
    const rawStart = Number(input.startGeneration);
    const baseStartGen = Number.isFinite(rawStart) && rawStart >= 1 ? Math.trunc(rawStart) : 1;
    const serverGenerations = input.serverGenerations && typeof input.serverGenerations === "object"
        ? input.serverGenerations
        : null;
    let anchorOffset = null;
    if (serverGenerations) {
        const orderedCandidates = [
            ...input.persons.filter((p) => { var _a; return ((_a = relativeGen.get(p.id)) !== null && _a !== void 0 ? _a : 0) > 0; }),
            ...input.persons.filter((p) => { var _a; return ((_a = relativeGen.get(p.id)) !== null && _a !== void 0 ? _a : 0) === 0; }),
        ];
        for (const p of orderedCandidates) {
            const absGen = readPositiveInt(serverGenerations[p.id]);
            if (absGen !== null) {
                anchorOffset = absGen - baseStartGen - ((_o = relativeGen.get(p.id)) !== null && _o !== void 0 ? _o : 0);
                break;
            }
        }
    }
    const finalGenById = new Map();
    for (const p of input.persons) {
        const absGen = serverGenerations
            ? readPositiveInt(serverGenerations[p.id])
            : null;
        let generation;
        if (absGen !== null) {
            generation = Math.max(0, absGen - baseStartGen);
        }
        else if (anchorOffset !== null) {
            generation = Math.max(0, ((_p = relativeGen.get(p.id)) !== null && _p !== void 0 ? _p : 0) + anchorOffset);
        }
        else {
            generation = (_q = relativeGen.get(p.id)) !== null && _q !== void 0 ? _q : 0;
        }
        finalGenById.set(p.id, generation);
    }
    // 4. 终态配偶对齐：无本支父母的配偶始终跟随主脉伴侣（或更高权威世次的伴侣），防止夫妻跨世拆框
    for (const p of input.persons) {
        if (((_r = (_b = parentsByChild.get(p.id)) === null || _b === void 0 ? void 0 : _b.length) !== null && _r !== void 0 ? _r : 0) > 0)
            continue;
        const curGen = (_s = finalGenById.get(p.id)) !== null && _s !== void 0 ? _s : 0;
        for (const spouseId of (_t = spousesByPerson.get(p.id)) !== null && _t !== void 0 ? _t : []) {
            const partnerHasParents = ((_u = (_c = parentsByChild.get(spouseId)) === null || _c === void 0 ? void 0 : _c.length) !== null && _u !== void 0 ? _u : 0) > 0;
            const partnerGen = (_v = finalGenById.get(spouseId)) !== null && _v !== void 0 ? _v : 0;
            if (partnerHasParents || partnerGen > curGen) {
                if (partnerGen !== curGen) {
                    finalGenById.set(p.id, partnerGen);
                }
                break;
            }
        }
    }
    return input.persons.map((p) => { var _a; return ({
        personId: p.id,
        generation: (_a = finalGenById.get(p.id)) !== null && _a !== void 0 ? _a : 0,
    }); });
}
