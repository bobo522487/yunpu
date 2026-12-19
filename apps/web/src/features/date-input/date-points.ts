import type {
  CalendarDatePoint,
  CalendarType,
  DatePrecision,
  GenealogyDate,
  GregorianParts,
  LunarParts,
  RegnalParts,
  SexagenaryParts,
} from '@yunpu/shared';

export const MAX_ORIGINAL_TEXT_LENGTH = 300;

export function createDefaultPoint(
  calendar: CalendarType,
  yearHint?: number
): CalendarDatePoint {
  const defaultYear = yearHint ?? new Date().getFullYear();
  switch (calendar) {
    case 'gregorian':
      return {
        calendar: 'gregorian',
        precision: 'day',
        parts: { year: defaultYear, month: 1, day: 1 },
      };
    case 'chinese_lunisolar':
      return {
        calendar: 'chinese_lunisolar',
        precision: 'day',
        parts: { year: defaultYear, month: 1, isLeapMonth: false, day: 1 },
      };
    case 'regnal':
      return {
        calendar: 'regnal',
        precision: 'year',
        parts: {
          dynastyId: 'qing',
          eraId: 'guangxu',
          eraName: '光绪',
          yearInEra: 1,
          month: null,
          isLeapMonth: false,
          day: null,
        },
      };
    case 'sexagenary':
      return {
        calendar: 'sexagenary',
        precision: 'year',
        parts: {
          cycleYear: '甲子',
          cycleIndex: 0,
          basis: 'lunar_new_year',
        },
      };
  }
}

export function createDefaultGenealogyDate(
  calendar: CalendarType = 'gregorian'
): GenealogyDate {
  const pt = createDefaultPoint(calendar);
  return {
    schemaVersion: 1,
    kind: 'date',
    ...pt,
    qualifier: 'exact',
    time: null,
    originalText: null,
    normalized: null,
  };
}

export function cloneGenealogyDate(value: GenealogyDate): GenealogyDate {
  return JSON.parse(JSON.stringify(value)) as GenealogyDate;
}

export function toCalendarDatePoint(
  date: Extract<GenealogyDate, { kind: 'date' }>
): CalendarDatePoint {
  switch (date.calendar) {
    case 'gregorian':
      return {
        calendar: 'gregorian',
        precision: date.precision,
        parts: date.parts as GregorianParts,
      };
    case 'chinese_lunisolar':
      return {
        calendar: 'chinese_lunisolar',
        precision: date.precision,
        parts: date.parts as LunarParts,
      };
    case 'regnal':
      return {
        calendar: 'regnal',
        precision: date.precision,
        parts: date.parts as RegnalParts,
      };
    case 'sexagenary':
      return {
        calendar: 'sexagenary',
        precision: 'year',
        parts: date.parts as SexagenaryParts,
      };
  }
}

export function derivePrecisionFromParts(
  month?: number | null,
  day?: number | null
): DatePrecision {
  if (!month) return 'year';
  if (!day) return 'month';
  return 'day';
}

export function stripPrecisionParts(point: CalendarDatePoint): CalendarDatePoint {
  if (point.calendar === 'sexagenary') {
    return { ...point, precision: 'year' };
  }
  if (point.precision === 'year') {
    if (point.calendar === 'gregorian') {
      return { ...point, parts: { year: point.parts.year, month: null, day: null } };
    }
    if (point.calendar === 'chinese_lunisolar') {
      return {
        ...point,
        parts: { year: point.parts.year, month: null, isLeapMonth: false, day: null },
      };
    }
    return {
      ...point,
      parts: { ...point.parts, month: null, isLeapMonth: false, day: null },
    };
  }
  if (point.precision === 'month') {
    if (point.calendar === 'gregorian') {
      return {
        ...point,
        parts: { year: point.parts.year, month: point.parts.month ?? 1, day: null },
      };
    }
    if (point.calendar === 'chinese_lunisolar') {
      return {
        ...point,
        parts: {
          year: point.parts.year,
          month: point.parts.month ?? 1,
          isLeapMonth: Boolean(point.parts.isLeapMonth),
          day: null,
        },
      };
    }
    return {
      ...point,
      parts: {
        ...point.parts,
        month: point.parts.month ?? 1,
        isLeapMonth: Boolean(point.parts.isLeapMonth),
        day: null,
      },
    };
  }
  return point;
}
