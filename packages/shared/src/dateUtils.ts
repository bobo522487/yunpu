import type {
  CalendarDatePoint,
  CalendarType,
  DatePrecision,
  DateQualifier,
  DateTimeValue,
  GenealogyDate,
  LunarParts,
} from "./schemas/core-types.ts";

export interface GregorianDateParts {
  year: number;
  month?: number | null;
  day?: number | null;
}

export const GENEALOGY_YEAR_MIN = -5000;
export const GENEALOGY_YEAR_MAX = 9999;

export interface ExtractYearBounds {
  min?: number;
  max?: number;
}

export interface ExtractGregorianYearOptions extends ExtractYearBounds {
  includePhrase?: boolean;
}

const ISO_DATE_RE = /^(-?\d{1,4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const PHRASE_FOUR_DIGIT_YEAR_RE = /(?<!\d)(-?\d{4})(?!\d)/;

/** 校验年份是否处于谱系合法整数年份区间（默认 -5000..9999）。 */
export function isValidGenealogyYear(
  year: number,
  bounds?: ExtractYearBounds,
): boolean {
  const min = bounds?.min ?? GENEALOGY_YEAR_MIN;
  const max = bounds?.max ?? GENEALOGY_YEAR_MAX;
  return Number.isInteger(year) && year >= min && year <= max;
}

/** 解析公历坐标字符串（YYYY / YYYY-MM / YYYY-MM-DD / -YYYY）。 */
export function parseGregorianIsoDate(
  iso: string | null | undefined,
): GregorianDateParts | null {
  if (!iso || typeof iso !== "string") return null;
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  if (!isValidGenealogyYear(year)) return null;
  const month = match[2] ? Number(match[2]) : null;
  const day = match[3] ? Number(match[3]) : null;
  if (month !== null && (month < 1 || month > 12)) return null;
  if (day !== null && (day < 1 || day > 31)) return null;
  return {
    year,
    ...(month !== null ? { month } : {}),
    ...(day !== null ? { day } : {}),
  };
}

/** 将公历年月日格式化为标准坐标串（YYYY / YYYY-MM / YYYY-MM-DD / -YYYY）。 */
export function formatGregorianIsoDate(
  year: number,
  month?: number | null,
  day?: number | null,
  precision?: DatePrecision,
): string {
  const safeYear = Math.trunc(year);
  const yearStr =
    safeYear < 0
      ? `-${String(Math.abs(safeYear)).padStart(4, "0")}`
      : String(safeYear).padStart(4, "0");
  const effectivePrecision =
    precision ??
    (day != null && month != null ? "day" : month != null ? "month" : "year");
  if (effectivePrecision === "year" || month == null) return yearStr;
  const monthStr = String(Math.trunc(month)).padStart(2, "0");
  if (effectivePrecision === "month" || day == null) {
    return `${yearStr}-${monthStr}`;
  }
  const dayStr = String(Math.trunc(day)).padStart(2, "0");
  return `${yearStr}-${monthStr}-${dayStr}`;
}

/** 从自然语言短语或文本中提取首个独立 4 位公历年份（默认范围 -5000..9999）。 */
export function extractYearFromPhrase(
  text: string | null | undefined,
  bounds?: ExtractYearBounds,
): number | null {
  if (!text || typeof text !== "string") return null;
  const match = PHRASE_FOUR_DIGIT_YEAR_RE.exec(text.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  return isValidGenealogyYear(year, bounds) ? year : null;
}

/**
 * 从 v2（或兼容 v1）结构化日期中提取公历年份；
 * 默认不解析 phrase（保持展示层原文语义），可按需传入 `{ includePhrase: true }`。
 */
export function extractGregorianYearFromDate(
  value: unknown,
  options?: ExtractGregorianYearOptions,
): number | null {
  const v2 = coerceGenealogyDateToV2(value);
  if (!v2) return null;
  if (v2.kind === "date") {
    const parsed = parseGregorianIsoDate(v2.date);
    if (parsed) {
      return isValidGenealogyYear(parsed.year, options) ? parsed.year : null;
    }
    if (v2.calendar === "lunar") {
      return isValidGenealogyYear(v2.lunar.year, options)
        ? v2.lunar.year
        : null;
    }
    return null;
  }
  if (v2.kind === "range") {
    const startParsed = parseGregorianIsoDate(v2.start.date);
    if (startParsed) {
      return isValidGenealogyYear(startParsed.year, options)
        ? startParsed.year
        : null;
    }
    if (v2.start.calendar === "lunar") {
      return isValidGenealogyYear(v2.start.lunar.year, options)
        ? v2.start.lunar.year
        : null;
    }
    return null;
  }
  if (v2.kind === "phrase" && options?.includePhrase) {
    return extractYearFromPhrase(v2.phrase, options);
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeQualifier(value: unknown): DateQualifier {
  if (
    value === "exact" ||
    value === "about" ||
    value === "before" ||
    value === "after"
  ) {
    return value;
  }
  return "exact";
}

function normalizePrecision(
  value: unknown,
  hasMonth: boolean,
  hasDay: boolean,
): DatePrecision {
  if (value === "year" || value === "month" || value === "day") return value;
  if (hasDay && hasMonth) return "day";
  if (hasMonth) return "month";
  return "year";
}

function normalizeCalendarHint(value: unknown): CalendarType | null {
  if (value === "gregorian") return "gregorian";
  if (
    value === "lunar" ||
    value === "chinese_lunisolar" ||
    value === "regnal" ||
    value === "sexagenary"
  ) {
    return "lunar";
  }
  return null;
}

function normalizeTime(value: unknown): DateTimeValue | undefined {
  const rec = asRecord(value);
  if (!rec) return undefined;
  if (rec.type === "traditional_hour" && typeof rec.branch === "string") {
    return rec as DateTimeValue;
  }
  if (
    rec.type === "clock" &&
    typeof rec.hour === "number" &&
    typeof rec.minute === "number"
  ) {
    return rec as DateTimeValue;
  }
  return undefined;
}

function coerceLegacyPointToV2(raw: unknown): CalendarDatePoint | null {
  const rec = asRecord(raw);
  if (!rec) return null;

  // Already v2 point
  if (rec.calendar === "gregorian" && typeof rec.date === "string") {
    const parsed = parseGregorianIsoDate(rec.date);
    if (!parsed) return null;
    return {
      calendar: "gregorian",
      precision: normalizePrecision(
        rec.precision,
        parsed.month != null,
        parsed.day != null,
      ),
      date: formatGregorianIsoDate(
        parsed.year,
        parsed.month,
        parsed.day,
        rec.precision as DatePrecision | undefined,
      ),
    };
  }
  if (rec.calendar === "lunar" && asRecord(rec.lunar)) {
    const lunar = asRecord(rec.lunar)!;
    const year = Number(lunar.year);
    if (!Number.isInteger(year)) return null;
    const month = typeof lunar.month === "number" ? lunar.month : undefined;
    const day = typeof lunar.day === "number" ? lunar.day : undefined;
    const parts: LunarParts = {
      year,
      ...(month != null ? { month } : {}),
      ...(lunar.isLeapMonth ? { isLeapMonth: true } : {}),
      ...(day != null ? { day } : {}),
    };
    return {
      calendar: "lunar",
      precision: normalizePrecision(rec.precision, month != null, day != null),
      ...(typeof rec.date === "string" && parseGregorianIsoDate(rec.date)
        ? { date: rec.date }
        : {}),
      lunar: parts,
    };
  }

  // Legacy v1 point
  const parts = asRecord(rec.parts);
  if (!parts) return null;
  if (rec.calendar === "gregorian") {
    const year = Number(parts.year);
    if (!Number.isInteger(year)) return null;
    const month = typeof parts.month === "number" ? parts.month : null;
    const day = typeof parts.day === "number" ? parts.day : null;
    const precision = normalizePrecision(
      rec.precision,
      month != null,
      day != null,
    );
    return {
      calendar: "gregorian",
      precision,
      date: formatGregorianIsoDate(year, month, day, precision),
    };
  }
  if (rec.calendar === "chinese_lunisolar") {
    const year = Number(parts.year);
    if (!Number.isInteger(year)) return null;
    const month = typeof parts.month === "number" ? parts.month : undefined;
    const day = typeof parts.day === "number" ? parts.day : undefined;
    const precision = normalizePrecision(
      rec.precision,
      month != null,
      day != null,
    );
    return {
      calendar: "lunar",
      precision,
      lunar: {
        year,
        ...(month != null ? { month } : {}),
        ...(parts.isLeapMonth ? { isLeapMonth: true } : {}),
        ...(day != null ? { day } : {}),
      },
    };
  }
  return null;
}

/**
 * 过渡期读路径双版本兜底（ADR-0149）：
 * 将 v1（gregorian/chinese_lunisolar/regnal/sexagenary）或 v2 JSON 无损规整为 v2 GenealogyDate。
 */
export function coerceGenealogyDateToV2(raw: unknown): GenealogyDate | null {
  const rec = asRecord(raw);
  if (!rec) return null;

  const time = normalizeTime(rec.time);

  // Already v2
  if (rec.schemaVersion === 2) {
    if (rec.kind === "phrase") {
      const phrase = typeof rec.phrase === "string" ? rec.phrase.trim() : "";
      if (!phrase) return null;
      const hint = normalizeCalendarHint(rec.calendarHint);
      return {
        schemaVersion: 2,
        kind: "phrase",
        phrase,
        ...(hint ? { calendarHint: hint } : {}),
        ...(time ? { time } : {}),
      };
    }
    if (rec.kind === "range") {
      const start = coerceLegacyPointToV2(rec.start);
      if (!start) return null;
      const hasExplicitEnd = rec.end !== undefined && rec.end !== null;
      const end = hasExplicitEnd ? coerceLegacyPointToV2(rec.end) : null;
      if (hasExplicitEnd && !end) return null;
      const phrase =
        typeof rec.phrase === "string" && rec.phrase.trim()
          ? rec.phrase.trim()
          : undefined;
      return {
        schemaVersion: 2,
        kind: "range",
        start,
        end,
        ...(phrase ? { phrase } : {}),
        ...(time ? { time } : {}),
      };
    }
    if (rec.kind === "date") {
      const phrase =
        typeof rec.phrase === "string" && rec.phrase.trim()
          ? rec.phrase.trim()
          : undefined;
      if (rec.calendar === "gregorian" && typeof rec.date === "string") {
        const parsed = parseGregorianIsoDate(rec.date);
        if (!parsed) return null;
        const precision = normalizePrecision(
          rec.precision,
          parsed.month != null,
          parsed.day != null,
        );
        return {
          schemaVersion: 2,
          kind: "date",
          calendar: "gregorian",
          qualifier: normalizeQualifier(rec.qualifier),
          precision,
          date: formatGregorianIsoDate(
            parsed.year,
            parsed.month,
            parsed.day,
            precision,
          ),
          ...(phrase ? { phrase } : {}),
          ...(time ? { time } : {}),
        };
      }
      if (rec.calendar === "lunar") {
        const lunar = asRecord(rec.lunar);
        if (!lunar || !Number.isInteger(Number(lunar.year))) return null;
        const year = Number(lunar.year);
        const month = typeof lunar.month === "number" ? lunar.month : undefined;
        const day = typeof lunar.day === "number" ? lunar.day : undefined;
        const precision = normalizePrecision(
          rec.precision,
          month != null,
          day != null,
        );
        const parsedDate =
          typeof rec.date === "string" ? parseGregorianIsoDate(rec.date) : null;
        return {
          schemaVersion: 2,
          kind: "date",
          calendar: "lunar",
          qualifier: normalizeQualifier(rec.qualifier),
          precision,
          ...(parsedDate
            ? {
                date: formatGregorianIsoDate(
                  parsedDate.year,
                  parsedDate.month,
                  parsedDate.day,
                ),
              }
            : {}),
          lunar: {
            year,
            ...(month != null ? { month } : {}),
            ...(lunar.isLeapMonth ? { isLeapMonth: true } : {}),
            ...(day != null ? { day } : {}),
          },
          ...(phrase ? { phrase } : {}),
          ...(time ? { time } : {}),
        };
      }
    }
    return null;
  }

  // Legacy v1 coercion
  const originalText =
    typeof rec.originalText === "string" && rec.originalText.trim()
      ? rec.originalText.trim()
      : undefined;

  if (rec.kind === "phrase") {
    if (!originalText) return null;
    const hint = normalizeCalendarHint(rec.calendarHint);
    return {
      schemaVersion: 2,
      kind: "phrase",
      phrase: originalText,
      ...(hint ? { calendarHint: hint } : {}),
      ...(time ? { time } : {}),
    };
  }

  if (rec.kind === "range") {
    const start = coerceLegacyPointToV2(rec.start);
    const hasExplicitEnd = rec.end !== undefined && rec.end !== null;
    const end = hasExplicitEnd ? coerceLegacyPointToV2(rec.end) : null;
    if (start && (!hasExplicitEnd || end)) {
      return {
        schemaVersion: 2,
        kind: "range",
        start,
        end,
        ...(originalText ? { phrase: originalText } : {}),
        ...(time ? { time } : {}),
      };
    }
    if (originalText) {
      return {
        schemaVersion: 2,
        kind: "phrase",
        phrase: originalText,
        ...(time ? { time } : {}),
      };
    }
    return null;
  }

  if (rec.kind === "date") {
    const parts = asRecord(rec.parts);
    const normalized = asRecord(rec.normalized);
    const normStart =
      typeof normalized?.start === "string"
        ? parseGregorianIsoDate(normalized.start)
        : null;
    const normIso = normStart
      ? formatGregorianIsoDate(normStart.year, normStart.month, normStart.day)
      : undefined;

    if (rec.calendar === "gregorian" && parts) {
      const year = Number(parts.year);
      if (!Number.isInteger(year)) return null;
      const month = typeof parts.month === "number" ? parts.month : null;
      const day = typeof parts.day === "number" ? parts.day : null;
      const precision = normalizePrecision(
        rec.precision,
        month != null,
        day != null,
      );
      return {
        schemaVersion: 2,
        kind: "date",
        calendar: "gregorian",
        qualifier: normalizeQualifier(rec.qualifier),
        precision,
        date: formatGregorianIsoDate(year, month, day, precision),
        ...(originalText ? { phrase: originalText } : {}),
        ...(time ? { time } : {}),
      };
    }

    if (rec.calendar === "chinese_lunisolar" && parts) {
      const year = Number(parts.year);
      if (!Number.isInteger(year)) return null;
      const month = typeof parts.month === "number" ? parts.month : undefined;
      const day = typeof parts.day === "number" ? parts.day : undefined;
      const precision = normalizePrecision(
        rec.precision,
        month != null,
        day != null,
      );
      return {
        schemaVersion: 2,
        kind: "date",
        calendar: "lunar",
        qualifier: normalizeQualifier(rec.qualifier),
        precision,
        ...(normIso ? { date: normIso } : {}),
        lunar: {
          year,
          ...(month != null ? { month } : {}),
          ...(parts.isLeapMonth ? { isLeapMonth: true } : {}),
          ...(day != null ? { day } : {}),
        },
        ...(originalText ? { phrase: originalText } : {}),
        ...(time ? { time } : {}),
      };
    }

    if (rec.calendar === "regnal" && parts) {
      const eraName =
        typeof parts.eraName === "string" ? parts.eraName.trim() : "";
      const yearInEra = Number(parts.yearInEra);
      const month = typeof parts.month === "number" ? parts.month : undefined;
      const day = typeof parts.day === "number" ? parts.day : undefined;
      const fallbackPhrase =
        originalText ||
        (eraName && Number.isInteger(yearInEra)
          ? `${eraName}${yearInEra}年${month ? `${parts.isLeapMonth ? "闰" : ""}${month}月` : ""}${day ? `${day}日` : ""}`
          : "");
      if (normStart && normIso) {
        const precision = normalizePrecision(
          rec.precision,
          month != null,
          day != null,
        );
        return {
          schemaVersion: 2,
          kind: "date",
          calendar: "lunar",
          qualifier: normalizeQualifier(rec.qualifier),
          precision,
          date: normIso,
          lunar: {
            year: normStart.year,
            ...(month != null ? { month } : {}),
            ...(parts.isLeapMonth ? { isLeapMonth: true } : {}),
            ...(day != null ? { day } : {}),
          },
          ...(fallbackPhrase ? { phrase: fallbackPhrase } : {}),
          ...(time ? { time } : {}),
        };
      }
      if (fallbackPhrase) {
        return {
          schemaVersion: 2,
          kind: "phrase",
          phrase: fallbackPhrase,
          calendarHint: "lunar",
          ...(time ? { time } : {}),
        };
      }
      return null;
    }

    if (rec.calendar === "sexagenary" && parts) {
      const cycleYear =
        typeof parts.cycleYear === "string" ? parts.cycleYear.trim() : "";
      const phrase = originalText || (cycleYear ? `${cycleYear}年` : "");
      if (!phrase) return null;
      return {
        schemaVersion: 2,
        kind: "phrase",
        phrase,
        calendarHint: "lunar",
        ...(time ? { time } : {}),
      };
    }
  }

  return null;
}
