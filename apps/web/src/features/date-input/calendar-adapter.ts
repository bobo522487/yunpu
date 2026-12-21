import {
  LunarDay,
  LunarYear,
  SixtyCycle,
  SixtyCycleYear,
  SolarDay,
  SolarMonth,
} from 'tyme4ts';
import {
  formatGregorianIsoDate,
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type GregorianDateParts,
  type LunarParts,
  type TimeBranch,
} from '@yunpu/shared';
import type { EraDefinition } from './era-data';

export type CalendarBasis =
  | 'gregorian'
  | 'julian'
  | 'julian_gregorian_hybrid'
  | 'historical_chinese';

export type SexagenaryBasis = 'lunar_new_year' | 'lichun';

export interface LunarMonthInfo {
  month: number; // 1..12
  isLeapMonth: boolean;
  monthWithLeap: number; // positive normal, negative leap
  days: 29 | 30;
  label: string;
}

export interface LunarYearInfo {
  year: number;
  ganzhiLunarYear: string;
  ganzhiLichunYear: string;
  leapMonth: number; // 0 if none
  months: LunarMonthInfo[];
  supported: boolean;
}

export const TYME_ENGINE_NAME = 'tyme4ts';
export const TYME_ENGINE_VERSION = '1.5.6';

export const SIXTY_JIAZI: string[] = [...SixtyCycle.NAMES];

export const LUNAR_MONTH_LABELS: Record<number, string> = {
  1: '正月',
  2: '二月',
  3: '三月',
  4: '四月',
  5: '五月',
  6: '六月',
  7: '七月',
  8: '八月',
  9: '九月',
  10: '十月',
  11: '冬月',
  12: '腊月',
};

export const LUNAR_DAY_LABELS: string[] = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

export const TRADITIONAL_BRANCHES: Array<{
  branch: TimeBranch;
  label: string;
  shortLabel: string;
  approxRange: string;
}> = [
  { branch: 'zi', label: '子时', shortLabel: '子', approxRange: '23:00–01:00（跨日）' },
  { branch: 'chou', label: '丑时', shortLabel: '丑', approxRange: '01:00–03:00' },
  { branch: 'yin', label: '寅时', shortLabel: '寅', approxRange: '03:00–05:00' },
  { branch: 'mao', label: '卯时', shortLabel: '卯', approxRange: '05:00–07:00' },
  { branch: 'chen', label: '辰时', shortLabel: '辰', approxRange: '07:00–09:00' },
  { branch: 'si', label: '巳时', shortLabel: '巳', approxRange: '09:00–11:00' },
  { branch: 'wu', label: '午时', shortLabel: '午', approxRange: '11:00–13:00' },
  { branch: 'wei', label: '未时', shortLabel: '未', approxRange: '13:00–15:00' },
  { branch: 'shen', label: '申时', shortLabel: '申', approxRange: '15:00–17:00' },
  { branch: 'you', label: '酉时', shortLabel: '酉', approxRange: '17:00–19:00' },
  { branch: 'xu', label: '戌时', shortLabel: '戌', approxRange: '19:00–21:00' },
  { branch: 'hai', label: '亥时', shortLabel: '亥', approxRange: '21:00–23:00' },
];

export function formatIsoDate(year: number, month: number, day: number): string {
  return formatGregorianIsoDate(year, month, day, 'day');
}

export function getCalendarBasisForGregorian(
  year: number,
  month?: number | null,
  day?: number | null,
): CalendarBasis {
  if (year < 1582) return 'julian';
  if (year > 1582) return 'gregorian';
  if (!month) return 'julian_gregorian_hybrid';
  if (month < 10) return 'julian';
  if (month > 10) return 'gregorian';
  if (!day) return 'julian_gregorian_hybrid';
  return day <= 4 ? 'julian' : 'gregorian';
}

