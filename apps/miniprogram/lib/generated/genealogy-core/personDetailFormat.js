"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractDetailDateYear = extractDetailDateYear;
exports.formatDetailDateText = formatDetailDateText;
exports.formatDetailDateYear = formatDetailDateYear;
exports.formatDetailPlaceText = formatDetailPlaceText;
exports.getDetailDateSortKey = getDetailDateSortKey;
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
