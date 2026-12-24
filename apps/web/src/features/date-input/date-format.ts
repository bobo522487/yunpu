import {
  coerceGenealogyDateToV2,
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type DatePrecision,
  type DateTimeValue,
  type GenealogyDate,
  type GregorianDateParts,
  type LunarParts,
} from '@yunpu/shared';
import {
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  TRADITIONAL_BRANCHES,
  getGanzhiForLunarYear,
  gregorianToLunarParts,
} from './calendar-adapter';
import { REIGN_ERAS, type EraDefinition } from './era-data';

const CHINESE_NUM_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const CHINESE_YEAR_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export interface FormatGenealogyDateOptions {
  /** 是否保留时辰/时刻后缀（默认 true；传记脱敏场景传 false）。 */
  includeTime?: boolean;
  /** 展示风格：'standard'（默认，随录入历法展示）或 'three_era'（谱书古典覆写）。 */
  style?: 'standard' | 'native' | 'three_era';
}

/** 将公元年份转为中文数字写法（如 1985 -> 一九八五，-221 -> 公元前二二一）。 */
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

/** 传统农历日名（不带尾“日”字，如 初二、十五、三十）。 */
export function formatLunarDayNoSuffix(day?: number | null): string {
  if (!day) return '';
  return LUNAR_DAY_LABELS[day - 1] ?? String(day);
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
  const hh = String(time.hour).padStart(2, '0');
  const mm = String(time.minute).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatGregorianPoint(
  parts: GregorianDateParts,
  precision: DatePrecision,
): string {
  const yearText =
    parts.year < 0 ? `公元前${Math.abs(parts.year)}年` : `${parts.year}年`;
  if (precision === 'year' || !parts.month) return yearText;
  if (precision === 'month' || !parts.day) return `${yearText}${parts.month}月`;
  return `${yearText}${parts.month}月${parts.day}日`;
}

function shortenDynastyName(dynastyName: string): string {
  const clean = dynastyName.trim();
  if (clean.endsWith('朝') && clean.length >= 2) {
    return clean.slice(0, -1);
  }
  return clean;
}

/** 按公元年份反查 1911 年（含）及以前的帝号年号定义。 */
export function lookupImperialEraByGregorianYear(
  gregorianYear: number,
): { era: EraDefinition; yearInEra: number } | null {
  if (!Number.isInteger(gregorianYear) || gregorianYear > 1911) return null;

  let fallback: { era: EraDefinition; yearInEra: number } | null = null;
  for (const era of REIGN_ERAS) {
    if (era.dynastyId === 'republic') continue;
    const minY = Math.min(era.startYear, era.endYear);
    const maxY = Math.max(era.startYear, era.endYear);
    if (gregorianYear < minY || gregorianYear > maxY) continue;
    const yearInEra = gregorianYear - era.startYear + 1;
    if (yearInEra < 1 || yearInEra > era.maxYear) continue;
    if (era.conversionStatus === 'verified') {
      return { era, yearInEra };
    }
    if (!fallback) {
      fallback = { era, yearInEra };
    }
  }
  return fallback;
}

/**
 * 规范农历中文展示串（ADR-0149）：
 * - 1911 及以前有年号：`清乾隆十年（1745）乙丑八月十五辰时`
 * - 1912–1948 民国：`民国三十二年（1943）癸未五月初二子时`
 * - 1949 及以后当代：`一九八五年乙丑四月三十辰时`（无“农历”前缀，不按 10 月 1 日切割）
 */
export function formatCanonicalLunarPhrase(
  lunar: LunarParts,
  precision: DatePrecision,
  time?: DateTimeValue | null,
): string {
  const year = lunar.year;
  const ganzhi = year > 0 ? getGanzhiForLunarYear(year)?.cycleYear ?? '' : '';

  let yearHead: string;
  if (year >= 1949) {
    yearHead = `${toChineseYearDigits(year)}年${ganzhi}`;
  } else if (year >= 1912) {
    const minguoYear = year - 1911;
    yearHead = `民国${toTraditionalEraYearLabel(minguoYear)}年（${year}）${ganzhi}`;
  } else {
    const found = lookupImperialEraByGregorianYear(year);
    if (found) {
      const dynastyShort = shortenDynastyName(found.era.dynastyName);
      const eraName = found.era.eraName;
      const prefix =
        dynastyShort && !eraName.startsWith(dynastyShort)
          ? `${dynastyShort}${eraName}`
          : eraName;
      const yearNum = toTraditionalEraYearLabel(found.yearInEra);
      yearHead = `${prefix}${yearNum}年（${year}）${ganzhi}`;
    } else {
      yearHead = `${toChineseYearDigits(year)}年${ganzhi}`;
    }
  }

  let mdText = '';
  if (precision !== 'year' && lunar.month) {
    const mLabel = formatLunarMonthLabel(lunar.month, lunar.isLeapMonth);
    mdText =
      precision === 'month' || !lunar.day
        ? mLabel
        : `${mLabel}${formatLunarDayNoSuffix(lunar.day)}`;
  }

  const timeText = formatDateTimeValue(time);
  if (!timeText) return `${yearHead}${mdText}`;
  return time?.type === 'clock' ? `${yearHead}${mdText} ${timeText}` : `${yearHead}${mdText}${timeText}`;
}

export function formatCalendarDatePoint(
  point: CalendarDatePoint,
  options?: { style?: 'standard' | 'native' | 'three_era' },
): string {
  if (point.calendar === 'lunar') {
    return formatCanonicalLunarPhrase(point.lunar, point.precision);
  }
  const parsed = parseGregorianIsoDate(point.date);
  if (!parsed) return point.date;

  if (options?.style === 'three_era' && parsed.year <= 1948) {
    if (point.precision === 'day' && parsed.month && parsed.day && parsed.year >= 1) {
      const lunar = gregorianToLunarParts(parsed);
      if (lunar) return formatCanonicalLunarPhrase(lunar, 'day');
    }
    return formatCanonicalLunarPhrase(
      { year: parsed.year, month: parsed.month ?? undefined, day: parsed.day ?? undefined },
      point.precision,
    );
  }

  return formatGregorianPoint(parsed, point.precision);
}

export function formatGenealogyDate(
  rawValue: GenealogyDate | null | undefined,
  options?: FormatGenealogyDateOptions,
): string {
  if (!rawValue) return '';
  const value = coerceGenealogyDateToV2(rawValue);
  if (!value) return '';

  const includeTime = options?.includeTime ?? true;
  const style = options?.style ?? 'standard';
  const timeText = includeTime ? formatDateTimeValue(value.time) : '';

  if (value.kind === 'phrase') {
    const base = value.phrase.trim();
    if (!base) return '';
    if (!timeText) return base;
    return value.time?.type === 'clock' ? `${base} ${timeText}` : `${base}${timeText}`;
  }

  if (value.kind === 'range') {
    const startText = formatCalendarDatePoint(value.start, { style });
    const rangeText = value.end
      ? `${startText}-${formatCalendarDatePoint(value.end, { style })}`
      : `${startText}-至今`;
    if (!timeText) return rangeText;
    return value.time?.type === 'clock' ? `${rangeText} ${timeText}` : `${rangeText}${timeText}`;
  }

  let core: string;
  let alreadyHasTime = false;

  if (value.calendar === 'lunar') {
    const customPhrase = value.phrase?.trim();
    if (customPhrase && includeTime) {
      core = customPhrase;
      alreadyHasTime = Boolean(timeText && customPhrase.includes(timeText));
    } else if (customPhrase && !includeTime && value.time) {
      const fullTime = formatDateTimeValue(value.time);
      core =
        fullTime && customPhrase.endsWith(fullTime)
          ? customPhrase.slice(0, -fullTime.length).trim()
          : customPhrase;
      alreadyHasTime = true;
    } else {
      core = formatCanonicalLunarPhrase(
        value.lunar,
        value.precision,
        includeTime ? value.time : null,
      );
      alreadyHasTime = true;
    }
  } else {
    const customPhrase = value.phrase?.trim();
    if (customPhrase) {
      core = customPhrase;
      alreadyHasTime = Boolean(timeText && customPhrase.includes(timeText));
    } else {
      core = formatCalendarDatePoint(
        {
          calendar: 'gregorian',
          precision: value.precision,
          date: value.date,
        },
        { style },
      );
    }
  }

  if (value.qualifier === 'about') {
    core = `约${core}`;
  } else if (value.qualifier === 'before') {
    core = `${core}以前`;
  } else if (value.qualifier === 'after') {
    core = `${core}以后`;
  }

  if (timeText && !alreadyHasTime) {
    core = value.time?.type === 'clock' ? `${core} ${timeText}` : `${core}${timeText}`;
  }

  return core;
}
