"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractDetailDateYear = extractDetailDateYear;
exports.formatDetailDateText = formatDetailDateText;
exports.formatDetailDateYear = formatDetailDateYear;
exports.formatDetailPlaceText = formatDetailPlaceText;
exports.getDetailDateSortKey = getDetailDateSortKey;
const ISO_DATE_RE = /^(-?\d{1,4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
function parseCoreIsoDate(iso) {
    if (!iso || typeof iso !== "string")
        return null;
    const match = ISO_DATE_RE.exec(iso.trim());
    if (!match)
        return null;
    const year = Number(match[1]);
    if (!Number.isFinite(year))
        return null;
    const month = match[2] ? Number(match[2]) : null;
    const day = match[3] ? Number(match[3]) : null;
    return { year, month, day };
}
function applyCoreQualifier(text, qualifier) {
    if (!text)
        return "";
    if (qualifier === "about")
        return `约${text}`;
    if (qualifier === "before")
        return `${text}以前`;
    if (qualifier === "after")
        return `${text}以后`;
    return text;
}
function formatCoreGregorianYmd(year, month, day, precision) {
    const yearText = year < 0 ? `公元前${-year}年` : `${year}年`;
    if (precision === "year" || month === null || month <= 0)
        return yearText;
    if (precision === "month" || day === null || day <= 0) {
        return `${yearText}${month}月`;
    }
    return `${yearText}${month}月${day}日`;
}
function formatSingleDatePoint(point) {
    var _a;
    var _b;
    if (!point)
        return "";
    // v2 优先：农历或带自定义原文时直接消费 phrase（与 Web / GEDCOM 三端同源）
    const phrase = String(point.phrase || "").trim();
    if (phrase) {
        return phrase;
    }
    // v2 gregorian
    if (point.calendar === "gregorian") {
        if (typeof point.date === "string" && point.date.trim()) {
            const parsed = parseCoreIsoDate(point.date);
            if (parsed) {
                const base = formatCoreGregorianYmd(parsed.year, parsed.month, parsed.day, point.precision);
                if (((_a = point.time) === null || _a === void 0 ? void 0 : _a.type) === "clock" &&
                    typeof point.time.hour === "number" &&
                    typeof point.time.minute === "number") {
                    const timeText = point.time.minute === 0
                        ? `${point.time.hour}时`
                        : `${point.time.hour}时${point.time.minute}分`;
                    return `${base}${timeText}`;
                }
                return base;
            }
        }
        // 兼容未迁移 v1 gregorian
        const parts = point.parts;
        if (parts) {
            const year = Number(parts.year);
            if (Number.isFinite(year)) {
                const month = parts.month != null ? Number(parts.month) : null;
                const day = parts.day != null ? Number(parts.day) : null;
                return formatCoreGregorianYmd(year, Number.isFinite(month) ? month : null, Number.isFinite(day) ? day : null, point.precision);
            }
        }
        return phrase;
    }
    // v2 lunar（无 phrase 时的回退）或兼容 v1 chinese_lunisolar
    if (point.calendar === "lunar" || point.calendar === "chinese_lunisolar") {
        const lunar = (_b = point.lunar) !== null && _b !== void 0 ? _b : point.parts;
        if (lunar) {
            const year = Number(lunar.year);
            if (Number.isFinite(year)) {
                const month = Number(lunar.month);
                const day = Number(lunar.day);
                return [
                    `${year}年`,
                    Number.isFinite(month) && month > 0
                        ? `${lunar.isLeapMonth ? "闰" : ""}${month}月`
                        : "",
                    Number.isFinite(day) && day > 0 ? `${day}日` : "",
                ].join("");
            }
        }
        return phrase;
    }
    // 过渡期兼容未迁移 v1 regnal / sexagenary
    const parts = point.parts;
    if (point.calendar === "regnal" && parts) {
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
    if (point.calendar === "sexagenary" && parts) {
        const cycleYear = String(parts.cycleYear || "").trim();
        return cycleYear ? `${cycleYear}年` : "";
    }
    return phrase || String(point.originalText || "").trim();
}
/** 结构化日期 → 公历年（v2 支持公历与带公历坐标的农历；v1 仅公历可信）。 */
function extractDetailDateYear(date) {
    if (!date)
        return null;
    if (date.kind === "date") {
        const parsed = parseCoreIsoDate(date.date);
        if (parsed)
            return parsed.year;
        if (date.calendar === "lunar" && date.lunar) {
            const y = Number(date.lunar.year);
            if (Number.isFinite(y))
                return y;
        }
        if (date.calendar === "gregorian" && date.parts) {
            const year = Number(date.parts.year);
            return Number.isFinite(year) ? year : null;
        }
        return null;
    }
    if (date.kind === "range" && date.start) {
        const parsed = parseCoreIsoDate(date.start.date);
        if (parsed)
            return parsed.year;
        if (date.start.calendar === "lunar" && date.start.lunar) {
            const y = Number(date.start.lunar.year);
            if (Number.isFinite(y))
                return y;
        }
        if (date.start.calendar === "gregorian" && date.start.parts) {
            const year = Number(date.start.parts.year);
            return Number.isFinite(year) ? year : null;
        }
    }
    return null;
}
/** 结构化日期 → 轻量展示文案（随录入历法：公历显公历、农历显 phrase 原文）。 */
function formatDetailDateText(date) {
    if (!date)
        return "";
    if (date.kind === "phrase") {
        return String(date.phrase || date.originalText || "").trim();
    }
    if (date.kind === "range") {
        const start = formatSingleDatePoint(date.start);
        const end = formatSingleDatePoint(date.end);
        if (start && end)
            return `${start}-${end}`;
        if (start && !date.end)
            return `${start}-至今`;
        return (start || end || String(date.phrase || date.originalText || "").trim());
    }
    const core = formatSingleDatePoint(date);
    return applyCoreQualifier(core, date.qualifier);
}
function formatSingleDatePointYear(point) {
    if (!point)
        return "";
    const parsed = parseCoreIsoDate(point.date);
    if (parsed) {
        return parsed.year < 0 ? `公元前${-parsed.year}` : String(parsed.year);
    }
    if (point.calendar === "lunar" && point.lunar) {
        const year = Number(point.lunar.year);
        if (Number.isFinite(year)) {
            return year < 0 ? `公元前${-year}` : String(year);
        }
    }
    const parts = point.parts;
    if (!parts)
        return String(point.phrase || "").trim();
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
    if (date.kind === "phrase") {
        return String(date.phrase || date.originalText || "").trim();
    }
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
/** 精确到日的可比较键；优先读 v2 `date` 公历坐标，仅知年份时回退 `年 × 10000`。 */
function getDetailDateSortKey(date) {
    var _a, _b;
    if (!date)
        return null;
    if (date.kind === "date") {
        const parsed = parseCoreIsoDate(date.date);
        if (parsed) {
            return (parsed.year * 10000 + ((_a = parsed.month) !== null && _a !== void 0 ? _a : 0) * 100 + ((_b = parsed.day) !== null && _b !== void 0 ? _b : 0));
        }
        if (date.calendar === "gregorian" && date.parts) {
            const year = Number(date.parts.year);
            if (!Number.isFinite(year))
                return null;
            const month = Number(date.parts.month);
            const day = Number(date.parts.day);
            const safeMonth = Number.isFinite(month) && month > 0 ? month : 0;
            const safeDay = Number.isFinite(day) && day > 0 ? day : 0;
            return year * 10000 + safeMonth * 100 + safeDay;
        }
    }
    const year = extractDetailDateYear(date);
    return year !== null ? year * 10000 : null;
}
