import {
  formatGregorianIsoDate,
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type CalendarType,
  type DatePrecision,
  type GenealogyDate,
} from '@yunpu/shared';
import { resolveLunarGregorianCoordinate } from './calendar-adapter';

export const MAX_ORIGINAL_TEXT_LENGTH = 300;

export function createDefaultPoint(
  calendar: CalendarType,
  yearHint?: number,
): CalendarDatePoint {
  const defaultYear = yearHint ?? new Date().getFullYear();
  if (calendar === 'lunar') {
    const lunar = { year: defaultYear, month: 1, isLeapMonth: false, day: 1 };
    return {
      calendar: 'lunar',
      precision: 'day',
      date: resolveLunarGregorianCoordinate(lunar, 'day'),
      lunar,
    };
  }
  return {
    calendar: 'gregorian',
    precision: 'day',
    date: formatGregorianIsoDate(defaultYear, 1, 1, 'day'),
  };
}

export function createDefaultGenealogyDate(
  calendar: CalendarType = 'gregorian',
): GenealogyDate {
  const pt = createDefaultPoint(calendar);
  return {
    schemaVersion: 2,
    kind: 'date',
    ...pt,
    qualifier: 'exact',
    time: null,
    phrase: null,
  };
}

export function cloneGenealogyDate(value: GenealogyDate): GenealogyDate {
  return JSON.parse(JSON.stringify(value)) as GenealogyDate;
}

export function toCalendarDatePoint(
  date: Extract<GenealogyDate, { kind: 'date' }>,
): CalendarDatePoint {
  if (date.calendar === 'lunar') {
    return {
      calendar: 'lunar',
      precision: date.precision,
      date: date.date ?? resolveLunarGregorianCoordinate(date.lunar, date.precision),
      lunar: date.lunar,
    };
  }
  return {
    calendar: 'gregorian',
    precision: date.precision,
    date: date.date,
  };
}

export function derivePrecisionFromParts(
  month?: number | null,
  day?: number | null,
): DatePrecision {
  if (!month) return 'year';
  if (!day) return 'month';
  return 'day';
}

export function stripPrecisionParts(point: CalendarDatePoint): CalendarDatePoint {
  if (point.calendar === 'gregorian') {
    const parsed = parseGregorianIsoDate(point.date);
    if (!parsed) return point;
    return {
      calendar: 'gregorian',
      precision: point.precision,
      date: formatGregorianIsoDate(
        parsed.year,
        point.precision === 'year' ? null : parsed.month ?? 1,
        point.precision === 'day' ? parsed.day ?? 1 : null,
        point.precision,
      ),
    };
  }

  const lunar =
    point.precision === 'year'
      ? { year: point.lunar.year }
      : point.precision === 'month'
        ? {
            year: point.lunar.year,
            month: point.lunar.month ?? 1,
            ...(point.lunar.isLeapMonth ? { isLeapMonth: true } : {}),
          }
        : {
            year: point.lunar.year,
            month: point.lunar.month ?? 1,
            ...(point.lunar.isLeapMonth ? { isLeapMonth: true } : {}),
            day: point.lunar.day ?? 1,
          };

  return {
    calendar: 'lunar',
    precision: point.precision,
    date: resolveLunarGregorianCoordinate(lunar, point.precision),
    lunar,
  };
}
