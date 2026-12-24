"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getEventFieldVisibility = getEventFieldVisibility;
exports.getEventLifecycleBand = getEventLifecycleBand;
exports.resolveEventPlaceText = resolveEventPlaceText;
exports.normalizeEventWritePatch = normalizeEventWritePatch;
const personDetailFormat_1 = require("./personDetailFormat");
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
 * 0 = 出生，1 = 生前个人/夫妻事件，2 = 去世，3 = 埋葬/火葬。
 */
function getEventLifecycleBand(fact) {
    if (fact.id === "fact-birth" || fact.eventType === "birth")
        return 0;
    if (fact.id === "fact-death" || fact.eventType === "death")
        return 2;
    if (fact.eventType === "burial" ||
        fact.eventType === "reburial" ||
        fact.eventType === "cremation")
        return 3;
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
