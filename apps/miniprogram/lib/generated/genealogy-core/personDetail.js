"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ATTRIBUTE_KIND_LABELS = exports.COUPLE_TIMELINE_TYPES = exports.PERSONAL_TIMELINE_TYPES = exports.PERSONAL_TYPE_RANK = exports.EVENT_TYPE_LABELS = exports.PARENT_CHILD_RELATION_LABELS = exports.PARENT_CHILD_RELATION_OPTIONS = void 0;
exports.isParentChildRelationKind = isParentChildRelationKind;
exports.resolveParentChildRelationLabel = resolveParentChildRelationLabel;
exports.resolveRelationKindFromChineseLabel = resolveRelationKindFromChineseLabel;
exports.resolveEventTitle = resolveEventTitle;
exports.resolveAttributeLabel = resolveAttributeLabel;
exports.extractDetailDateYear = extractDetailDateYear;
exports.formatDetailDateText = formatDetailDateText;
exports.formatDetailDateYear = formatDetailDateYear;
exports.formatDetailPlaceText = formatDetailPlaceText;
exports.getDetailDateSortKey = getDetailDateSortKey;
exports.formatCompactFamilyLifespan = formatCompactFamilyLifespan;
exports.resolveSiblingLabel = resolveSiblingLabel;
exports.resolveSiblingRankMap = resolveSiblingRankMap;
exports.resolveSpouseRowInfo = resolveSpouseRowInfo;
exports.buildPersonFamilyGroups = buildPersonFamilyGroups;
exports.buildPersonTimelineFacts = buildPersonTimelineFacts;
exports.buildPersonDetailAttributes = buildPersonDetailAttributes;
/**
 * 谱系人物详情、家庭分组、事件时间线与属性跨端深模块（ADR-0085 / ADR-0086 / ADR-0087）。
 *
 * 纯 TypeScript、零外部运行时依赖：
 * - Web 工作台与微信小程序共用 13 项传统亲子关系词表、家庭四组派生、6 组 19 类事件时间线排序与 7 类属性标签；
 * - 日期/地点展示内置轻量默认实现（`formatDetailDateText` / `formatDetailPlaceText`），
 *   同时通过可选 `formatDate` / `formatPlace` adapter 支持 Web 端注入完整历法与地名格式化器。
 */
