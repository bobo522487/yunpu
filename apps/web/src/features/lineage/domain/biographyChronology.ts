import {
  coerceGenealogyDateToV2,
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type DatePrecision,
  type DateTimeValue,
  type GenealogyDate,
  type GregorianDateParts,
  type PersonEventDto,
} from '@yunpu/shared';
import {
  gregorianToLunarParts,
  lunarToGregorianParts,
} from '../../date-input/calendar-adapter';
import {
  formatCanonicalLunarPhrase,
  formatDateTimeValue,
  formatGregorianPoint,
  lookupImperialEraByGregorianYear,
} from '../../date-input/date-format';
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

export { lookupImperialEraByGregorianYear };

function extractPointAndTime(gd: GenealogyDate): {
  point: CalendarDatePoint | null;
  time: DateTimeValue | null | undefined;
  phraseText: string | null;
  customPhrase: string | null;
} {
  if (gd.kind === 'date') {
    if (gd.calendar === 'lunar') {
      return {
        point: {
          calendar: 'lunar',
          precision: gd.precision,
          ...(gd.date ? { date: gd.date } : {}),
          lunar: gd.lunar,
        },
        time: gd.time,
        phraseText: null,
        customPhrase: gd.phrase?.trim() || null,
      };
    }
    return {
      point: {
        calendar: 'gregorian',
        precision: gd.precision,
        date: gd.date,
      },
      time: gd.time,
      phraseText: null,
      customPhrase: gd.phrase?.trim() || null,
    };
  }
  if (gd.kind === 'range') {
    return {
      point: gd.start,
      time: gd.time,
      phraseText: null,
      customPhrase: gd.phrase?.trim() || null,
    };
  }
  return {
    point: null,
    time: gd.time,
    phraseText: gd.phrase.trim() || null,
    customPhrase: null,
  };
}

function resolveGregorianPartsFromPoint(
  point: CalendarDatePoint,
): GregorianDateParts | null {
  if (point.date) {
    const parsed = parseGregorianIsoDate(point.date);
    if (parsed) return parsed;
  }
  if (point.calendar === 'lunar') {
    if (point.precision === 'day' && point.lunar.month && point.lunar.day) {
      const solar = lunarToGregorianParts(point.lunar);
      if (solar) return solar;
    }
    return {
      year: point.lunar.year,
      ...(point.lunar.month ? { month: point.lunar.month } : {}),
      ...(point.lunar.day ? { day: point.lunar.day } : {}),
    };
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
 * 格式化谱书行传生/卒日期（遵循 ADR-0149 随录入历法展示；古典三段体例由 `threeEraOverride` 显式开启）。
 * - 时间在前、「生 / 殁」在后；已故人物缺月日或日时直标「月日时失考」「日时失考」
 */
export function formatBiographyVitalDate(
  ev: PersonEventDto | undefined,
  fallbackYear: number | null | undefined,
  kind: 'birth' | 'death',
  options: { isLiving: boolean; includeTime?: boolean; threeEraOverride?: boolean },
): FormattedBiographyDate | null {
  const verb = kind === 'birth' ? '生' : '殁';
  const markMissing = !options.isLiving;
  const useThreeEra = options.threeEraOverride ?? false;

  const rawGd = ev?.structuredDate;
  const gd = rawGd ? coerceGenealogyDateToV2(rawGd) : null;
  if (gd) {
    const { point, time: rawTime, phraseText, customPhrase } = extractPointAndTime(gd);
    const time = options.includeTime === false ? null : rawTime;
    if (phraseText) {
      return {
        phrase: `${phraseText}${verb}`,
        dateText: phraseText,
        missingSuffix: '',
        precision: null,
      };
    }

    if (point) {
      const precision = point.precision;
      const missingSuffix =
        markMissing && precision === 'year'
          ? '，月日时失考'
          : markMissing && precision === 'month'
            ? '，日时失考'
            : '';

      if (point.calendar === 'lunar') {
        const effectiveTime = precision === 'day' ? time : null;
        let dateText: string;
        if (customPhrase && options.includeTime !== false) {
          dateText = customPhrase;
        } else if (customPhrase && options.includeTime === false && rawTime) {
          const fullTime = formatDateTimeValue(rawTime);
          dateText =
            fullTime && customPhrase.endsWith(fullTime)
              ? customPhrase.slice(0, -fullTime.length).trim()
              : customPhrase;
        } else {
          dateText = formatCanonicalLunarPhrase(point.lunar, precision, effectiveTime);
        }
        return {
          phrase: `${dateText}${verb}${missingSuffix}`,
          dateText,
          missingSuffix,
          precision,
        };
      }

      const parsed = parseGregorianIsoDate(point.date);
      if (parsed) {
        let dateText = '';
        if (useThreeEra && parsed.year <= 1948) {
          if (precision === 'day' && parsed.month && parsed.day && parsed.year >= 1) {
            const lunar = gregorianToLunarParts(parsed);
            if (lunar) {
              dateText = formatCanonicalLunarPhrase(lunar, 'day', time);
            }
          }
          if (!dateText) {
            dateText = formatCanonicalLunarPhrase(
              {
                year: parsed.year,
                ...(parsed.month ? { month: parsed.month } : {}),
                ...(parsed.day ? { day: parsed.day } : {}),
              },
              precision,
              precision === 'day' ? time : null,
            );
          }
        } else {
          const base = formatGregorianPoint(parsed, precision);
          const timeText = precision === 'day' && time ? formatDateTimeValue(time) : '';
          dateText = timeText
            ? time?.type === 'clock'
              ? `${base} ${timeText}`
              : `${base}${timeText}`
            : base;
        }
        return {
          phrase: `${dateText}${verb}${missingSuffix}`,
          dateText,
          missingSuffix,
          precision,
        };
      }
    }
  }

  if (typeof fallbackYear === 'number' && Number.isFinite(fallbackYear)) {
    const yearTag =
      useThreeEra && fallbackYear <= 1948
        ? formatCanonicalLunarPhrase({ year: fallbackYear }, 'year')
        : fallbackYear < 0
          ? `公元前${Math.abs(fallbackYear)}年`
          : `${fallbackYear}年`;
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
 * 提取葬所地点（事件收敛为「日期 + 区域 + 说明」三字段模型）：
 * - 优先取埋葬事件「说明」（`description`，如「毛台青山祖茔」）；
 * - 若未填「说明」，回退展示「区域」（`formatGenealogyPlace`）。
 */
export function formatBurialLocation(
  burialEv: PersonEventDto | undefined,
  fallbackPlaceText = '',
): string {
  const directPlace = burialEv?.place?.trim().replace(/[。；;，,、]+$/g, '') || '';
  if (directPlace) {
    return directPlace;
  }
  const desc = burialEv?.description?.trim().replace(/[。；;，,、]+$/g, '') || '';
  if (desc) {
    return desc;
  }
  const sp = burialEv?.structuredPlace;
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
  const bGd = birthEv?.structuredDate
    ? coerceGenealogyDateToV2(birthEv.structuredDate)
    : null;
  const dGd = deathEv?.structuredDate
    ? coerceGenealogyDateToV2(deathEv.structuredDate)
    : null;
  const bExtracted = bGd ? extractPointAndTime(bGd) : null;
  const dExtracted = dGd ? extractPointAndTime(dGd) : null;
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
export function formatGregorianDateParts(parts: GregorianDateParts): string {
  const m = parts.month ? `${parts.month}月` : '';
  const d = parts.day ? `${parts.day}日` : '';
  return `${parts.year}年${m}${d}`;
}
