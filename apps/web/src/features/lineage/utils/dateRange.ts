import {
  coerceGenealogyDateToV2,
  extractGregorianYearFromDate,
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type GenealogyDate,
} from '@yunpu/shared';
import { formatGenealogyDate } from '../../date-input';
import {
  getGregorianDayOptions,
  resolveLunarGregorianCoordinate,
} from '../../date-input/calendar-adapter';
import { toCalendarDatePoint } from '../../date-input/date-core';
import type { PersonDto } from '../api';

export interface ComparableDateRange {
  start: number;
  end: number;
}

export function toSortableDateNumber(iso?: string | null): number | null {
  if (!iso) return null;
  const match = /^(-?\d+)-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
}

function parseIsoYear(iso?: string | null): number | null {
  if (!iso) return null;
  const parsed = parseGregorianIsoDate(iso);
  return parsed ? parsed.year : null;
}

function pointToSortableRange(point: CalendarDatePoint): ComparableDateRange | null {
  const iso =
    point.date ??
    (point.calendar === 'lunar'
      ? resolveLunarGregorianCoordinate(point.lunar, point.precision)
      : undefined);
  const parsed = parseGregorianIsoDate(iso);
  if (!parsed) {
    if (point.calendar === 'lunar' && Number.isFinite(point.lunar.year)) {
      const y = point.lunar.year;
      return { start: y * 10000 + 101, end: y * 10000 + 1231 };
    }
    return null;
  }
  const y = parsed.year;
  if (point.precision === 'day' && parsed.month && parsed.day) {
    const num = y * 10000 + parsed.month * 100 + parsed.day;
    return { start: num, end: num };
  }
  if (point.precision === 'month' && parsed.month) {
    const lastDay = getGregorianDayOptions(y, parsed.month).length || 31;
    return {
      start: y * 10000 + parsed.month * 100 + 1,
      end: y * 10000 + parsed.month * 100 + lastDay,
    };
  }
  return { start: y * 10000 + 101, end: y * 10000 + 1231 };
}

function extractPointGregorianYear(point: CalendarDatePoint): number | null {
  if (point.date) {
    const parsedYear = parseIsoYear(point.date);
    if (parsedYear !== null) return parsedYear;
  }
  if (point.calendar === 'lunar') {
    const iso = resolveLunarGregorianCoordinate(point.lunar, point.precision);
    const isoYear = parseIsoYear(iso);
    if (isoYear !== null) return isoYear;
    if (Number.isFinite(point.lunar.year)) return point.lunar.year;
  }
  return null;
}

/**
 * Extract the representative Gregorian year from a GenealogyDate for sorting,
 * age calculation, and timeline display.
 */
export function extractGregorianYear(
  rawDate?: GenealogyDate | null,
): number | null {
  if (!rawDate) return null;
  const structuredDate = coerceGenealogyDateToV2(rawDate);
  if (!structuredDate) return null;

  const directYear = extractGregorianYearFromDate(structuredDate);
  if (directYear !== null) return directYear;

  if (structuredDate.kind === 'date') {
    return extractPointGregorianYear(toCalendarDatePoint(structuredDate));
  }

  if (structuredDate.kind === 'range') {
    return extractPointGregorianYear(structuredDate.start);
  }

  return null;
}

export function getComparableDateRange(
  rawDate?: GenealogyDate | null,
): ComparableDateRange | null {
  if (!rawDate) return null;
  const structuredDate = coerceGenealogyDateToV2(rawDate);
  if (!structuredDate) return null;

  if (structuredDate.kind === 'date') {
    return pointToSortableRange(toCalendarDatePoint(structuredDate));
  }

  if (structuredDate.kind === 'range') {
    const startRange = pointToSortableRange(structuredDate.start);
    const endRange = structuredDate.end
      ? pointToSortableRange(structuredDate.end)
      : null;
    if (startRange && endRange) {
      return { start: startRange.start, end: endRange.end };
    }
    return startRange ?? endRange;
  }

  if (structuredDate.kind === 'phrase') {
    const m = structuredDate.phrase.match(/(?<!\d)(-?\d{4})(?!\d)/);
    if (m) {
      const y = parseInt(m[1], 10);
      return { start: y * 10000 + 101, end: y * 10000 + 1231 };
    }
  }

  return null;
}

export function getBirthComparableRange(
  person: Pick<PersonDto, 'events'>,
): ComparableDateRange | null {
  const birthEv = person.events?.find((ev) => ev.type === 'birth');
  return getComparableDateRange(birthEv?.structuredDate);
}

export function extractYearDisplay(
  structuredDate?: GenealogyDate | null,
): string {
  const gy = extractGregorianYear(structuredDate);
  if (gy !== null) return String(gy);

  if (structuredDate) {
    const formatted = formatGenealogyDate(structuredDate).trim();
    if (formatted) return formatted;
  }

  return '';
}

export function extractYearLabel(
  structuredDate?: GenealogyDate | null,
): string {
  return extractYearDisplay(structuredDate);
}
