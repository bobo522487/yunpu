import {
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  TRADITIONAL_BRANCHES,
  getGanzhiForLunarYear,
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

export function formatCalendarDatePoint(
  point: CalendarDatePoint,
  options?: { includeGanzhi?: boolean },
): string {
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
): string {
  if (!value) return '';

  const timeText = formatDateTimeValue(value.time);

  if (value.kind === 'phrase') {
    const base = value.originalText.trim();
    if (!base) return '';
    return timeText ? `${base}${timeText}` : base;
  }

  if (value.kind === 'range') {
    const startText = formatCalendarDatePoint(value.start);
    const endText = formatCalendarDatePoint(value.end);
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

  let core = formatCalendarDatePoint(point, { includeGanzhi });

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