export function getCalendarBasisLabel(basis?: CalendarBasis): string {
  switch (basis) {
    case 'gregorian':
      return '格里高利历（公历）';
    case 'julian':
      return '儒略历（1582年10月4日及以前）';
    case 'julian_gregorian_hybrid':
      return '儒略历/格里高利历切换边界（1582年10月）';
    case 'historical_chinese':
      return '中国传统历史历法（非现代标准农历）';
    default:
      return '未指定历法依据';
  }
}

export function getGregorianDayOptions(year: number, month: number): number[] {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return [];
  }
  if (year >= 1 && year <= 9999) {
    try {
      return SolarMonth.fromYm(year, month)
        .getDays()
        .map((d) => d.getDay());
    } catch {
      // Fallback below
    }
  }
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const maxDays = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return Array.from({ length: maxDays }, (_, i) => i + 1);
}

export function isValidGregorianDate(year: number, month: number, day: number): boolean {
  return getGregorianDayOptions(year, month).includes(day);
}

export function getLunarYearInfo(year: number): LunarYearInfo {
  if (!Number.isInteger(year) || year < -1 || year > 9999 || year === 0) {
    return {
      year,
      ganzhiLunarYear: '',
      ganzhiLichunYear: '',
      leapMonth: 0,
      months: buildFallbackLunarMonths(),
      supported: false,
    };
  }

  try {
    const ly = LunarYear.fromYear(year);
    const leapMonth = ly.getLeapMonth();
    const tymeMonths = ly.getMonths();

    const seen = new Set<number>();
    const months: LunarMonthInfo[] = [];

    for (const m of tymeMonths) {
      if (m.getYear() !== year) continue;
      const monthWithLeap = m.getMonthWithLeap();
      if (seen.has(monthWithLeap)) continue;
      seen.add(monthWithLeap);

      const monthNum = m.getMonth();
      const isLeapMonth = m.isLeap();
      const days = m.getDayCount() === 30 ? 30 : 29;
      const baseLabel = LUNAR_MONTH_LABELS[monthNum] || `${monthNum}月`;
      months.push({
        month: monthNum,
        isLeapMonth,
        monthWithLeap,
        days,
        label: isLeapMonth ? `闰${baseLabel}` : baseLabel,
      });
    }

    const ganzhiLunarYear = ly.getSixtyCycle().getName();
    let ganzhiLichunYear = '';
    try {
      ganzhiLichunYear = SixtyCycleYear.fromYear(year).getSixtyCycle().getName();
    } catch {
      ganzhiLichunYear = ganzhiLunarYear;
    }

    return {
      year,
      ganzhiLunarYear,
      ganzhiLichunYear,
      leapMonth,
      months: months.length > 0 ? months : buildFallbackLunarMonths(),
      supported: true,
    };
  } catch {
    return {
      year,
      ganzhiLunarYear: '',
      ganzhiLichunYear: '',
      leapMonth: 0,
      months: buildFallbackLunarMonths(),
      supported: false,
    };
  }
}

function buildFallbackLunarMonths(): LunarMonthInfo[] {
  return Array.from({ length: 12 }, (_, idx) => {
    const month = idx + 1;
    return {
      month,
      isLeapMonth: false,
      monthWithLeap: month,
      days: 30,
      label: LUNAR_MONTH_LABELS[month] || `${month}月`,
    };
  });
}

export function getGanzhiForSolarDate(
  year: number,
  month: number,
  day: number,
  basis: SexagenaryBasis = 'lunar_new_year',
): { cycleYear: string; cycleIndex: number } | null {
  if (year < 1 || year > 9999) return null;
  try {
    const solar = SolarDay.fromYmd(year, month, day);
    const sc =
      basis === 'lichun'
        ? solar.getSixtyCycleDay().getYear()
        : solar.getLunarDay().getLunarMonth().getLunarYear().getSixtyCycle();
    return {
      cycleYear: sc.getName(),
      cycleIndex: sc.getIndex(),
    };
  } catch {
    return null;
  }
}

