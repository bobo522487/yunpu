"use strict";
/**
 * 多边图谱新增亲属与改换父母增量写命令（ADR-0097 §1）。
 *
 * 纯 TypeScript、零外部运行时依赖：
 * - 收敛 Web/小程序共用的多边新增亲属规则（子女双亲、同辈承父、配偶婚仪、父母补偶、生卒葬事件）；
 * - 收敛 `reparentPerson` 父边增量（增/改/删 `relations` diff）；
 * - 透传调用方的结构化日期/地点对象（`CoreOpaqueStructuredJson`），不耦合 `@yunpu/shared`。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildCreateRelativeGraphCommand = buildCreateRelativeGraphCommand;
exports.buildParentEdgeDiff = buildParentEdgeDiff;
const display_1 = require("./display");
const personCommands_1 = require("./personCommands");
const personDetail_1 = require("./personDetail");
function trimOrUndefined(value) {
    const trimmed = typeof value === "string" ? value.trim() : "";
    return trimmed ? trimmed : undefined;
}
function trimOrNull(value) {
    const trimmed = typeof value === "string" ? value.trim() : "";
    return trimmed ? trimmed : null;
}
function buildSpouseRelationItem(direction, toRoleLabel, sortOrder = 0, otherPersonId, fromRoleLabel = "夫") {
    return {
        ...(otherPersonId ? { otherPersonId } : {}),
        direction,
        kind: "spouse",
        fromRoleLabel,
        toRoleLabel,
        sortOrder,
    };
}
function toPlaceFields(value) {
    if (typeof value === "string") {
        const clean = trimOrUndefined(value);
        return clean ? { place: clean } : {};
    }
    return value ? { structuredPlace: value } : {};
}
function collectVitalEvents(form) {
    const events = [];
    const birthPlaceFields = toPlaceFields(form.birthPlace);
    if (form.birthDate ||
        birthPlaceFields.place ||
        birthPlaceFields.structuredPlace) {
        events.push({
            type: "birth",
            ...(form.birthDate ? { structuredDate: form.birthDate } : {}),
            ...birthPlaceFields,
        });
    }
    if (!form.isLiving) {
        const cleanCause = trimOrUndefined(form.deathCause);
        const deathPlaceFields = toPlaceFields(form.deathPlace);
        if (form.deathDate ||
            deathPlaceFields.place ||
            deathPlaceFields.structuredPlace ||
            cleanCause) {
            events.push({
                type: "death",
                ...(form.deathDate ? { structuredDate: form.deathDate } : {}),
                ...deathPlaceFields,
                ...(cleanCause ? { cause: cleanCause } : {}),
            });
        }
        const burialPlaceFields = toPlaceFields(form.burialPlace);
        if (burialPlaceFields.place || burialPlaceFields.structuredPlace) {
            events.push({
                type: "burial",
                ...burialPlaceFields,
            });
        }
    }
    return events;
}
/** 构造带完整图谱关系边与生卒/婚仪事件的「新增亲属」命令或无父孤立同胞兜底命令。 */
function buildCreateRelativeGraphCommand(input) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m;
    const { lineageId, relation, anchor, form } = input;
    const surname = trimOrUndefined(form.surname);
    const givenName = (_a = trimOrUndefined(form.name)) !== null && _a !== void 0 ? _a : "未命名";
    const sex = (0, personCommands_1.normalizeSex)(form.gender, "unknown");
    const isLiving = form.isLiving;
    const person = {
        lineageId,
        displayName: (0, display_1.composeDisplayName)(surname, givenName),
        ...(surname ? { surname } : {}),
        sex,
        isLiving,
    };
    const vitalEvents = collectVitalEvents(form);
    const anchorParents = (_b = anchor.parents) !== null && _b !== void 0 ? _b : [];
    const relations = [];
    const defaultRel = sex === "female" ? "生女" : "生子";
    if (relation === "child") {
        const isAnchorMother = Boolean(anchor.sex === "female" && !anchor.isAttachedSpouse);
        const fatherRel = form.fatherRelationType || form.relationType || defaultRel;
        const motherRel = form.motherRelationType || form.relationType || defaultRel;
        const primaryLabel = isAnchorMother ? motherRel : fatherRel;
        relations.push({
            direction: "other_to_new",
            kind: (0, personDetail_1.resolveRelationKindFromChineseLabel)(primaryLabel),
            toRoleLabel: primaryLabel,
            sortOrder: (_c = anchor.childrenCount) !== null && _c !== void 0 ? _c : 0,
        });
        if (!isAnchorMother && form.motherId) {
            relations.push({
                otherPersonId: form.motherId,
                direction: "other_to_new",
                kind: (0, personDetail_1.resolveRelationKindFromChineseLabel)(motherRel),
                toRoleLabel: motherRel,
                sortOrder: (_d = form.motherChildrenCount) !== null && _d !== void 0 ? _d : 0,
            });
        }
    }
    else if (relation === "sibling") {
        for (const parentEdge of anchorParents) {
            const label = (_e = parentEdge.roleLabel) !== null && _e !== void 0 ? _e : defaultRel;
            relations.push({
                otherPersonId: parentEdge.parentId,
                direction: "other_to_new",
                kind: (0, personDetail_1.resolveRelationKindFromChineseLabel)(label),
                toRoleLabel: label,
                sortOrder: (_f = parentEdge.childrenCount) !== null && _f !== void 0 ? _f : 0,
            });
        }
    }
    else if (relation === "spouse") {
        relations.push(buildSpouseRelationItem("other_to_new", sex === "male" ? "丈夫" : sex === "female" ? "妻子" : "配偶", (_g = anchor.spousesCount) !== null && _g !== void 0 ? _g : 0, undefined, anchor.sex === "female" ? "妻" : "夫"));
        const marriagePlaceFields = toPlaceFields(form.marriagePlace);
        if (form.marriageDate ||
            marriagePlaceFields.place ||
            marriagePlaceFields.structuredPlace) {
            const anchorName = (_h = trimOrUndefined(anchor.displayName)) !== null && _h !== void 0 ? _h : "配偶";
            vitalEvents.push({
                type: "marriage",
                structuredDate: (_j = form.marriageDate) !== null && _j !== void 0 ? _j : null,
                ...(typeof form.marriagePlace === "string"
                    ? { place: (_k = marriagePlaceFields.place) !== null && _k !== void 0 ? _k : null }
                    : { structuredPlace: (_l = marriagePlaceFields.structuredPlace) !== null && _l !== void 0 ? _l : null }),
                description: `与${anchorName}结缡`,
            });
        }
    }
    else {
        relations.push({
            direction: "new_to_other",
            kind: "biological_parent",
            toRoleLabel: anchor.sex === "female" ? "生女" : "生子",
        });
        const existingFather = anchorParents.find((pe) => pe.sex !== "female");
        const existingMother = anchorParents.find((pe) => pe.sex === "female");
        if (sex === "female" && existingFather) {
            relations.push(buildSpouseRelationItem("other_to_new", "妻子", (_m = existingFather.spousesCount) !== null && _m !== void 0 ? _m : 0, existingFather.parentId));
        }
        else if (sex === "male" && existingMother) {
            relations.push(buildSpouseRelationItem("new_to_other", "妻子", 0, existingMother.parentId));
        }
    }
    if (relations.length === 0) {
        return {
            mode: "create_person",
            person,
            events: vitalEvents,
        };
    }
    return {
        mode: "create_relative",
        payload: {
            anchorPersonId: anchor.id,
            person,
            relations,
            ...(vitalEvents.length > 0 ? { events: vitalEvents } : {}),
        },
    };
}
/** 计算改换/清空父母边时 `UpdatePersonAggregateInput.relations` 所需的增量操作；无变化返回 null。 */
function buildParentEdgeDiff(input) {
    var _a;
    const { childId, previousParentId, nextParentId, roleLabel, parentEdges } = input;
    const findEdge = (parentId) => parentId
        ? parentEdges.find((edge) => edge.parentId === parentId)
        : undefined;
    const create = [];
    const update = [];
    const deleteIds = [];
    const previousEdge = findEdge(previousParentId);
    if (!nextParentId) {
        if (previousEdge)
            deleteIds.push(previousEdge.relationId);
    }
    else {
        if (previousEdge && previousEdge.parentId !== nextParentId) {
            deleteIds.push(previousEdge.relationId);
        }
        const kind = (0, personDetail_1.resolveRelationKindFromChineseLabel)(roleLabel);
        const toRoleLabel = trimOrNull(roleLabel);
        const targetEdge = findEdge(nextParentId);
        if (targetEdge) {
            if (targetEdge.kind !== kind ||
                ((_a = targetEdge.toRoleLabel) !== null && _a !== void 0 ? _a : null) !== toRoleLabel) {
                update.push({ id: targetEdge.relationId, kind, toRoleLabel });
            }
        }
        else {
            create.push({
                fromPersonId: nextParentId,
                toPersonId: childId,
                kind,
                ...(toRoleLabel ? { toRoleLabel } : {}),
            });
        }
    }
    const uniqueDeleteIds = Array.from(new Set(deleteIds));
    if (!create.length && !update.length && !uniqueDeleteIds.length) {
        return null;
    }
    return {
        ...(create.length ? { create } : {}),
        ...(update.length ? { update } : {}),
        ...(uniqueDeleteIds.length ? { deleteIds: uniqueDeleteIds } : {}),
    };
}
