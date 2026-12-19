"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildPersonTimelineFacts = buildPersonTimelineFacts;
exports.buildPersonDetailAttributes = buildPersonDetailAttributes;
const display_1 = require("./display");
const personDetailFormat_1 = require("./personDetailFormat");
const personDetailTypes_1 = require("./personDetailTypes");
const topology_1 = require("./topology");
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
    const formatDate = (_a = ctx.formatDate) !== null && _a !== void 0 ? _a : personDetailFormat_1.formatDetailDateText;
    const formatPlace = (_b = ctx.formatPlace) !== null && _b !== void 0 ? _b : personDetailFormat_1.formatDetailPlaceText;
    const personMap = new Map(persons.map((p) => [p.id, p]));
    if (!personMap.has(person.id))
        personMap.set(person.id, person);
    const birthEvent = events.find((ev) => ev && ev.type === "birth" && !ev.relationId);
    const deathEvent = events.find((ev) => ev && ev.type === "death" && !ev.relationId);
    const birthYear = (_c = (0, personDetailFormat_1.extractDetailDateYear)(birthEvent === null || birthEvent === void 0 ? void 0 : birthEvent.structuredDate)) !== null && _c !== void 0 ? _c : (typeof person.birthYear === "number" ? person.birthYear : null);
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
        typeRank: (_d = personDetailTypes_1.PERSONAL_TYPE_RANK.birth) !== null && _d !== void 0 ? _d : 0,
        order: 0,
        sortDateKey: (0, personDetailFormat_1.getDetailDateSortKey)(birthEvent === null || birthEvent === void 0 ? void 0 : birthEvent.structuredDate),
    });
    for (const ev of events) {
        if (!ev || !ev.type)
            continue;
        let subLabel = "";
        if (ev.relationId) {
            if (!personDetailTypes_1.COUPLE_TIMELINE_TYPES.has(ev.type))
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
            if (!personDetailTypes_1.PERSONAL_TIMELINE_TYPES.has(ev.type))
                continue;
            subLabel = ev.type === "other" ? "" : String(ev.subType || "").trim();
        }
        const evYear = (0, personDetailFormat_1.extractDetailDateYear)(ev.structuredDate);
        const evYearText = evYear !== null ? String(evYear) : "—";
        const dateText = formatDate(ev.structuredDate);
        rows.push({
            id: ev.id ? `fact-${ev.id}` : `fact-ev-${rows.length}`,
            eventType: ev.type,
            title: (0, personDetailTypes_1.resolveEventTitle)(ev.type, ev.subType),
            yearText: evYearText,
            dateText: dateText && dateText !== `${evYearText}年` ? dateText : "",
            placeText: formatPlace(ev.structuredPlace),
            detailText: String(ev.description || "").trim(),
            ageLabel: formatTimelineAgeLabel(birthYear, evYear),
            subLabel,
            typeRank: (_e = personDetailTypes_1.PERSONAL_TYPE_RANK[ev.type]) !== null && _e !== void 0 ? _e : 50,
            order: Number(ev.sortOrder) || 0,
            sortDateKey: (0, personDetailFormat_1.getDetailDateSortKey)(ev.structuredDate),
        });
    }
    if (person.isLiving === false) {
        const deathDateText = formatDate(deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.structuredDate);
        const deathPlaceText = formatPlace(deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.structuredPlace);
        const deathSummary = String((deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.description) || "").trim();
        const deathYear = (_f = (0, personDetailFormat_1.extractDetailDateYear)(deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.structuredDate)) !== null && _f !== void 0 ? _f : (typeof person.deathYear === "number" ? person.deathYear : null);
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
            typeRank: (_g = personDetailTypes_1.PERSONAL_TYPE_RANK.death) !== null && _g !== void 0 ? _g : 80,
            order: 0,
            sortDateKey: (0, personDetailFormat_1.getDetailDateSortKey)(deathEvent === null || deathEvent === void 0 ? void 0 : deathEvent.structuredDate),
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
        label: (0, personDetailTypes_1.resolveAttributeLabel)(attr.kind, attr.label),
        value: String(attr.valuePlain || "").trim() || "—",
    }));
    return { rows, totalCount: rows.length };
}
