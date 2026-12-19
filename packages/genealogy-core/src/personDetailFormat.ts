import type {
  CoreDatePoint,
  CoreStructuredDate,
  CoreStructuredPlace,
} from "./personDetailTypes";

function formatSingleDatePoint(
  point: CoreDatePoint | null | undefined,
): string {
  if (!point || !point.parts) return "";
  const parts = point.parts;
  if (point.calendar === "gregorian") {
    const year = Number(parts.year);
    if (!Number.isFinite(year)) return "";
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
    if (!Number.isFinite(year)) return "";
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
    if (!era || !Number.isFinite(yearInEra)) return "";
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
export function extractDetailDateYear(
  date: CoreStructuredDate | null | undefined,
): number | null {
  if (!date) return null;
  if (date.kind === "date" && date.calendar === "gregorian") {
    const year = Number(date.parts?.year);
    return Number.isFinite(year) ? year : null;
  }
  if (date.kind === "range" && date.start?.calendar === "gregorian") {
    const year = Number(date.start.parts?.year);
    return Number.isFinite(year) ? year : null;
  }
  return null;
}

/** 结构化日期 → 轻量展示文案（单日 / 区间 / 语句式原样）。 */
export function formatDetailDateText(
  date: CoreStructuredDate | null | undefined,
): string {
  if (!date) return "";
  if (date.kind === "phrase") return String(date.originalText || "").trim();
  if (date.kind === "range") {
    const start = formatSingleDatePoint(date.start);
    const end = formatSingleDatePoint(date.end);
    if (start && end) return `${start}–${end}`;
    return start || end;
  }
  return formatSingleDatePoint(date);
}

function formatSingleDatePointYear(
  point: CoreDatePoint | null | undefined,
): string {
  if (!point || !point.parts) return "";
  const parts = point.parts;
  if (point.calendar === "gregorian") {
    const year = Number(parts.year);
    if (!Number.isFinite(year)) return "";
    return year < 0 ? `公元前${-year}` : String(year);
  }
  if (point.calendar === "chinese_lunisolar") {
    const year = Number(parts.year);
    return Number.isFinite(year) ? String(year) : "";
  }
  if (point.calendar === "regnal") {
    const era = String(parts.eraName || "").trim();
    const yearInEra = Number(parts.yearInEra);
    if (!era || !Number.isFinite(yearInEra)) return "";
    return `${era}${yearInEra}年`;
  }
  if (point.calendar === "sexagenary") {
    return String(parts.cycleYear || "").trim();
  }
  return "";
}

/** 结构化日期 → 紧凑年份文案（用于配偶婚离列与生卒年份列对齐）。 */
export function formatDetailDateYear(
  date: CoreStructuredDate | null | undefined,
): string {
  if (!date) return "";
  if (date.kind === "phrase") return String(date.originalText || "").trim();
  if (date.kind === "range") {
    return (
      formatSingleDatePointYear(date.start) ||
      formatSingleDatePointYear(date.end)
    );
  }
  return formatSingleDatePointYear(date);
}

/** 结构化地点 → 展示文案（行政区自上而下拼接，语句式原样）。 */
export function formatDetailPlaceText(
  place: CoreStructuredPlace | null | undefined,
): string {
  if (!place) return "";
  if (place.kind === "phrase") return String(place.originalText || "").trim();
  const segments = [place.country, place.province, place.city, place.district]
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  if (segments.length > 0) return segments.join("");
  return String(place.originalText || "").trim();
}

/** 精确到日的可比较键；仅知年份时回退 `年 × 10000`。 */
export function getDetailDateSortKey(
  date: CoreStructuredDate | null | undefined,
): number | null {
  const year = extractDetailDateYear(date);
  if (year === null) return null;
  if (date && date.kind === "date" && date.calendar === "gregorian") {
    const month = Number(date.parts?.month);
    const day = Number(date.parts?.day);
    const safeMonth = Number.isFinite(month) && month > 0 ? month : 0;
    const safeDay = Number.isFinite(day) && day > 0 ? day : 0;
    return year * 10000 + safeMonth * 100 + safeDay;
  }
  return year * 10000;
}
