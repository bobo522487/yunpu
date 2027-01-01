"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIVING_DISALLOWED_EVENT_MESSAGE = exports.VITAL_EVENT_TYPES = void 0;
exports.getEventFieldVisibility = getEventFieldVisibility;
exports.getEventLifecycleBand = getEventLifecycleBand;
exports.resolveEventPlaceText = resolveEventPlaceText;
exports.normalizeEventWritePatch = normalizeEventWritePatch;
exports.formatSingletonEventConflictMessage = formatSingletonEventConflictMessage;
exports.findDuplicateSingletonEventRecord = findDuplicateSingletonEventRecord;
exports.validatePersonEventWrite = validatePersonEventWrite;
const personDetailFormat_1 = require("./personDetailFormat");
const personDetailTypes_1 = require("./personDetailTypes");
const CAUSE_EVENT_TYPES = new Set(["death", "divorce"]);
const AGENCY_EVENT_TYPES = new Set([
    "adoption",
    "education",
    "graduation",
    "degree",
    "career",
    "military_service",
    "retirement",
    "other",
]);
const NO_DESCRIPTION_EVENT_TYPES = new Set([
    "birth",
    "death",
]);
/** 13 类事件字段矩阵（ADR-0158）：决定原因/机构/说明三字段显隐。 */
function getEventFieldVisibility(type) {
    if (!type) {
        return { showCause: false, showAgency: false, showDescription: false };
    }
    return {
        showCause: CAUSE_EVENT_TYPES.has(type),
        showAgency: AGENCY_EVENT_TYPES.has(type),
        showDescription: !NO_DESCRIPTION_EVENT_TYPES.has(type),
    };
}
/**
 * 事件生命周期排序分段（ADR-0072）：
 * 0 = 出生，1 = 生前个人/夫妻事件，2 = 去世，3 = 火葬，4 = 安葬，5 = 迁葬。
 * 跨日期强制生效：即使未填写日期，也严格遵守「出生 → 生前事件 → 去世 → 火葬 → 安葬 → 迁葬」。
 */
function getEventLifecycleBand(fact) {
    if (fact.id === "fact-birth" || fact.eventType === "birth")
        return 0;
    if (fact.id === "fact-death" || fact.eventType === "death")
        return 2;
    if (fact.eventType === "cremation")
        return 3;
    if (fact.eventType === "burial")
        return 4;
    if (fact.eventType === "reburial")
        return 5;
    return 1;
}
/**
 * 统一事件地点展示口径：
 * 优先消费非空扁平 `place`（ADR-0158 新写入），缺失时回退格式化 `structuredPlace`（兼容存量数据）。
 */
function resolveEventPlaceText(ev, formatPlace = personDetailFormat_1.formatDetailPlaceText) {
    if (!ev)
        return "";
    const flat = typeof ev.place === "string" ? ev.place.trim() : "";
    if (flat)
        return flat;
    if (ev.structuredPlace) {
        return formatPlace(ev.structuredPlace).trim();
    }
    return "";
}
/**
 * API 事件写入缝地点归一化：
 * - 若显式传入 `place`，规范化 trim（空串 → `null`）并保留；
 * - 若未传 `place` 但传入了 `structuredPlace`，自动派生扁平 `place`，避免双字段漂移导致小程序空白。
 */
function normalizeEventWritePatch(input, formatPlace = personDetailFormat_1.formatDetailPlaceText) {
    const hasStructuredPlace = input.structuredPlace !== undefined;
    if (input.place !== undefined) {
        const trimmed = typeof input.place === "string" ? input.place.trim() || null : null;
        return {
            hasPlace: true,
            place: trimmed,
            hasStructuredPlace,
            structuredPlace: input.structuredPlace,
        };
    }
    if (hasStructuredPlace) {
        const derived = input.structuredPlace
            ? formatPlace(input.structuredPlace).trim() || null
            : null;
        return {
            hasPlace: true,
            place: derived,
            hasStructuredPlace: true,
            structuredPlace: input.structuredPlace,
        };
    }
    return {
        hasPlace: false,
        place: undefined,
        hasStructuredPlace: false,
        structuredPlace: undefined,
    };
}
/** 规范的生卒核心事件集合（出生 / 去世）。 */
exports.VITAL_EVENT_TYPES = new Set([
    "birth",
    "death",
]);
exports.LIVING_DISALLOWED_EVENT_MESSAGE = "在世状态不可添加去世或安葬事件，请先在基本资料中将状态切换为「已故」";
/** 统一单条生命周期事件冲突文案（Web 与 API 共享，ADR-0233）。 */
function formatSingletonEventConflictMessage(eventType) {
    if (eventType === "burial") {
        return "该族人已存在安葬记录，如需记录迁葬请使用「迁葬」事件";
    }
    return `该族人已存在「${(0, personDetailTypes_1.resolveEventTitle)(eventType)}」记录，每类仅可录入一条`;
}
/** 查找同族人已存在的同类单条生命周期事件（排除当前正在编辑的事件自身与夫妻关系事件）。 */
function findDuplicateSingletonEventRecord(events, eventType, excludeEventId, normalizeType = (raw) => (raw !== null && raw !== void 0 ? raw : "").trim().toLowerCase()) {
    if (!personDetailTypes_1.SINGLETON_LIFECYCLE_EVENT_TYPES.has(eventType)) {
        return undefined;
    }
    return (events !== null && events !== void 0 ? events : []).find((ev) => !ev.relationId &&
        normalizeType(ev.type) === eventType &&
        (!excludeEventId || ev.id !== excludeEventId));
}
/**
 * 族人生平事件写入统一校验（ADR-0233）：
 * 1) 在世状态新增时禁止添加去世/安葬；
 * 2) 生/卒/葬每类每位族人最多录入一条（编辑自身除外，迁葬 reburial 独立可重复）。
 */
function validatePersonEventWrite(input) {
    const { mode, eventType, isLiving, existingEvents, excludeEventId, normalizeType, } = input;
    if (mode === "create" &&
        isLiving &&
        personDetailTypes_1.DECEASED_ONLY_EVENT_TYPES.has(eventType)) {
        return {
            ok: false,
            code: "living_disallowed",
            message: exports.LIVING_DISALLOWED_EVENT_MESSAGE,
        };
    }
    const duplicate = findDuplicateSingletonEventRecord(existingEvents, eventType, mode === "edit" ? excludeEventId : undefined, normalizeType);
    if (duplicate) {
        return {
            ok: false,
            code: "singleton_duplicate",
            message: formatSingletonEventConflictMessage(eventType),
            ...(duplicate.id ? { duplicateId: duplicate.id } : {}),
        };
    }
    return { ok: true };
}
