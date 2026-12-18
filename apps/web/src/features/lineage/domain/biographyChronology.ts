import type {
  CalendarDatePoint,
  DatePrecision,
  DateTimeValue,
  GenealogyDate,
  GregorianParts,
  PersonEventDto,
} from '@yunpu/shared';
import {
  computeRegnalGregorianYear,
  getGanzhiForLunarYear,
  gregorianToLunarParts,
  lunarToGregorianParts,
  resolveEraForRegnalParts,
} from '../../date-input/calendar-adapter';
import {
  formatDateTimeValue,
  formatLunarDayLabel,
  formatLunarMonthLabel,
  toTraditionalEraYearLabel,
} from '../../date-input/date-format';
import { REIGN_ERAS, type EraDefinition } from '../../date-input/era-data';
import { formatGenealogyPlace } from '../../place-input';
import { extractGregorianYear } from '../utils/dateRange';

export type BiographyAgeConvention = 'virtual' | 'actual';

const CHINESE_ORDINALS = [
  '',
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
];

function toSmallChineseOrdinal(n: number): string {
  if (n >= 1 && n <= 10) return CHINESE_ORDINALS[n];
  return String(n);
}

/** 将朝代全称收口为行传简称（如「明朝」->「明」、「清朝」->「清」）。 */
function shortenDynastyName(dynastyName: string): string {
  const clean = dynastyName.trim();
  if (clean.endsWith('朝') && clean.length >= 2) {
    return clean.slice(0, -1);
  }
  return clean;
}

/** 按公历年份反查 1911 年（含）及以前的帝号年号定义。 */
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