const display_1 = require("./display");
const topology_1 = require("./topology");
/** 父母 / 儿女展示与维护的 13 项传统谱系关系词表（ADR-0087 单一真相源）。 */
exports.PARENT_CHILD_RELATION_OPTIONS = [
    { label: "生子", kind: "biological_parent" },
    { label: "出嗣", kind: "ritual_heir" },
    { label: "承嗣", kind: "ritual_heir" },
    { label: "出祧", kind: "ritual_heir" },
    { label: "兼祧", kind: "ritual_heir" },
    { label: "抚子", kind: "foster_parent" },
    { label: "养子", kind: "adoptive_parent" },
    { label: "继子", kind: "step_parent" },
    { label: "赘子", kind: "biological_parent" },
    { label: "义子", kind: "adoptive_parent" },
    { label: "抱子", kind: "adoptive_parent" },
    { label: "奉祀", kind: "ritual_heir" },
    { label: "无", kind: "biological_parent" },
];
exports.PARENT_CHILD_RELATION_LABELS = {
    biological_parent: "生子",
    adoptive_parent: "养子",
    ritual_heir: "承嗣",
    step_parent: "继子",
    foster_parent: "抚子",
};
const LABEL_TO_PARENT_CHILD_KIND = new Map(exports.PARENT_CHILD_RELATION_OPTIONS.map((o) => [o.label, o.kind]));
function isParentChildRelationKind(kind) {
    return kind in exports.PARENT_CHILD_RELATION_LABELS;
}
/** 解析父母/儿女关系展示词：优先非空 `toRoleLabel`，否则回退 5 类标准 2 字标签。 */
function resolveParentChildRelationLabel(kind, toRoleLabel) {
    const trimmed = typeof toRoleLabel === "string" ? toRoleLabel.trim() : "";
    if (trimmed)
        return trimmed;
    return isParentChildRelationKind(kind)
        ? exports.PARENT_CHILD_RELATION_LABELS[kind]
        : "生子";
}
/** 将中文关系词（含 13 项标准词与历史别名）映射为底层 `CoreRelationKind`。 */
function resolveRelationKindFromChineseLabel(label) {
    const clean = typeof label === "string" ? label.trim() : "";
    if (!clean)
        return "biological_parent";
    const direct = LABEL_TO_PARENT_CHILD_KIND.get(clean);
    if (direct)
        return direct;
    if (clean === "养女")
        return "adoptive_parent";
    if (clean === "过继" ||
        clean === "出继" ||
        clean === "承继" ||
        clean === "出绍") {
        return "ritual_heir";
    }
    if (clean === "继女")
        return "step_parent";
    if (clean === "妻子" || clean === "丈夫" || clean === "配偶")
        return "spouse";
    return "biological_parent";
}
exports.EVENT_TYPE_LABELS = {
    birth: "出生",
    death: "去世",
    burial: "埋葬",
    cremation: "火葬",
    adoption: "收养",
    education: "求学",
    graduation: "毕业",
    degree: "学位",
    career: "职业",
    military_service: "兵役",
    retirement: "退休",
    residence: "迁居",
    emigration: "迁出",
    immigration: "迁入",
    engagement: "订婚",
    marriage: "结婚",
    divorce: "离婚",
    annulment: "无效",
    other: "其他",
};
/** 事件类型同日期排序权重（与 Web `PERSONAL_TYPE_RANK` 等值）。 */
exports.PERSONAL_TYPE_RANK = {
    birth: 0,
    adoption: 5,
    education: 10,
    graduation: 15,
    degree: 17,
    career: 20,
    military_service: 23,
    engagement: 26,
    marriage: 30,
    divorce: 35,
    annulment: 38,
    residence: 40,
    emigration: 42,
    immigration: 44,
    retirement: 48,
    other: 50,
    death: 80,
    burial: 90,
    cremation: 95,
};
exports.PERSONAL_TIMELINE_TYPES = new Set([
    "adoption",
    "education",
    "graduation",
    "degree",
    "career",
    "military_service",
    "retirement",
    "residence",
    "emigration",
    "immigration",
    "burial",
    "cremation",
    "other",
]);
exports.COUPLE_TIMELINE_TYPES = new Set([
    "engagement",
    "marriage",
    "divorce",
    "annulment",
]);
/** 属性类型 2 字标签（7 种，ADR-0086）。 */
exports.ATTRIBUTE_KIND_LABELS = {
    education_level: "学历",
    occupation: "职业",
    phone: "手机",
    wechat: "微信",
    email: "邮箱",
    address: "地址",
    custom: "其他",
};
/** 事件标题：`other` 优先展示自定义子类型，其余回退 2 字标签。 */
function resolveEventTitle(type, subType) {
    if (type === "other") {
        const custom = typeof subType === "string" ? subType.trim() : "";
        if (custom)
            return custom;
    }
    return (exports.EVENT_TYPE_LABELS[type] || "其他");
}
/** 属性展示标签：非空自定义 label 优先，否则回退标准 2 字标签。 */
function resolveAttributeLabel(kind, label) {
    const trimmed = typeof label === "string" ? label.trim() : "";
    if (trimmed)
        return trimmed;
    return ((kind &&
        exports.ATTRIBUTE_KIND_LABELS[kind]) ||
        "其他");
}
function formatSingleDatePoint(point) {
    if (!point || !point.parts)
        return "";
    const parts = point.parts;
    if (point.calendar === "gregorian") {
        const year = Number(parts.year);
        if (!Number.isFinite(year))
            return "";
        const yearText = year < 0 ? `公元前${-year}年` : `${year}年`;
        const month = Number(parts.month);
        const day = Number(parts.day);
        return [
            yearText,
            Number.isFinite(month) && month > 0 ? `${month}月` : "",
            Number.isFinite(day) && day > 0 ? `${day}日` : "",
        ].join("");
    }
    if (point.calendar === "chinese_lunisolar") {
        const year = Number(parts.year);
        if (!Number.isFinite(year))
            return "";
        const month = Number(parts.month);
        const day = Number(parts.day);
        return [
            `${year}年`,
            Number.isFinite(month) && month > 0
                ? `${parts.isLeapMonth ? "闰" : ""}${month}月`
                : "",
            Number.isFinite(day) && day > 0 ? `${day}日` : "",
        ].join("");
    }
    if (point.calendar === "regnal") {
        const era = String(parts.eraName || "").trim();
        const yearInEra = Number(parts.yearInEra);
        if (!era || !Number.isFinite(yearInEra))
            return "";
        const month = Number(parts.month);
        const day = Number(parts.day);
        return [
            `${era}${yearInEra}年`,
            Number.isFinite(month) && month > 0 ? `${month}月` : "",
            Number.isFinite(day) && day > 0 ? `${day}日` : "",
        ].join("");
    }
    if (point.calendar === "sexagenary") {
        const cycleYear = String(parts.cycleYear || "").trim();
        return cycleYear ? `${cycleYear}年` : "";
    }
    return "";
}
/** 结构化日期 → 公历年（仅公历 / 公历区间可信，其余历法不猜测公历年）。 */
function extractDetailDateYear(date) {
    var _a, _b, _c;
    if (!date)
        return null;
    if (date.kind === "date" && date.calendar === "gregorian") {
        const year = Number((_a = date.parts) === null || _a === void 0 ? void 0 : _a.year);
        return Number.isFinite(year) ? year : null;
    }
    if (date.kind === "range" && ((_b = date.start) === null || _b === void 0 ? void 0 : _b.calendar) === "gregorian") {
        const year = Number((_c = date.start.parts) === null || _c === void 0 ? void 0 : _c.year);
        return Number.isFinite(year) ? year : null;
    }
    return null;
}
/** 结构化日期 → 轻量展示文案（单日 / 区间 / 语句式原样）。 */
function formatDetailDateText(date) {
    if (!date)
        return "";
    if (date.kind === "phrase")
        return String(date.originalText || "").trim();
    if (date.kind === "range") {
        const start = formatSingleDatePoint(date.start);
        const end = formatSingleDatePoint(date.end);
        if (start && end)
            return `${start}–${end}`;
        return start || end;
    }
    return formatSingleDatePoint(date);
}
function formatSingleDatePointYear(point) {
    if (!point || !point.parts)
        return "";
    const parts = point.parts;
    if (point.calendar === "gregorian") {
        const year = Number(parts.year);
        if (!Number.isFinite(year))
            return "";
        return year < 0 ? `公元前${-year}` : String(year);
    }
    if (point.calendar === "chinese_lunisolar") {
        const year = Number(parts.year);
        return Number.isFinite(year) ? String(year) : "";
    }
    if (point.calendar === "regnal") {
        const era = String(parts.eraName || "").trim();
        const yearInEra = Number(parts.yearInEra);
        if (!era || !Number.isFinite(yearInEra))
            return "";
        return `${era}${yearInEra}年`;
    }
    if (point.calendar === "sexagenary") {
        return String(parts.cycleYear || "").trim();
    }
    return "";
}
/** 结构化日期 → 紧凑年份文案（用于配偶婚离列与生卒年份列对齐）。 */
function formatDetailDateYear(date) {
    if (!date)
        return "";
    if (date.kind === "phrase")
        return String(date.originalText || "").trim();
    if (date.kind === "range") {
        return (formatSingleDatePointYear(date.start) ||
            formatSingleDatePointYear(date.end));
    }
    return formatSingleDatePointYear(date);
}
/** 结构化地点 → 展示文案（行政区自上而下拼接，语句式原样）。 */
function formatDetailPlaceText(place) {
    if (!place)
        return "";
    if (place.kind === "phrase")
        return String(place.originalText || "").trim();
    const segments = [place.country, place.province, place.city, place.district]
        .map((item) => String(item || "").trim())
        .filter(Boolean);
    if (segments.length > 0)
        return segments.join("");
    return String(place.originalText || "").trim();
}
/** 精确到日的可比较键；仅知年份时回退 `年 × 10000`。 */
function getDetailDateSortKey(date) {
    var _a, _b;
    const year = extractDetailDateYear(date);
    if (year === null)
        return null;
    if (date && date.kind === "date" && date.calendar === "gregorian") {
        const month = Number((_a = date.parts) === null || _a === void 0 ? void 0 : _a.month);
        const day = Number((_b = date.parts) === null || _b === void 0 ? void 0 : _b.day);
        const safeMonth = Number.isFinite(month) && month > 0 ? month : 0;
        const safeDay = Number.isFinite(day) && day > 0 ? day : 0;
        return year * 10000 + safeMonth * 100 + safeDay;
    }
    return year * 10000;
}
/** 家庭行紧凑生卒文案：`1950–2020` / `1985–存` / `1985–歿` / `–2010` / 空串。 */
function formatCompactFamilyLifespan(person) {
    if (!person)
        return "";
    const birth = typeof person.birthYear === "number" && Number.isFinite(person.birthYear)
        ? String(person.birthYear)
        : "";
    const death = typeof person.deathYear === "number" && Number.isFinite(person.deathYear)
        ? String(person.deathYear)
        : "";
    if (birth && death)
        return `${birth}–${death}`;
    if (birth)
        return `${birth}–${person.isLiving === false ? "歿" : "存"}`;
    if (death)
        return `–${death}`;
    return "";
}
/** 计算兄妹 2 字称谓（`兄长` / `弟弟` / `姐姐` / `妹妹` / `同胞`）。 */
function resolveSiblingLabel(sibling, focus, siblingSortOrder, focusSortOrder) {
    const sibBirth = typeof sibling.birthYear === "number" ? sibling.birthYear : null;
    const focusBirth = typeof focus.birthYear === "number" ? focus.birthYear : null;
    let relationToFocus = null;
    if (sibBirth !== null && focusBirth !== null && sibBirth !== focusBirth) {
        relationToFocus = sibBirth < focusBirth ? "elder" : "younger";
    }
    else if (siblingSortOrder !== null &&
        focusSortOrder !== null &&
        siblingSortOrder !== focusSortOrder) {
        relationToFocus = siblingSortOrder < focusSortOrder ? "elder" : "younger";
    }
    if (!relationToFocus)
        return "同胞";
    if (sibling.sex === "male") {
        return relationToFocus === "elder" ? "兄长" : "弟弟";
    }
    if (sibling.sex === "female") {
        return relationToFocus === "elder" ? "姐姐" : "妹妹";
    }
    return "同胞";
}
const CN_RANK_DIGITS = [
    "",
    "一",
    "二",
    "三",
    "四",
    "五",
    "六",
    "七",
    "八",
    "九",
];
function formatGenderedSiblingRank(order, suffix) {
    if (order <= 1)
        return `长${suffix}`;
    if (order === 2)
        return `次${suffix}`;
    if (order <= 9)
        return `${CN_RANK_DIGITS[order]}${suffix}`;
    if (order === 10)
        return `十${suffix}`;
    if (order < 20)
        return `十${CN_RANK_DIGITS[order - 10]}${suffix}`;
    if (order < 100) {
        const tens = Math.floor(order / 10);
        const ones = order % 10;
        return `${CN_RANK_DIGITS[tens]}十${CN_RANK_DIGITS[ones]}${suffix}`;
    }
    return `第${order}${suffix}`;
}
/**
 * 为同父母全部子女（需包含当前焦点人物自身）计算排行标签：
 * - 优先使用显式 `relationTitle`；
 * - 否则按已排好序的子女列表分别按男/女计数生成「长子/次子/三子…」「长女/次女/三女…」，未知性别回退「第N」。
 */
