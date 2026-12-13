import {
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  TRADITIONAL_BRANCHES,
  computeRegnalGregorianYear,
  getGanzhiForLunarYear,
  gregorianToLunarParts,
  lunarToGregorianParts,
  normalizeDatePoint,
  resolveEraForRegnalParts,
} from './calendar-adapter';
import type {
  CalendarDatePoint,
  DatePrecision,
  DateTimeValue,
  GenealogyDate,
  GregorianParts,
  LunarParts,
  RegnalParts,
  SexagenaryParts,
} from '@yunpu/shared';

const CHINESE_NUM_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const CHINESE_YEAR_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export interface FormatGenealogyDateOptions {
  /** 是否保留时辰/时刻后缀（默认 true；行传脱敏场景传 false）。 */
  includeTime?: boolean;
  /** 展示风格：'standard'（默认，按 1949-10-01 分界规范输出）或 'native'（原始历法格式）。 */
  style?: 'standard' | 'native';
}

/** 判断公历日期是否在 1949-10-01（含）之后。 */
function isOnOrAfterModernCutoff(
  year: number,
  month?: number | null,
  day?: number | null,
): boolean {
  if (year > 1949) return true;
  if (year < 1949) return false;
  const m = month ?? 1;
  if (m > 10) return true;
  if (m < 10) return false;
  return (day ?? 1) >= 1;
}

function parseIsoYmd(iso?: string | null): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const match = /^(-?\d+)-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/** 将公元年份转为中文数字写法（如 2021 -> 二〇二一，-221 -> 公元前二二一）。 */
export function toChineseYearDigits(year: number): string {
  if (!Number.isInteger(year)) return String(year);
  const absStr = String(Math.abs(year))
    .split('')
    .map((ch) => CHINESE_YEAR_DIGITS[Number(ch)] ?? ch)
    .join('');
  return year < 0 ? `公元前${absStr}` : absStr;
}

export function toTraditionalEraYearLabel(yearInEra: number): string {
  if (!Number.isInteger(yearInEra) || yearInEra <= 0) return String(yearInEra);
  if (yearInEra === 1) return '元';
  if (yearInEra < 10) return CHINESE_NUM_DIGITS[yearInEra];
  if (yearInEra === 10) return '十';
  if (yearInEra < 20) return `十${CHINESE_NUM_DIGITS[yearInEra % 10]}`;
  if (yearInEra < 100) {
    const tens = Math.floor(yearInEra / 10);
    const ones = yearInEra % 10;
    return `${CHINESE_NUM_DIGITS[tens]}十${ones > 0 ? CHINESE_NUM_DIGITS[ones] : ''}`;
  }
  return String(yearInEra);
}

export function formatLunarMonthLabel(
  month?: number | null,
  isLeapMonth?: boolean,
): string {
  if (!month) return '';
  const base = LUNAR_MONTH_LABELS[month] || `${month}月`;
  return isLeapMonth ? `闰${base}` : base;
}

export function formatLunarDayLabel(day?: number | null): string {
  if (!day) return '';
  const base = LUNAR_DAY_LABELS[day - 1];
  return base ? `${base}日` : `${day}日`;
}

/** 括号内农历日名（不带尾“日”字，如 初四、十三、十六、廿三、三十）。 */
function formatLunarDayNoSuffix(day?: number | null): string {
  if (!day) return '';
  return LUNAR_DAY_LABELS[day - 1] ?? String(day);
}

/** 括号内农历干支纪年（不带尾“日”字，如 丁巳年正月初四、癸未年二月、己丑年）。 */
function formatLunarParenthetical(
  parts: LunarParts,
  precision: DatePrecision,
): string {
  const ganzhi = parts.year > 0 ? getGanzhiForLunarYear(parts.year)?.cycleYear ?? '' : '';
  const yearLabel = ganzhi ? `${ganzhi}年` : `${toChineseYearDigits(parts.year)}年`;
  if (precision === 'year' || !parts.month) return yearLabel;
  const monthLabel = formatLunarMonthLabel(parts.month, parts.isLeapMonth);
  if (precision === 'month' || !parts.day) return `${yearLabel}${monthLabel}`;
  const dayLabel = formatLunarDayNoSuffix(parts.day);
  return `${yearLabel}${monthLabel}${dayLabel}`;
}

/** 括号内年号纪年（传统农历年号不带尾“日”字，如 康熙二十八年八月十三、乾隆三十七年）。 */
function formatRegnalParenthetical(
  parts: RegnalParts,
  precision: DatePrecision,
): string {
  const eraDisplay = parts.eraName.trim() || '未知年号';
  const yearLabel = `${eraDisplay}${toTraditionalEraYearLabel(parts.yearInEra)}年`;
  if (precision === 'year' || !parts.month) return yearLabel;
  if (parts.eraId === 'minguo' && !parts.isLeapMonth) {
    if (precision === 'month' || !parts.day) {
      return `${yearLabel}${parts.month}月`;
    }
    return `${yearLabel}${parts.month}月${parts.day}日`;
  }
  const monthLabel = formatLunarMonthLabel(parts.month, parts.isLeapMonth);
  if (precision === 'month' || !parts.day) return `${yearLabel}${monthLabel}`;
  const dayLabel = formatLunarDayNoSuffix(parts.day);
  return `${yearLabel}${monthLabel}${dayLabel}`;
}

