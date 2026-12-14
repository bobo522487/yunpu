"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODERN_DATE_CUTOFF = void 0;
exports.isOnOrAfterModernCutoff = isOnOrAfterModernCutoff;
exports.formatYear = formatYear;
exports.formatLifespan = formatLifespan;
/** 现代/传统展示分界：此日（含）之后仅展示公历。 */
exports.MODERN_DATE_CUTOFF = "1949-10-01";
/** 判断公历年月日是否落在 1949-10-01（含）之后。 */
function isOnOrAfterModernCutoff(year, month = 1, day = 1) {
    if (year > 1949)
        return true;
    if (year < 1949)
        return false;
    const m = month !== null && month !== void 0 ? month : 1;
    if (m > 10)
        return true;
    if (m < 10)
        return false;
    return (day !== null && day !== void 0 ? day : 1) >= 1;
}
/** 年份文案：负数按「公元前」展示。 */
function formatYear(year) {
    if (typeof year !== "number" || !Number.isFinite(year))
        return "";
    return year < 0 ? `公元前${Math.abs(year)}` : String(year);
}
/**
 * 卡片公历生卒年：`1950–2020` / `1985–` / `–2010` / 仅已故无年份时 `歿`，否则空串。
 */
function formatLifespan(person) {
    if (!person)
        return "";
    const birth = formatYear(person.birthYear);
    const death = formatYear(person.deathYear);
    if (birth && death)
        return `${birth}–${death}`;
    if (birth)
        return `${birth}–`;
    if (death)
        return `–${death}`;
    if (person.isLiving === false)
        return "歿";
    return "";
}