function resolveSiblingRankMap(orderedAllChildren) {
    const result = new Map();
    let maleCount = 0;
    let femaleCount = 0;
    let unknownCount = 0;
    for (const child of orderedAllChildren) {
        let derived;
        if (child.sex === "male") {
            maleCount += 1;
            derived = formatGenderedSiblingRank(maleCount, "子");
        }
        else if (child.sex === "female") {
            femaleCount += 1;
            derived = formatGenderedSiblingRank(femaleCount, "女");
        }
        else {
            unknownCount += 1;
            derived = `第${unknownCount}`;
        }
        const explicit = typeof child.relationTitle === "string" ? child.relationTitle.trim() : "";
        result.set(child.id, explicit || derived);
    }
    return result;
}
/**
 * 解析配偶行的婚离年份与状态：
 * - 末次事件为离婚：返回 `离婚`，日期为 `婚年 - 离年`（缺婚年则仅 `离年`，均缺为空）；
 * - 其余（在婚 / 复婚 / 无婚离事件）：返回 `结婚`，日期为最近一次结婚年份（无则为空）。
 */
function resolveSpouseRowInfo(relationId, personEvents, formatDate = formatDetailDateYear) {
    if (!relationId ||
        !Array.isArray(personEvents) ||
        personEvents.length === 0) {
        return { marriageDate: "", relationLabel: "结婚" };
    }
    const relEvents = personEvents
        .filter((ev) => ev &&
        ev.relationId === relationId &&
        (ev.type === "marriage" || ev.type === "divorce"))
        .map((ev, idx) => ({
        ev,
        sortKey: getDetailDateSortKey(ev.structuredDate),
        idx,
    }))
        .sort((a, b) => {
        var _a, _b;
        if (a.sortKey !== null && b.sortKey !== null && a.sortKey !== b.sortKey) {
            return a.sortKey - b.sortKey;
        }
        if (a.sortKey !== null && b.sortKey === null)
            return -1;
        if (a.sortKey === null && b.sortKey !== null)
            return 1;
        return ((_a = a.ev.sortOrder) !== null && _a !== void 0 ? _a : a.idx) - ((_b = b.ev.sortOrder) !== null && _b !== void 0 ? _b : b.idx);
    });
    let lastMarriageDate = "";
    let lastDivorceDate = "";
    let lastMarriageIdx = -1;
    let lastDivorceIdx = -1;
    relEvents.forEach(({ ev }, idx) => {
        if (ev.type === "marriage") {
            lastMarriageIdx = idx;
            const formatted = ev.structuredDate
                ? formatDate(ev.structuredDate).trim()
                : "";
            if (formatted)
                lastMarriageDate = formatted;
        }
        else if (ev.type === "divorce") {
            lastDivorceIdx = idx;
            const formatted = ev.structuredDate
                ? formatDate(ev.structuredDate).trim()
                : "";
            if (formatted)
                lastDivorceDate = formatted;
        }
    });
    const isDivorced = lastDivorceIdx !== -1 &&
        (lastMarriageIdx === -1 || lastDivorceIdx > lastMarriageIdx);
    if (isDivorced) {
        const rangeDate = lastMarriageDate && lastDivorceDate
            ? `${lastMarriageDate} - ${lastDivorceDate}`
            : lastDivorceDate || lastMarriageDate;
        return {
            marriageDate: rangeDate,
            relationLabel: "离婚",
        };
    }
    return {
        marriageDate: lastMarriageDate,
        relationLabel: "结婚",
    };
}
function findSpouseRelationId(personId, spouseId, edge, relations) {
    if (edge.relationId)
        return edge.relationId;
    if (!Array.isArray(relations))
        return "";
    const hit = relations.find((r) => r &&
        (r.kind === "spouse" || r.kind === "partner") &&
        ((r.fromPersonId === personId && r.toPersonId === spouseId) ||
            (r.toPersonId === personId && r.fromPersonId === spouseId)));
    return (hit === null || hit === void 0 ? void 0 : hit.id) || "";
}
function findParentChildRoleLabel(parentId, childId, edge, relations) {
    if (edge.toRoleLabel && edge.toRoleLabel.trim()) {
        return edge.toRoleLabel.trim();
    }
    if (Array.isArray(relations)) {
        const hit = relations.find((r) => r &&
            r.fromPersonId === parentId &&
            r.toPersonId === childId &&
            r.kind !== "spouse" &&
            r.kind !== "partner");
        if ((hit === null || hit === void 0 ? void 0 : hit.toRoleLabel) && hit.toRoleLabel.trim()) {
            return hit.toRoleLabel.trim();
        }
    }
    return resolveParentChildRelationLabel(edge.kind);
}
/**
 * 提取人物详情抽屉的四组家庭行数据（父母 / 兄妹 / 配偶 / 儿女），Web 与小程序同序同口径。
 */