export function formatDateTimeValue(time?: DateTimeValue | null): string {
  if (!time) return '';
  if (time.type === 'traditional_hour') {
    const found = TRADITIONAL_BRANCHES.find((b) => b.branch === time.branch);
    const base = found ? found.label : `${time.branch}时`;
    if (time.subPeriod === 'early') return `${base}初`;
    if (time.subPeriod === 'late') return `${base}正`;
    return base;
  }
  if (time.minute > 0) {
    return `${time.hour}时${String(time.minute).padStart(2, '0')}分`;
  }
  return `${time.hour}时`;
}

export function formatGregorianPoint(
  parts: GregorianParts,
  precision: DatePrecision,
): string {
  const yearText =
    parts.year < 0 ? `公元前${Math.abs(parts.year)}年` : `${parts.year}年`;
  if (precision === 'year' || !parts.month) return yearText;
  if (precision === 'month' || !parts.day) return `${yearText}${parts.month}月`;
  return `${yearText}${parts.month}月${parts.day}日`;
}

export function formatLunarPoint(
  parts: LunarParts,
  precision: DatePrecision,
  options?: { includeGanzhi?: boolean },
): string {
  const chineseYear = toChineseYearDigits(parts.year);
  const ganzhi =
    options?.includeGanzhi && parts.year > 0
      ? getGanzhiForLunarYear(parts.year)?.cycleYear ?? ''
      : '';
  const yearLabel = `${chineseYear}${ganzhi}年`;
  if (precision === 'year' || !parts.month) return yearLabel;
  const monthLabel = formatLunarMonthLabel(parts.month, parts.isLeapMonth);
  if (precision === 'month' || !parts.day) return `${yearLabel}${monthLabel}`;
  const dayLabel = formatLunarDayLabel(parts.day);
  return `${yearLabel}${monthLabel}${dayLabel}`;
}

export function formatRegnalPoint(
  parts: RegnalParts,
  precision: DatePrecision,
): string {
  const eraDisplay = parts.eraName.trim() || '未知年号';
  const yearLabel = `${eraDisplay}${toTraditionalEraYearLabel(parts.yearInEra)}年`;
  if (precision === 'year' || !parts.month) return yearLabel;
  if (parts.eraId === 'minguo' && !parts.isLeapMonth) {
    if (precision === 'month' || !parts.day) {
      return `${yearLabel}${parts.month}月`;
    }
    return `${yearLabel}${parts.month}月${parts.day}日`;
  }
  const monthLabel = formatLunarMonthLabel(parts.month, parts.isLeapMonth);
  if (precision === 'month' || !parts.day) return `${yearLabel}${monthLabel}`;
  const dayLabel = formatLunarDayLabel(parts.day);
  return `${yearLabel}${monthLabel}${dayLabel}`;
}

export function formatSexagenaryPoint(parts: SexagenaryParts): string {
  return `${parts.cycleYear}年`;
}