function isModernPost1949(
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

function isRepublicBand(
  year: number,
  month?: number | null,
): boolean {
  if (year < 1912) return false;
  if (year > 1949) return false;
  if (year === 1949) {
    const m = month ?? 1;
    if (m >= 10) return false;
  }
  return true;
}

function formatYearTag(
  gregorianYear: number,
  month?: number | null,
  day?: number | null,
  explicitRegnal?: { eraName: string; yearInEra: number; eraId?: string },
): string {
  const ganzhi =
    gregorianYear > 0
      ? getGanzhiForLunarYear(gregorianYear)?.cycleYear ?? ''
      : '';

  // 段三：1949-10-01 及之后一律用公元 + 干支
  if (isModernPost1949(gregorianYear, month, day)) {
    const yearPart =
      gregorianYear < 0
        ? `公元前${Math.abs(gregorianYear)}年`
        : `公元${gregorianYear}年`;
    return ganzhi ? `${yearPart}（${ganzhi}）` : yearPart;
  }

  // 段二：1912-01-01 至 1949-09-30 用民国纪年 + 括注公元 + 干支
  if (isRepublicBand(gregorianYear, month)) {
    const minguoYear = gregorianYear - 1911;
    return `民国${toTraditionalEraYearLabel(minguoYear)}年（${gregorianYear}）${ganzhi}`;
  }

  // 段一：1911-12-31 及以前按「朝代＋帝号＋年次（公元）干支」
  if (explicitRegnal && explicitRegnal.eraId !== 'minguo') {
    const matched = REIGN_ERAS.find(
      (e) =>
        e.id === explicitRegnal.eraId || e.eraName === explicitRegnal.eraName,
    );
    const dynastyShort = matched ? shortenDynastyName(matched.dynastyName) : '';
    const eraName = explicitRegnal.eraName.trim();
    const prefix =
      dynastyShort && !eraName.startsWith(dynastyShort)
        ? `${dynastyShort}${eraName}`
        : eraName;
    const yearNum = toTraditionalEraYearLabel(explicitRegnal.yearInEra);
    return `${prefix}${yearNum}年（${gregorianYear}）${ganzhi}`;
  }

  const found = lookupImperialEraByGregorianYear(gregorianYear);
  if (found) {
    const dynastyShort = shortenDynastyName(found.era.dynastyName);
    const eraName = found.era.eraName;
    const prefix =
      dynastyShort && !eraName.startsWith(dynastyShort)
        ? `${dynastyShort}${eraName}`
        : eraName;
    const yearNum = toTraditionalEraYearLabel(found.yearInEra);
    return `${prefix}${yearNum}年（${gregorianYear}）${ganzhi}`;
  }

  const fallbackYear =
    gregorianYear < 0
      ? `公元前${Math.abs(gregorianYear)}年`
      : `公元${gregorianYear}年`;
  return ganzhi ? `${fallbackYear}（${ganzhi}）` : fallbackYear;
}

function extractPointAndTime(gd: GenealogyDate): {
  point: CalendarDatePoint | null;
  time: DateTimeValue | null | undefined;
  phraseText: string | null;
} {
  if (gd.kind === 'date') {
    const { calendar, precision, parts, time } = gd;
    if (calendar === 'gregorian') {
      return { point: { calendar, precision, parts }, time, phraseText: null };
    }
    if (calendar === 'chinese_lunisolar') {
      return { point: { calendar, precision, parts }, time, phraseText: null };
    }
    if (calendar === 'regnal') {
      return { point: { calendar, precision, parts }, time, phraseText: null };
    }
    return { point: { calendar, precision, parts }, time, phraseText: null };
  }
  if (gd.kind === 'range') {
    return { point: gd.start, time: gd.time, phraseText: null };
  }
  return {
    point: null,
    time: gd.time,
    phraseText: gd.originalText?.trim() || null,
  };
}

function formatMonthDayPart(
  point: CalendarDatePoint,
  gregorianYear: number,
  gMonth?: number | null,
  gDay?: number | null,
): { text: string; precision: DatePrecision } {
  const modern = isModernPost1949(gregorianYear, gMonth, gDay);
  const imperial = gregorianYear <= 1911;

  if (point.calendar === 'gregorian') {
    const { parts, precision } = point;
    if (precision === 'year' || !parts.month) {
      return { text: '', precision: 'year' };
    }
    if (imperial && precision === 'day' && parts.day && parts.year >= 1) {
      const lunar = gregorianToLunarParts(parts);
      if (lunar) {
        return {
          text: `${formatLunarMonthLabel(lunar.month, lunar.isLeapMonth)}${formatLunarDayLabel(lunar.day)}`,
          precision: 'day',
        };
      }
    }
    if (precision === 'month' || !parts.day) {
      return { text: `${parts.month}月`, precision: 'month' };
    }
    return { text: `${parts.month}月${parts.day}日`, precision: 'day' };
  }

  if (point.calendar === 'chinese_lunisolar') {
    const { parts, precision } = point;
    if (precision === 'year' || !parts.month) {
      return { text: '', precision: 'year' };
    }
    if (modern && precision === 'day' && parts.day) {
      const solar = lunarToGregorianParts(parts);
      if (solar?.month && solar?.day) {
        return { text: `${solar.month}月${solar.day}日`, precision: 'day' };
      }
    }
    const mLabel = formatLunarMonthLabel(parts.month, parts.isLeapMonth);
    if (precision === 'month' || !parts.day) {
      return { text: mLabel, precision: 'month' };
    }
    return {
      text: `${mLabel}${formatLunarDayLabel(parts.day)}`,
      precision: 'day',
    };
  }

  if (point.calendar === 'regnal') {
    const { parts, precision } = point;
    if (precision === 'year' || !parts.month) {
      return { text: '', precision: 'year' };
    }
    if (parts.eraId === 'minguo' && !parts.isLeapMonth) {
      if (precision === 'month' || !parts.day) {
        return { text: `${parts.month}月`, precision: 'month' };
      }
      return { text: `${parts.month}月${parts.day}日`, precision: 'day' };
    }
    const mLabel = formatLunarMonthLabel(parts.month, parts.isLeapMonth);
    if (precision === 'month' || !parts.day) {
      return { text: mLabel, precision: 'month' };
    }
    return {
      text: `${mLabel}${formatLunarDayLabel(parts.day)}`,
      precision: 'day',
    };
  }

  return { text: '', precision: 'year' };
}

function resolveGregorianPartsFromPoint(
  point: CalendarDatePoint,
): { year: number; month?: number | null; day?: number | null } | null {
  if (point.calendar === 'gregorian') {
    return {
      year: point.parts.year,
      month: point.parts.month ?? null,
      day: point.parts.day ?? null,
    };
  }
  if (point.calendar === 'chinese_lunisolar') {
    if (point.precision === 'day' && point.parts.month && point.parts.day) {
      const solar = lunarToGregorianParts(point.parts);
      if (solar) return solar;
    }
    return {
      year: point.parts.year,
      month: point.parts.month ?? null,
      day: point.parts.day ?? null,
    };
  }
  if (point.calendar === 'regnal') {
    const era = resolveEraForRegnalParts(point.parts);
    if (era) {
      const gYear = computeRegnalGregorianYear(era, point.parts.yearInEra);
      return {
        year: gYear,
        month: point.parts.month ?? null,
        day: point.parts.day ?? null,
      };
    }
  }
  return null;
}

export interface FormattedBiographyDate {
  /** 完整短语（时间在前，生/殁在后，已故缺级时含「月日时失考」「日时失考」）。 */
  phrase: string;
  /** 纯日期文本（不含生/殁与失考后缀）。 */
  dateText: string;
  /** 缺级失考后缀（如「，月日时失考」「，日时失考」或空字符串）。 */
  missingSuffix: string;
  precision: DatePrecision | null;
}

/**
 * 按 ADR-0120 三段纪年与缺级照直标规则格式化生/卒日期。
 * - 1911-12-31 及以前：朝代＋帝号＋年次（公元）干支＋月日时
 * - 1912-01-01 至 1949-09-30：民国年次（公元）干支＋月日时
 * - 1949-10-01 及以后：公元YYYY年（干支）＋月日
 * - 时间在前、「生 / 殁」在后；已故人物缺月日或日时直标「月日时失考」「日时失考」
 */
export function formatBiographyVitalDate(
  ev: PersonEventDto | undefined,
  fallbackYear: number | null | undefined,
  kind: 'birth' | 'death',
  options: { isLiving: boolean },
): FormattedBiographyDate | null {
  const verb = kind === 'birth' ? '生' : '殁';
  const markMissing = !options.isLiving;

  const gd = ev?.structuredDate;
  if (gd) {
    const { point, time, phraseText } = extractPointAndTime(gd);
    if (phraseText) {
      return {
        phrase: `${phraseText}${verb}`,
        dateText: phraseText,
        missingSuffix: '',
        precision: null,
      };
    }

    if (point) {
      const resolved = resolveGregorianPartsFromPoint(point);
      const gYear = resolved?.year ?? extractGregorianYear(gd);
      const gMonth = resolved?.month ?? null;
      const gDay = resolved?.day ?? null;

      if (gYear !== null && Number.isFinite(gYear)) {
        const explicitRegnal =
          point.calendar === 'regnal'
            ? {
                eraName: point.parts.eraName,
                yearInEra: point.parts.yearInEra,
                eraId: point.parts.eraId,
              }
            : undefined;
        const yearTag = formatYearTag(gYear, gMonth, gDay, explicitRegnal);
        const { text: mdText, precision } = formatMonthDayPart(
          point,
          gYear,
          gMonth,
          gDay,
        );
        // 在世族人脱敏剥离时辰；已故族人精确到日且录有时辰时保留传统时辰（如「巳时」）
        const timeText =
          !options.isLiving && precision === 'day' && time
            ? formatDateTimeValue(time)
            : '';
        const dateText = `${yearTag}${mdText}${timeText}`;
        const missingSuffix =
          markMissing && precision === 'year'
            ? '，月日时失考'
            : markMissing && precision === 'month'
              ? '，日时失考'
              : '';
        return {
          phrase: `${dateText}${verb}${missingSuffix}`,
          dateText,
          missingSuffix,
          precision,
        };
      }

      if (point.calendar === 'sexagenary') {
        const dateText = `${point.parts.cycleYear}年`;
        const missingSuffix = markMissing ? '，月日时失考' : '';
        return {
          phrase: `${dateText}${verb}${missingSuffix}`,
          dateText,
          missingSuffix,
          precision: 'year',
        };
      }
    }
  }

  if (typeof fallbackYear === 'number' && Number.isFinite(fallbackYear)) {
    const yearTag = formatYearTag(fallbackYear);
    const missingSuffix = markMissing ? '，月日时失考' : '';
    return {
      phrase: `${yearTag}${verb}${missingSuffix}`,
      dateText: yearTag,
      missingSuffix,
      precision: 'year',
    };
  }

  return null;
}

/**
 * 成套配偶称谓（ADR-0120）：
 * - 媳（男方配偶）：配 -> 继配 -> 三配 -> 四配……
 * - 婿（女方配偶）：适 -> 再适 -> 三适 -> 四适……
 * 手动指定的自定义称谓优先。
 */
export function formatOrderedSpouseTitle(params: {
  personSex?: string | null;
  spouseSex?: string | null;
  index: number;
  manualLabel?: string | null;
}): string {
  const manual = (params.manualLabel ?? '').trim();
  if (manual) return manual;

  const isHusband = params.personSex === 'female';
  if (isHusband) {
    if (params.index === 0) return '适';
    if (params.index === 1) return '再适';
    return `${toSmallChineseOrdinal(params.index + 1)}适`;
  }
  if (params.index === 0) return '配';
  if (params.index === 1) return '继配';
  return `${toSmallChineseOrdinal(params.index + 1)}配`;
}

/**
 * 提取葬所「小地名＋方位」（ADR-0120）：
 * - 优先取埋葬事件 `structuredPlace.detail`（「位置」，承载 `<小地名><方位>`，如「毛台村后山癸山丁向」）；
 * - 若为短语型旧数据（`kind === 'phrase'`），与 `detail` 互补拼接且避免重复；
 * - 若未填「位置」，回退展示「区域」（`formatGenealogyPlace`）；绝不误读事件「说明」（`description`）。
 */
export function formatBurialLocation(
  burialEv: PersonEventDto | undefined,
  fallbackPlaceText = '',
): string {
  const sp = burialEv?.structuredPlace;
  const detail = sp?.detail?.trim() || '';

  if (sp?.kind === 'phrase') {
    const phrasePlace = sp.originalText?.trim() || '';
    if (detail && phrasePlace) {
      if (detail.includes(phrasePlace)) return detail;
      if (phrasePlace.includes(detail)) return phrasePlace;
      return `${phrasePlace}${detail}`;
    }
    return detail || phrasePlace || fallbackPlaceText.trim();
  }

  if (detail) {
    return detail;
  }

  if (sp) {
    return formatGenealogyPlace(sp).trim() || fallbackPlaceText.trim();
  }

  return fallbackPlaceText.trim();
}

/**
 * 享年统一口径计算（ADR-0120：无手填享年字段，全谱统一口径）。
 * - virtual（虚岁，默认）：卒年 - 生年 + 1
 * - actual（周岁）：卒年 - 生年（有精确月日且未满周岁时减 1）
 */
export function computeUnifiedAge(
  birthEv: PersonEventDto | undefined,
  deathEv: PersonEventDto | undefined,
  birthYearFallback: number | null | undefined,
  deathYearFallback: number | null | undefined,
  convention: BiographyAgeConvention = 'virtual',
): number | null {
  const bExtracted = birthEv?.structuredDate
    ? extractPointAndTime(birthEv.structuredDate)
    : null;
  const dExtracted = deathEv?.structuredDate
    ? extractPointAndTime(deathEv.structuredDate)
    : null;
  const bPoint = bExtracted?.point
    ? resolveGregorianPartsFromPoint(bExtracted.point)
    : null;
  const dPoint = dExtracted?.point
    ? resolveGregorianPartsFromPoint(dExtracted.point)
    : null;

  const bYear =
    bPoint?.year ??
    extractGregorianYear(birthEv?.structuredDate) ??
    birthYearFallback ??
    null;
  const dYear =
    dPoint?.year ??
    extractGregorianYear(deathEv?.structuredDate) ??
    deathYearFallback ??
    null;
  if (
    bYear === null ||
    dYear === null ||
    !Number.isFinite(bYear) ||
    !Number.isFinite(dYear)
  ) {
    return null;
  }
  if (dYear < bYear) return null;

  if (convention === 'virtual') {
    return dYear - bYear + 1;
  }

  let age = dYear - bYear;
  if (
    bPoint?.month &&
    dPoint?.month &&
    (dPoint.month < bPoint.month ||
      (dPoint.month === bPoint.month &&
        bPoint.day &&
        dPoint.day &&
        dPoint.day < bPoint.day))
  ) {
    age = Math.max(0, age - 1);
  }
  return age;
}

/** 从公历部件构造标准日期展示（辅助函数）。 */
export function formatGregorianDateParts(parts: GregorianParts): string {
  const m = parts.month ? `${parts.month}月` : '';
  const d = parts.day ? `${parts.day}日` : '';
  return `${parts.year}年${m}${d}`;
}