function buildPersonFamilyGroups(personId, topology, clanSurname = "", personEvents, relations, options) {
    var _a;
    const empty = {
        parents: [],
        siblings: [],
        spouses: [],
        children: [],
    };
    if (!personId || !topology || !topology.personById)
        return empty;
    const focus = topology.personById.get(personId);
    if (!focus)
        return empty;
    const formatDate = (_a = options === null || options === void 0 ? void 0 : options.formatDate) !== null && _a !== void 0 ? _a : formatDetailDateYear;
    const parentEntries = [];
    const seenParentIds = new Set();
    const sortedParentEdges = [...(topology.parentsByChild.get(personId) || [])]
        .sort((a, b) => { var _a, _b; return ((_a = a.sortOrder) !== null && _a !== void 0 ? _a : 0) - ((_b = b.sortOrder) !== null && _b !== void 0 ? _b : 0); })
        .sort((a, b) => {
        const aScore = (a.isPrimary ? 0 : 2) + (a.kind === "biological_parent" ? 0 : 1);
        const bScore = (b.isPrimary ? 0 : 2) + (b.kind === "biological_parent" ? 0 : 1);
        return aScore - bScore;
    });
    for (const edge of sortedParentEdges) {
        if (edge.parentId &&
            edge.parentId !== personId &&
            !seenParentIds.has(edge.parentId)) {
            seenParentIds.add(edge.parentId);
            const kind = isParentChildRelationKind(edge.kind)
                ? edge.kind
                : "biological_parent";
            parentEntries.push({
                id: edge.parentId,
                label: findParentChildRoleLabel(edge.parentId, personId, edge, relations),
                relationId: edge.relationId,
                kind,
            });
        }
    }
    const siblingIds = new Set();
    const siblingSortMap = new Map();
    let focusSortOrder = null;
    for (const entry of parentEntries) {
        for (const ce of topology.childrenByParent.get(entry.id) || []) {
            if (!ce.childId)
                continue;
            if (ce.childId === personId) {
                if (focusSortOrder === null && typeof ce.sortOrder === "number") {
                    focusSortOrder = ce.sortOrder;
                }
                continue;
            }
            siblingIds.add(ce.childId);
            if (!siblingSortMap.has(ce.childId) && typeof ce.sortOrder === "number") {
                siblingSortMap.set(ce.childId, ce.sortOrder);
            }
        }
    }
    const spouseEntries = [];
    const seenSpouseIds = new Set();
    for (const edge of topology.spousesByPerson.get(personId) || []) {
        if (edge.spouseId &&
            edge.spouseId !== personId &&
            !seenSpouseIds.has(edge.spouseId)) {
            seenSpouseIds.add(edge.spouseId);
            const spRelId = findSpouseRelationId(personId, edge.spouseId, edge, relations);
            const spInfo = resolveSpouseRowInfo(spRelId, personEvents, formatDate);
            spouseEntries.push({
                id: edge.spouseId,
                label: spInfo.relationLabel,
                marriageDate: spInfo.marriageDate,
                relationId: spRelId || undefined,
            });
        }
    }
    const childEntries = [];
    const seenChildIds = new Set();
    for (const edge of topology.childrenByParent.get(personId) || []) {
        if (edge.childId &&
            edge.childId !== personId &&
            !seenChildIds.has(edge.childId)) {
            seenChildIds.add(edge.childId);
            childEntries.push({
                id: edge.childId,
                relationId: edge.relationId,
                sortOrder: typeof edge.sortOrder === "number" ? edge.sortOrder : undefined,
            });
        }
    }
    function toRow(id, relationLabel, extras) {
        const p = topology.personById.get(id);
        if (!p)
            return null;
        const isAttachedSpouse = (0, topology_1.isAttachedSpouseNode)(topology, id);
        const { displayName } = (0, display_1.resolveCardName)(p, isAttachedSpouse, clanSurname || "");
        const row = {
            id: p.id,
            displayName,
            sealChar: (0, display_1.resolveSealChar)(displayName),
            tone: (0, display_1.resolvePersonTone)(p.sex),
            lifespan: (extras === null || extras === void 0 ? void 0 : extras.lifespanOverride) !== undefined
                ? extras.lifespanOverride
                : formatCompactFamilyLifespan(p),
            relationLabel,
        };
        if (extras === null || extras === void 0 ? void 0 : extras.relationId)
            row.relationId = extras.relationId;
        if (extras === null || extras === void 0 ? void 0 : extras.kind)
            row.kind = extras.kind;
        return row;
    }
    const parents = parentEntries
        .map((e) => toRow(e.id, e.label, { relationId: e.relationId, kind: e.kind }))
        .filter((r) => r !== null);
    const allSiblingGroupIds = new Set(siblingIds);
    if (siblingIds.size > 0) {
        allSiblingGroupIds.add(personId);
    }
    function compareChildRankOrder(a, b, aOrder, bOrder) {
        if (aOrder !== undefined && bOrder !== undefined && aOrder !== bOrder) {
            return aOrder - bOrder;
        }
        if (aOrder !== undefined && bOrder === undefined)
            return -1;
        if (aOrder === undefined && bOrder !== undefined)
            return 1;
        const aBirth = typeof a.birthYear === "number" ? a.birthYear : null;
        const bBirth = typeof b.birthYear === "number" ? b.birthYear : null;
        if (aBirth !== null && bBirth !== null && aBirth !== bBirth) {
            return aBirth - bBirth;
        }
        return 0;
    }
    const orderedSiblingGroup = [...allSiblingGroupIds]
        .map((id) => topology.personById.get(id))
        .filter((p) => Boolean(p))
        .sort((a, b) => compareChildRankOrder(a, b, a.id === personId
        ? (focusSortOrder !== null && focusSortOrder !== void 0 ? focusSortOrder : undefined)
        : siblingSortMap.get(a.id), b.id === personId
        ? (focusSortOrder !== null && focusSortOrder !== void 0 ? focusSortOrder : undefined)
        : siblingSortMap.get(b.id)));
    const siblingRankMap = resolveSiblingRankMap(orderedSiblingGroup);
    const siblings = orderedSiblingGroup
        .filter((p) => p.id !== personId)
        .map((p) => toRow(p.id, siblingRankMap.get(p.id) || ""))
        .filter((r) => r !== null);
    const spouses = spouseEntries
        .map((e) => toRow(e.id, e.label, {
        lifespanOverride: e.marriageDate,
        relationId: e.relationId,
    }))
        .filter((r) => r !== null);
    const childEntryById = new Map(childEntries.map((e) => [e.id, e]));
    const orderedChildrenPersons = childEntries
        .map((e) => topology.personById.get(e.id))
        .filter((p) => Boolean(p))
        .sort((a, b) => { var _a, _b; return compareChildRankOrder(a, b, (_a = childEntryById.get(a.id)) === null || _a === void 0 ? void 0 : _a.sortOrder, (_b = childEntryById.get(b.id)) === null || _b === void 0 ? void 0 : _b.sortOrder); });
    const childRankMap = resolveSiblingRankMap(orderedChildrenPersons);
    const children = orderedChildrenPersons
        .map((p) => { var _a; return toRow(p.id, childRankMap.get(p.id) || "", {
        relationId: (_a = childEntryById.get(p.id)) === null || _a === void 0 ? void 0 : _a.relationId,
    }); })
        .filter((r) => r !== null);
    return { parents, siblings, spouses, children };
}
function formatTimelineAgeLabel(birthYear, eventYear) {
    if (birthYear === null || eventYear === null)
        return "";
    const age = eventYear - birthYear;
    if (age < 0 || age > 130)
        return "";
    return `${age}岁`;
}
/** 与 Web `sortUnifiedFacts` 同序：出生 → 生前事件 → 去世 → 葬仪。 */
function getTimelineLifecycleBand(fact) {
    if (fact.id === "fact-birth" || fact.eventType === "birth")
        return 0;
    if (fact.id === "fact-death" || fact.eventType === "death")
        return 2;
    if (fact.eventType === "burial" || fact.eventType === "cremation")
        return 3;
    return 1;
}
/**
 * 构造人物详情「基本资料与生卒纪事」时间线：
 * 出生 → 夫妻 / 个人生平事件 → 去世 → 埋葬 / 火葬。
 */