export function getGanzhiForLunarYear(year: number): {
  cycleYear: string;
  cycleIndex: number;
} | null {
  if (year < -1 || year > 9999 || year === 0) return null;
  try {
    const sc = LunarYear.fromYear(year).getSixtyCycle();
    return {
      cycleYear: sc.getName(),
      cycleIndex: sc.getIndex(),
    };
  } catch {
    return null;
  }
}

export function gregorianToLunarParts(parts: GregorianDateParts): LunarParts | null {
  if (!parts.month || !parts.day) return null;
  if (parts.year < 1 || parts.year > 9999) return null;
  if (!isValidGregorianDate(parts.year, parts.month, parts.day)) return null;
  try {
    const solar = SolarDay.fromYmd(parts.year, parts.month, parts.day);
    const lunar = solar.getLunarDay();
    const lm = lunar.getLunarMonth();
    return {
      year: lunar.getYear(),
      month: lm.getMonth(),
      isLeapMonth: lm.isLeap(),
      day: lunar.getDay(),
    };
  } catch {
    return null;
  }
}

export function lunarToGregorianParts(parts: LunarParts): GregorianDateParts | null {
  if (!parts.month || !parts.day) return null;
  if (parts.year < -1 || parts.year > 9999 || parts.year === 0) return null;
  try {
    const monthWithLeap = parts.isLeapMonth ? -Math.abs(parts.month) : Math.abs(parts.month);
    const lunar = LunarDay.fromYmd(parts.year, monthWithLeap, parts.day);
    const solar = lunar.getSolarDay();
    return {
      year: solar.getYear(),
      month: solar.getMonth(),
      day: solar.getDay(),
    };
  } catch {
    return null;
  }
}

export function computeRegnalGregorianYear(
  era: EraDefinition,
  yearInEra: number,
): number {
  return era.startYear + (yearInEra - 1);
}

/** 将农历分片换算为标准公历坐标字符串（YYYY / YYYY-MM / YYYY-MM-DD）。 */
export function resolveLunarGregorianCoordinate(
  lunar: LunarParts,
  precision: 'year' | 'month' | 'day',
): string | null {
  if (!Number.isInteger(lunar.year) || lunar.year === 0) return null;
  if (precision === 'day' && lunar.month && lunar.day) {
    const solar = lunarToGregorianParts(lunar);
    if (solar && solar.month && solar.day) {
      return formatGregorianIsoDate(solar.year, solar.month, solar.day, 'day');
    }
  }
  if (precision === 'month' && lunar.month) {
    const firstDay = lunarToGregorianParts({
      year: lunar.year,
      month: lunar.month,
      isLeapMonth: lunar.isLeapMonth,
      day: 1,
    });
    if (firstDay && firstDay.month) {
      return formatGregorianIsoDate(firstDay.year, firstDay.month, null, 'month');
    }
    return formatGregorianIsoDate(lunar.year, lunar.month, null, 'month');
  }
  return formatGregorianIsoDate(lunar.year, null, null, 'year');
}

function isoToSortTuple(iso: string | null | undefined): [number, number, number] | null {
  const p = parseGregorianIsoDate(iso);
  if (!p) return null;
  return [p.year, p.month ?? 1, p.day ?? 1];
}

/** 按公历坐标比较两个 CalendarDatePoint 的时间先后。 */
export function compareDatePoints(
  a: CalendarDatePoint,
  b: CalendarDatePoint,
): number | null {
  const isoA =
    a.calendar === 'gregorian'
      ? a.date
      : a.date ?? resolveLunarGregorianCoordinate(a.lunar, a.precision);
  const isoB =
    b.calendar === 'gregorian'
      ? b.date
      : b.date ?? resolveLunarGregorianCoordinate(b.lunar, b.precision);
  const ta = isoToSortTuple(isoA);
  const tb = isoToSortTuple(isoB);
  if (!ta || !tb) return null;
  if (ta[0] !== tb[0]) return ta[0] - tb[0];
  if (ta[1] !== tb[1]) return ta[1] - tb[1];
  return ta[2] - tb[2];
}
