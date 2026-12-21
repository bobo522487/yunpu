import {
  formatGregorianIsoDate,
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type CalendarType,
} from '@yunpu/shared';
import {
  gregorianToLunarParts,
  lunarToGregorianParts,
  resolveLunarGregorianCoordinate,
} from './calendar-adapter';
import { createDefaultPoint, stripPrecisionParts } from './date-points';

/**
 * 公历与农历互转（双历法，ADR-0149）：
 * - 公历 -> 农历：日精度用 tyme4ts 精确换算；年月/年精度保留年份/月份骨架
 * - 农历 -> 公历：日精度精确换算；月精度取初一对应公历年月；年精度保留公元年
 */
export function convertCalendarPoint(
  source: CalendarDatePoint,
  targetCalendar: CalendarType,
): { point: CalendarDatePoint; carried: boolean } {
  const cleaned = stripPrecisionParts(source);
  if (cleaned.calendar === targetCalendar) {
    return { point: cleaned, carried: true };
  }

  if (targetCalendar === 'gregorian') {
    if (cleaned.calendar === 'lunar') {
      const { year, month, isLeapMonth, day } = cleaned.lunar;
      if (month && day) {
        const greg = lunarToGregorianParts(cleaned.lunar);
        if (greg && greg.month && greg.day) {
          return {
            point: {
              calendar: 'gregorian',
              precision: 'day',
              date: formatGregorianIsoDate(greg.year, greg.month, greg.day, 'day'),
            },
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
        if (firstDay && firstDay.month) {
          return {
            point: {
              calendar: 'gregorian',
              precision: 'month',
              date: formatGregorianIsoDate(firstDay.year, firstDay.month, null, 'month'),
            },
            carried: true,
          };
        }
        return {
          point: {
            calendar: 'gregorian',
            precision: 'month',
            date: formatGregorianIsoDate(year, month, null, 'month'),
          },
          carried: true,
        };
      }
      if (year && year !== 0) {
        return {
          point: {
            calendar: 'gregorian',
            precision: 'year',
            date: formatGregorianIsoDate(year, null, null, 'year'),
          },
          carried: true,
        };
      }
    }
    return { point: createDefaultPoint('gregorian'), carried: false };
  }

  // targetCalendar === 'lunar'
  if (cleaned.calendar === 'gregorian') {
    const parsed = parseGregorianIsoDate(cleaned.date);
    if (parsed) {
      const { year, month, day } = parsed;
      if (month && day) {
        const lunar = gregorianToLunarParts({ year, month, day });
        if (lunar) {
          return {
            point: {
              calendar: 'lunar',
              precision: 'day',
              date: cleaned.date,
              lunar,
            },
            carried: true,
          };
        }
      }
      if (month) {
        const lunar = { year, month, isLeapMonth: false };
        return {
          point: {
            calendar: 'lunar',
            precision: 'month',
            date: resolveLunarGregorianCoordinate(lunar, 'month'),
            lunar,
          },
          carried: true,
        };
      }
      if (year && year !== 0) {
        const lunar = { year };
        return {
          point: {
            calendar: 'lunar',
            precision: 'year',
            date: resolveLunarGregorianCoordinate(lunar, 'year'),
            lunar,
          },
          carried: true,
        };
      }
    }
  }

  return { point: createDefaultPoint('lunar'), carried: false };
}