function buildPersonTimelineFacts(person, context) {
    var _a, _b, _c, _d, _e, _f, _g;
    if (!person)
        return [];
    const ctx = context || {};
    const persons = Array.isArray(ctx.persons) ? ctx.persons : [];
    const relations = Array.isArray(ctx.relations) ? ctx.relations : [];
    const events = Array.isArray(person.events) ? person.events : [];
    const formatDate = (_a = ctx.formatDate) !== null && _a !== void 0 ? _a : formatDetailDateText;
    const formatPlace = (_b = ctx.formatPlace) !== null && _b !== void 0 ? _b : formatDetailPlaceText;
    const personMap = new Map(persons.map((p) => [p.id, p]));
    if (!personMap.has(person.id))
        personMap.set(person.id, person);
    const birthEvent = events.find((ev) => ev && ev.type === "birth" && !ev.relationId);
    const deathEvent = events.find((ev) => ev && ev.type === "death" && !ev.relationId);
    const birthYear = (_c = extractDetailDateYear(birthEvent === null || birthEvent === void 0 ? void 0 : birthEvent.structuredDate)) !== null && _c !== void 0 ? _c : (typeof person.birthYear === "number" ? person.birthYear : null);
    const rows = [];
    const birthDateText = formatDate(birthEvent === null || birthEvent === void 0 ? void 0 : birthEvent.structuredDate);
    const birthPlaceText = formatPlace(birthEvent === null || birthEvent === void 0 ? void 0 : birthEvent.structuredPlace);
    const birthSummary = String((birthEvent === null || birthEvent === void 0 ? void 0 : birthEvent.description) || "").trim();
    const birthYearText = birthYear !== null ? String(birthYear) : "—";
    rows.push({
        id: "fact-birth",
        eventType: "birth",
        title: "出生",
        yearText: birthYearText,
        dateText: birthDateText && birthDateText !== `${birthYearText}年`
            ? birthDateText
            : "",
        placeText: birthPlaceText,
        detailText: birthSummary || (!birthDateText && !birthPlaceText ? "未填写" : ""),
        ageLabel: "",
        typeRank: (_d = exports.PERSONAL_TYPE_RANK.birth) !== null && _d !== void 0 ? _d : 0,
        order: 0,
        sortDateKey: getDetailDateSortKey(birthEvent === null || birthEvent === void 0 ? void 0 : birthEvent.structuredDate),
    });
    for (const ev of events) {
        if (!ev || !ev.type)
            continue;
        let subLabel = "";
        if (ev.relationId) {
            if (!exports.COUPLE_TIMELINE_TYPES.has(ev.type))
                continue;
            const relation = relations.find((rel) => rel && rel.id === ev.relationId);
            if (relation) {
                const spouseId = relation.fromPersonId === person.id
                    ? relation.toPersonId
                    : relation.fromPersonId;
                const spouse = personMap.get(spouseId);
                if (spouse && spouseId !== person.id) {
                    const { displayName } = (0, display_1.resolveCardName)(spouse, ctx.topology ? (0, topology_1.isAttachedSpouseNode)(ctx.topology, spouseId) : false, ctx.clanSurname || "");
                    subLabel = displayName;
                }
            }
        }
        else {
            if (ev.type === "birth" || ev.type === "death")
                continue;
            if (!exports.PERSONAL_TIMELINE_TYPES.has(ev.type))
                continue;
            subLabel = ev.type === "other" ? "" : String(ev.subType || "").trim();
        }
        const evYear = extractDetailDateYear(ev.structuredDate);
        const evYearText = evYear !== null ? String(evYear) : "—";
        const dateText = formatDate(ev.structuredDate);
        rows.push({
            id: ev.id ? `fact-${ev.id}` : `fact-ev-${rows.length}`,
            eventType: ev.type,
            title: resolveEventTitle(ev.type, ev.subType),
            yearText: evYearText,
            dateText: dateText && dateText !== `${evYearText}年` ? dateText : "",
            placeText: formatPlace(ev.structuredPlace),
            detailText: String(ev.description || "").trim(),
            ageLabel: formatTimelineAgeLabel(birthYear, evYear),
            subLabel,
            typeRank: (_e = exports.PERSONAL_TYPE_RANK[ev.type]) !== null && _e !== void 0 ? _e : 50,
            order: Number(ev.sortOrder) || 0,
            sortDateKey: getDetailDateSortKey(ev.structuredDate),
        });
    }
    if (person.isLiving === false) {
        const deathDateText = formatDate(deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.structuredDate);
        const deathPlaceText = formatPlace(deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.structuredPlace);
        const deathSummary = String((deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.description) || "").trim();
        const deathYear = (_f = extractDetailDateYear(deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.structuredDate)) !== null && _f !== void 0 ? _f : (typeof person.deathYear === "number" ? person.deathYear : null);
        const deathYearText = deathYear !== null ? String(deathYear) : "—";
        rows.push({
            id: "fact-death",
            eventType: "death",
            title: "去世",
            yearText: deathYearText,
            dateText: deathDateText && deathDateText !== `${deathYearText}年`
                ? deathDateText
                : "",
            placeText: deathPlaceText,
            detailText: deathSummary || (!deathDateText && !deathPlaceText ? "未填写" : ""),
            ageLabel: formatTimelineAgeLabel(birthYear, deathYear),
            typeRank: (_g = exports.PERSONAL_TYPE_RANK.death) !== null && _g !== void 0 ? _g : 80,
            order: 0,
            sortDateKey: getDetailDateSortKey(deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.structuredDate),
        });
    }
    const withKeys = rows.map((row, idx) => ({
        row,
        idx,
        undatedRank: row.sortDateKey === null ? 1 : 0,
        band: getTimelineLifecycleBand(row),
    }));
    withKeys.sort((a, b) => {
        if (a.band !== b.band)
            return a.band - b.band;
        if (a.undatedRank !== b.undatedRank)
            return a.undatedRank - b.undatedRank;
        if (a.undatedRank === 0 &&
            a.row.sortDateKey !== null &&
            b.row.sortDateKey !== null &&
            a.row.sortDateKey !== b.row.sortDateKey) {
            return a.row.sortDateKey - b.row.sortDateKey;
        }
        if (a.row.typeRank !== b.row.typeRank) {
            return a.row.typeRank - b.row.typeRank;
        }
        if (a.row.order !== b.row.order)
            return a.row.order - b.row.order;
        return a.idx - b.idx;
    });
    return withKeys.map(({ row }) => {
        const { sortDateKey: _ignored, ...clean } = row;
        return clean;
    });
}
/** 构造人物详情「属性」段只读行（7 类，地址已并入 attributes，ADR-0086）。 */
function buildPersonDetailAttributes(person) {
    if (!person)
        return { rows: [], totalCount: 0 };
    const attributes = Array.isArray(person.attributes) ? person.attributes : [];
    const rows = attributes.map((attr) => ({
        id: attr.id,
        kind: attr.kind || "custom",
        label: resolveAttributeLabel(attr.kind, attr.label),
        value: String(attr.valuePlain || "").trim() || "—",
    }));
    return { rows, totalCount: rows.length };
}
