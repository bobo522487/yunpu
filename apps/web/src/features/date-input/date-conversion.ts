import type {
  CalendarDatePoint,
  CalendarType,
  GregorianParts,
  LunarParts,
} from '@yunpu/shared';
import {
  computeRegnalGregorianYear,
  getGanzhiForLunarYear,
  getGanzhiForSolarDate,
  getLunarYearInfo,
  gregorianToLunarParts,
  isValidGregorianDate,
  lunarToGregorianParts,
  normalizeDatePoint,
  resolveEraForRegnalParts,
} from './calendar-adapter';
import {
  createDefaultPoint,
  derivePrecisionFromParts,
  stripPrecisionParts,
} from './date-points';
import { REIGN_ERAS, findEraById } from './era-data';

function parseIsoYmd(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const m = /^(-?\d+)-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
  };
}

function extractReferenceYear(point: CalendarDatePoint): number | null {
  if (point.calendar === 'gregorian') {
    return point.parts.year && point.parts.year !== 0 ? point.parts.year : null;
  }
  if (point.calendar === 'chinese_lunisolar') {
    return point.parts.year && point.parts.year !== 0 ? point.parts.year : null;
  }
  if (point.calendar === 'regnal') {
    const era = resolveEraForRegnalParts(point.parts);
    if (!era) return null;
    return computeRegnalGregorianYear(era, point.parts.yearInEra);
  }
  return null;
}