function formatStandardDatePoint(
  point: CalendarDatePoint,
  options?: { includeGanzhi?: boolean },
): string {
  switch (point.calendar) {
    case 'gregorian': {
      const { parts, precision } = point;
      const primary = formatGregorianPoint(parts, precision);
      if (isOnOrAfterModernCutoff(parts.year, parts.month, parts.day)) {
        return primary;
      }
      // 1949-10-01 之前仅在精确到日时附加括号农历干支，不虚构月日
      if (precision === 'day' && parts.month && parts.day && parts.year >= 1) {
        const lunar = gregorianToLunarParts(parts);
        if (lunar && lunar.year > 0) {
          return `${primary}（${formatLunarParenthetical(lunar, 'day')}）`;
        }
      }
      return primary;
    }

    case 'chinese_lunisolar': {
      const { parts, precision } = point;
      if (precision === 'day' && parts.month && parts.day) {
        const solar = lunarToGregorianParts(parts);
        if (!solar) {
          return formatLunarPoint(parts, precision, options);
        }
        const primary = formatGregorianPoint(solar, 'day');
        if (isOnOrAfterModernCutoff(solar.year, solar.month, solar.day)) {
          return primary;
        }
        return `${primary}（${formatLunarParenthetical(parts, 'day')}）`;
      }
      if (precision === 'month' && parts.month) {
        const norm = normalizeDatePoint(point);
        const startYmd = parseIsoYmd(norm.start);
        if (!startYmd) {
          return formatLunarPoint(parts, precision, options);
        }
        if (isOnOrAfterModernCutoff(startYmd.year, startYmd.month, startYmd.day)) {
          return `${startYmd.year}年${startYmd.month}月`;
        }
        return `${startYmd.year}年（${formatLunarParenthetical(parts, 'month')}）`;
      }
      // precision === 'year'
      if (parts.year >= 1950) {
        return `${parts.year}年`;
      }
      if (parts.year >= 1) {
        return `${parts.year}年（${formatLunarParenthetical(parts, 'year')}）`;
      }
      return formatLunarPoint(parts, precision, options);
    }

    case 'regnal': {
      const { parts, precision } = point;
      const era = resolveEraForRegnalParts(parts);
      if (!era || era.conversionStatus === 'unverified') {
        return formatRegnalPoint(parts, precision);
      }
      const mappedYear = computeRegnalGregorianYear(era, parts.yearInEra);
      const regnalParen = formatRegnalParenthetical(parts, precision);

      if (era.id === 'minguo') {
        const gregParts: GregorianParts = {
          year: mappedYear,
          month: parts.month,
          day: parts.day,
        };
        const primary = formatGregorianPoint(gregParts, precision);
        if (isOnOrAfterModernCutoff(mappedYear, parts.month, parts.day)) {
          return primary;
        }
        return `${primary}（${regnalParen}）`;
      }

      if (precision === 'day' && parts.month && parts.day) {
        const solar = lunarToGregorianParts({
          year: mappedYear,
          month: parts.month,
          isLeapMonth: parts.isLeapMonth,
          day: parts.day,
        });
        if (!solar) {
          return formatRegnalPoint(parts, precision);
        }
        const primary = formatGregorianPoint(solar, 'day');
        if (isOnOrAfterModernCutoff(solar.year, solar.month, solar.day)) {
          return primary;
        }
        return `${primary}（${regnalParen}）`;
      }

      if (precision === 'month' && parts.month) {
        const norm = normalizeDatePoint(point);
        const startYmd = parseIsoYmd(norm.start);
        const primaryYear = startYmd?.year ?? mappedYear;
        if (startYmd && isOnOrAfterModernCutoff(startYmd.year, startYmd.month, startYmd.day)) {
          return `${startYmd.year}年${startYmd.month}月`;
        }
        return `${primaryYear}年（${regnalParen}）`;
      }

      if (mappedYear >= 1950) {
        return `${mappedYear}年`;
      }
      return `${mappedYear}年（${regnalParen}）`;
    }

    case 'sexagenary':
      return formatSexagenaryPoint(point.parts);
  }
}

export function formatCalendarDatePoint(
  point: CalendarDatePoint,
  options?: { includeGanzhi?: boolean; style?: 'standard' | 'native' },
): string {
  if (options?.style === 'native') {
    switch (point.calendar) {
      case 'gregorian':
        return formatGregorianPoint(point.parts, point.precision);
      case 'chinese_lunisolar':
        return formatLunarPoint(point.parts, point.precision, options);
      case 'regnal':
        return formatRegnalPoint(point.parts, point.precision);
      case 'sexagenary':
        return formatSexagenaryPoint(point.parts);
    }
  }
  return formatStandardDatePoint(point, options);
}

export function hasLunarGanzhiFlag(
  value: GenealogyDate | null | undefined,
): boolean {
  if (!value || value.kind !== 'date' || value.calendar !== 'chinese_lunisolar') {
    return false;
  }
  if (value.originalText === 'ganzhi') return true;
  const parts = value.parts as LunarParts;
  if (value.originalText && parts.year > 0) {
    const cycle = getGanzhiForLunarYear(parts.year)?.cycleYear;
    if (cycle && value.originalText.includes(cycle)) return true;
  }
  return false;
}

export function formatGenealogyDate(
  value: GenealogyDate | null | undefined,
  options?: FormatGenealogyDateOptions,
): string {
  if (!value) return '';

  const includeTime = options?.includeTime ?? true;
  const style = options?.style ?? 'standard';
  const timeText = includeTime ? formatDateTimeValue(value.time) : '';

  if (value.kind === 'phrase') {
    const base = value.originalText.trim();
    if (!base) return '';
    return timeText ? `${base}${timeText}` : base;
  }

  if (value.kind === 'range') {
    const startText = formatCalendarDatePoint(value.start, { style });
    const endText = formatCalendarDatePoint(value.end, { style });
    const rangeText = `${startText}至${endText}`;
    return timeText ? `${rangeText}${timeText}` : rangeText;
  }

  const includeGanzhi = hasLunarGanzhiFlag(value);

  const point: CalendarDatePoint =
    value.calendar === 'gregorian'
      ? {
          calendar: 'gregorian',
          precision: value.precision,
          parts: value.parts as GregorianParts,
        }
      : value.calendar === 'chinese_lunisolar'
        ? {
            calendar: 'chinese_lunisolar',
            precision: value.precision,
            parts: value.parts as LunarParts,
          }
        : value.calendar === 'regnal'
          ? {
              calendar: 'regnal',
              precision: value.precision,
              parts: value.parts as RegnalParts,
            }
          : {
              calendar: 'sexagenary',
              precision: 'year',
              parts: value.parts as SexagenaryParts,
            };

  let core = formatCalendarDatePoint(point, { includeGanzhi, style });

  if (value.qualifier === 'about') {
    core = `约${core}`;
  } else if (value.qualifier === 'before') {
    core = `${core}以前`;
  } else if (value.qualifier === 'after') {
    core = `${core}以后`;
  }

  if (timeText) {
    core = `${core}${timeText}`;
  }

  return core;
}