export function convertCalendarPoint(
  source: CalendarDatePoint,
  targetCalendar: CalendarType
): { point: CalendarDatePoint; carried: boolean } {
  const cleaned = stripPrecisionParts(source);
  if (cleaned.calendar === targetCalendar) {
    return { point: cleaned, carried: true };
  }

  // Target: Gregorian
  if (targetCalendar === 'gregorian') {
    if (cleaned.calendar === 'chinese_lunisolar') {
      const { year, month, isLeapMonth, day } = cleaned.parts;
      if (month && day) {
        const greg = lunarToGregorianParts(cleaned.parts);
        if (greg) {
          return {
            point: { calendar: 'gregorian', precision: 'day', parts: greg },
            carried: true,
          };
        }
      }
      if (month) {
        const firstDay = lunarToGregorianParts({
          year,
          month,
          isLeapMonth,
          day: 1,
        });
        if (firstDay) {
          return {
            point: {
              calendar: 'gregorian',
              precision: 'month',
              parts: { year: firstDay.year, month: firstDay.month, day: null },
            },
            carried: true,
          };
        }
        return {
          point: {
            calendar: 'gregorian',
            precision: 'month',
            parts: { year, month, day: null },
          },
          carried: true,
        };
      }
      if (year && year !== 0) {
        return {
          point: {
            calendar: 'gregorian',
            precision: 'year',
            parts: { year, month: null, day: null },
          },
          carried: true,
        };
      }
    }

    if (cleaned.calendar === 'regnal') {
      const norm = normalizeDatePoint(cleaned);
      if (norm.status === 'exact' && norm.start) {
        const ymd = parseIsoYmd(norm.start);
        if (ymd) {
          return {
            point: { calendar: 'gregorian', precision: 'day', parts: ymd },
            carried: true,
          };
        }
      }
      const refYear = extractReferenceYear(cleaned);
      if (refYear !== null) {
        const era = resolveEraForRegnalParts(cleaned.parts);
        if (era?.id === 'minguo' && cleaned.parts.month) {
          const month = cleaned.parts.month;
          const day = cleaned.parts.day ?? null;
          const validDay =
            day && isValidGregorianDate(refYear, month, day) ? day : null;
          return {
            point: {
              calendar: 'gregorian',
              precision: derivePrecisionFromParts(month, validDay),
              parts: { year: refYear, month, day: validDay },
            },
            carried: true,
          };
        }
        return {
          point: {
            calendar: 'gregorian',
            precision: 'year',
            parts: { year: refYear, month: null, day: null },
          },
          carried: true,
        };
      }
    }

    return { point: createDefaultPoint('gregorian'), carried: false };
  }

  // Target: Chinese Lunisolar
  if (targetCalendar === 'chinese_lunisolar') {
    if (cleaned.calendar === 'gregorian') {
      const { year, month, day } = cleaned.parts;
      if (month && day) {
        const lunar = gregorianToLunarParts(cleaned.parts);
        if (lunar) {
          return {
            point: { calendar: 'chinese_lunisolar', precision: 'day', parts: lunar },
            carried: true,
          };
        }
      }
      if (month) {
        return {
          point: {
            calendar: 'chinese_lunisolar',
            precision: 'month',
            parts: { year, month, isLeapMonth: false, day: null },
          },
          carried: true,
        };
      }
      if (year && year !== 0) {
        return {
          point: {
            calendar: 'chinese_lunisolar',
            precision: 'year',
            parts: { year, month: null, isLeapMonth: false, day: null },
          },
          carried: true,
        };
      }
    }

    if (cleaned.calendar === 'regnal') {
      const era = resolveEraForRegnalParts(cleaned.parts);
      const refYear = extractReferenceYear(cleaned);
      if (era?.id === 'minguo' && refYear !== null && cleaned.parts.month && cleaned.parts.day) {
        const lunar = gregorianToLunarParts({
          year: refYear,
          month: cleaned.parts.month,
          day: cleaned.parts.day,
        });
        if (lunar) {
          return {
            point: { calendar: 'chinese_lunisolar', precision: 'day', parts: lunar },
            carried: true,
          };
        }
      }
      if (refYear !== null) {
        const yearInfo = getLunarYearInfo(refYear);
        const month = cleaned.parts.month ?? null;
        let isLeapMonth = Boolean(month && cleaned.parts.isLeapMonth);
        let day = cleaned.parts.day ?? null;
        if (month && yearInfo.supported) {
          let matched = yearInfo.months.find(
            (m) => m.month === month && m.isLeapMonth === isLeapMonth
          );
          if (!matched) {
            isLeapMonth = false;
            matched = yearInfo.months.find((m) => m.month === month && !m.isLeapMonth);
          }
          if (matched && day && day > matched.days) {
            day = matched.days;
          }
        }
        return {
          point: {
            calendar: 'chinese_lunisolar',
            precision: derivePrecisionFromParts(month, day),
            parts: { year: refYear, month, isLeapMonth, day },
          },
          carried: true,
        };
      }
    }

    return { point: createDefaultPoint('chinese_lunisolar'), carried: false };
  }

  // Target: Regnal (年号纪年)
  if (targetCalendar === 'regnal') {
    let refYear = extractReferenceYear(cleaned);
    let lunarPartsForHistorical: LunarParts | null = null;
    let gregorianPartsForMinguo: GregorianParts | null = null;

    if (cleaned.calendar === 'gregorian') {
      gregorianPartsForMinguo = cleaned.parts;
      const gYear = cleaned.parts.year;
      const gMonth = cleaned.parts.month ?? 1;
      const gDay = cleaned.parts.day ?? 1;
      const isBeforeAbdication =
        gYear < 1912 ||
        (gYear === 1912 && (gMonth < 2 || (gMonth === 2 && gDay <= 12)));
      if (!isBeforeAbdication && gYear >= 1912 && gYear <= 1949) {
        refYear = gYear;
      } else if (cleaned.parts.month && cleaned.parts.day) {
        const lunar = gregorianToLunarParts(cleaned.parts);
        if (lunar) {
          lunarPartsForHistorical = lunar;
          refYear = lunar.year;
        }
      }
    } else if (cleaned.calendar === 'chinese_lunisolar') {
      lunarPartsForHistorical = cleaned.parts;
    }

    if (refYear !== null) {
      const resolvedRefYear = refYear;
      let matchedEra = REIGN_ERAS.find(
        (era) => era.startYear <= resolvedRefYear && resolvedRefYear <= era.endYear
      );
      if (
        cleaned.calendar === 'gregorian' &&
        resolvedRefYear >= 1912 &&
        resolvedRefYear <= 1949
      ) {
        matchedEra = findEraById('minguo') || matchedEra;
      }
      if (
        matchedEra?.id === 'minguo' &&
        cleaned.calendar === 'chinese_lunisolar' &&
        cleaned.parts.month &&
        cleaned.parts.day
      ) {
        const greg = lunarToGregorianParts(cleaned.parts);
        if (greg) {
          gregorianPartsForMinguo = greg;
          refYear = greg.year;
          matchedEra = REIGN_ERAS.find(
            (era) => era.startYear <= greg.year && greg.year <= era.endYear
          );
        }
      }
      if (matchedEra) {
        const yearInEra = refYear - matchedEra.startYear + 1;
        if (matchedEra.id === 'minguo' && gregorianPartsForMinguo) {
          const month = gregorianPartsForMinguo.month ?? null;
          const day = gregorianPartsForMinguo.day ?? null;
          return {
            point: {
              calendar: 'regnal',
              precision: derivePrecisionFromParts(month, day),
              parts: {
                dynastyId: matchedEra.dynastyId,
                eraId: matchedEra.id,
                eraName: matchedEra.eraName,
                yearInEra,
                month,
                isLeapMonth: false,
                day,
              },
            },
            carried: true,
          };
        }
        if (lunarPartsForHistorical) {
          const month = lunarPartsForHistorical.month ?? null;
          const day = lunarPartsForHistorical.day ?? null;
          return {
            point: {
              calendar: 'regnal',
              precision: derivePrecisionFromParts(month, day),
              parts: {
                dynastyId: matchedEra.dynastyId,
                eraId: matchedEra.id,
                eraName: matchedEra.eraName,
                yearInEra,
                month,
                isLeapMonth: Boolean(month && lunarPartsForHistorical.isLeapMonth),
                day,
              },
            },
            carried: true,
          };
        }
        return {
          point: {
            calendar: 'regnal',
            precision: 'year',
            parts: {
              dynastyId: matchedEra.dynastyId,
              eraId: matchedEra.id,
              eraName: matchedEra.eraName,
              yearInEra,
              month: null,
              isLeapMonth: false,
              day: null,
            },
          },
          carried: true,
        };
      }
    }

    return { point: createDefaultPoint('regnal'), carried: false };
  }

  // Target: Sexagenary (干支纪年)
  if (targetCalendar === 'sexagenary') {
    if (cleaned.calendar === 'gregorian' && cleaned.parts.month && cleaned.parts.day) {
      const gz = getGanzhiForSolarDate(
        cleaned.parts.year,
        cleaned.parts.month,
        cleaned.parts.day,
        'lunar_new_year'
      );
      if (gz) {
        return {
          point: {
            calendar: 'sexagenary',
            precision: 'year',
            parts: {
              cycleYear: gz.cycleYear,
              cycleIndex: gz.cycleIndex,
              basis: 'lunar_new_year',
            },
          },
          carried: true,
        };
      }
    }
    const refYear = extractReferenceYear(cleaned);
    if (refYear !== null) {
      const gz = getGanzhiForLunarYear(refYear);
      if (gz) {
        return {
          point: {
            calendar: 'sexagenary',
            precision: 'year',
            parts: {
              cycleYear: gz.cycleYear,
              cycleIndex: gz.cycleIndex,
              basis: 'lunar_new_year',
            },
          },
          carried: true,
        };
      }
    }
    return { point: createDefaultPoint('sexagenary'), carried: false };
  }

  return { point: createDefaultPoint(targetCalendar), carried: false };
}
