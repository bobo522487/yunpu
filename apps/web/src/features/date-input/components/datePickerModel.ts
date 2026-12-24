import {
  formatGregorianIsoDate,
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type CalendarType,
  type DatePrecision,
  type DateQualifier,
  type DateTimeValue,
  type GenealogyDate,
  type TimeBranch,
} from '@yunpu/shared';
import {
  getGanzhiForLunarYear,
  getGregorianDayOptions,
  type getLunarYearInfo,
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  resolveLunarGregorianCoordinate,
  TRADITIONAL_BRANCHES,
} from '../calendar-adapter';
import { finalizeGenealogyDate } from '../date-core';
import { formatLunarDayLabel, formatLunarMonthLabel } from '../date-format';

export type PickerMode = CalendarType;
export type PickerStep = 'y' | 'm' | 'd' | 's';
export type RangeSlot = 'start' | 'end';
type LunarYearInfoResult = ReturnType<typeof getLunarYearInfo>;

export interface CalendarTab {
  id: CalendarType;
  label: string;
  title: string;
}

export const CALENDAR_TABS: ReadonlyArray<CalendarTab> = [
  { id: 'gregorian', label: '公历', title: '公历（阳历）日期' },
  { id: 'lunar', label: '农历', title: '农历（传统干支/年号/月日时辰）' },
];

export const QUALIFIER_OPTIONS: ReadonlyArray<{
  id: DateQualifier;
  label: string;
}> = [
  { id: 'exact', label: '精确' },
  { id: 'about', label: '约' },
  { id: 'before', label: '以前' },
  { id: 'after', label: '以后' },
];

export const RANGE_QUALIFIER_LABEL = '范围';

export interface GridOption {
  key: string;
  label: string;
  hint?: string;
  isSelected?: boolean;
  isLeap?: boolean;
}

export function deriveInitialMode(value: GenealogyDate | null): PickerMode {
  if (!value) return 'gregorian';
  if (value.kind === 'date') return value.calendar;
  if (value.kind === 'range') return value.start.calendar;
  if (value.kind === 'phrase' && value.calendarHint === 'lunar') return 'lunar';
  return 'gregorian';
}

export function deriveInitialStep(value: GenealogyDate | null): PickerStep {
  if (!value || value.kind !== 'date') return 'y';
  if (value.precision === 'year') return 'm';
  if (value.precision === 'month') return 'd';
  if (value.precision === 'day' && !value.time) return 's';
  return 'y';
}

export function deriveInitialPointStep(
  point: CalendarDatePoint | null,
): 'y' | 'm' | 'd' {
  if (!point) return 'y';
  if (point.precision === 'year') return 'm';
  if (point.precision === 'month') return 'd';
  return 'y';
}

export function toCalendarDatePoint(value: GenealogyDate): CalendarDatePoint | null {
  if (value.kind !== 'date') return null;
  if (value.calendar === 'lunar') {
    return {
      calendar: 'lunar',
      precision: value.precision,
      ...(value.date ? { date: value.date } : {}),
      lunar: value.lunar,
    };
  }
  return {
    calendar: 'gregorian',
    precision: value.precision,
    date: value.date,
  };
}

export function buildCalendarDatePointFromSelection(input: {
  targetMode: PickerMode;
  year: number | null;
  month: number | null;
  isLeapMonth?: boolean;
  day: number | null;
}): CalendarDatePoint | null {
  if (input.year === null) return null;

  const precision: DatePrecision =
    input.month !== null && input.day !== null
      ? 'day'
      : input.month !== null
        ? 'month'
        : 'year';

  if (input.targetMode === 'gregorian') {
    const safeDay =
      precision === 'day' && input.day !== null
        ? Math.min(
            input.day,
            input.month !== null
              ? getGregorianDayOptions(input.year, input.month).length || 31
              : 31,
          )
        : undefined;
    return {
      calendar: 'gregorian',
      precision,
      date: formatGregorianIsoDate(input.year, input.month, safeDay, precision),
    };
  }

  const lunar = {
    year: input.year,
    ...(input.month !== null
      ? { month: input.month, isLeapMonth: Boolean(input.isLeapMonth) }
      : {}),
    ...(precision === 'day' && input.day !== null
      ? { day: Math.min(input.day, 30) }
      : {}),
  };
  const gregIso = resolveLunarGregorianCoordinate(lunar, precision);
  return {
    calendar: 'lunar',
    precision,
    ...(gregIso ? { date: gregIso } : {}),
    lunar,
  };
}

interface BuildGenealogyDateInput {
  targetMode: PickerMode;
  qualifier?: DateQualifier;
  year: number | null;
  month: number | null;
  isLeapMonth?: boolean;
  day: number | null;
  clockHour?: number | null;
  branch?: TimeBranch | null;
}

/** 返回 null 表示清空日期。 */
export function buildGenealogyDateFromSelection(
  input: BuildGenealogyDateInput,
): GenealogyDate | null {
  if (input.year === null) {
    return null;
  }

  const precision: DatePrecision =
    input.month !== null && input.day !== null
      ? 'day'
      : input.month !== null
        ? 'month'
        : 'year';

  let time: DateTimeValue | undefined;
  if (input.branch) {
    time = { type: 'traditional_hour', branch: input.branch };
  } else if (input.clockHour !== null && input.clockHour !== undefined) {
    time = { type: 'clock', hour: input.clockHour, minute: 0 };
  }

  if (input.targetMode === 'gregorian') {
    const safeDay =
      precision === 'day' && input.day !== null
        ? Math.min(
            input.day,
            input.month !== null
              ? getGregorianDayOptions(input.year, input.month).length || 31
              : 31,
          )
        : undefined;
    const iso = formatGregorianIsoDate(
      input.year,
      input.month,
      safeDay,
      precision,
    );
    return finalizeGenealogyDate({
      schemaVersion: 2,
      kind: 'date',
      calendar: 'gregorian',
      qualifier: input.qualifier ?? 'exact',
      precision,
      date: iso,
      ...(time ? { time } : {}),
    });
  }

  const lunar = {
    year: input.year,
    ...(input.month !== null
      ? { month: input.month, isLeapMonth: Boolean(input.isLeapMonth) }
      : {}),
    ...(precision === 'day' && input.day !== null
      ? { day: Math.min(input.day, 30) }
      : {}),
  };
  const gregIso = resolveLunarGregorianCoordinate(lunar, precision);

  return finalizeGenealogyDate({
    schemaVersion: 2,
    kind: 'date',
    calendar: 'lunar',
    qualifier: input.qualifier ?? 'exact',
    precision,
    ...(gregIso ? { date: gregIso } : {}),
    lunar,
    ...(time ? { time } : {}),
  });
}

export function buildYearGridOptions(params: {
  mode: PickerMode;
  selectedYear: number | null;
  minYear?: number;
  maxYear?: number;
}): GridOption[] {
  const { mode, selectedYear } = params;
  const currentYear = new Date().getFullYear();
  const topYear = Math.min(params.maxYear ?? currentYear, currentYear);
  const floorYear = Math.max(params.minYear ?? 1600, 1600);
  const bottomYear =
    selectedYear !== null && selectedYear < floorYear
      ? Math.max(params.minYear ?? selectedYear, selectedYear)
      : floorYear;
  const count = Math.max(1, topYear - bottomYear + 1);

  return Array.from({ length: count }, (_, i) => {
    const y = topYear - i;
    const gz =
      mode === 'lunar' && y > 0 ? (getGanzhiForLunarYear(y)?.cycleYear ?? '') : '';
    return {
      key: String(y),
      label: `${y}`,
      ...(gz ? { hint: gz } : {}),
      isSelected: selectedYear === y,
    };
  });
}

export function buildMonthGridOptions(params: {
  mode: PickerMode;
  lunarInfo: LunarYearInfoResult | null;
  selectedMonth: number | null;
  selectedIsLeap: boolean;
}): GridOption[] {
  const { mode, lunarInfo, selectedMonth, selectedIsLeap } = params;
  const list: GridOption[] = [];

  if (mode === 'gregorian') {
    for (let m = 1; m <= 12; m += 1) {
      list.push({
        key: String(m),
        label: `${m}月`,
        isSelected: selectedMonth === m && !selectedIsLeap,
      });
    }
    return list;
  }

  for (let m = 1; m <= 12; m += 1) {
    const fullLabel = LUNAR_MONTH_LABELS[m] ?? `${m}月`;
    list.push({
      key: `n:${m}`,
      label: fullLabel,
      isSelected: selectedMonth === m && !selectedIsLeap,
    });
    if (lunarInfo?.leapMonth === m) {
      list.push({
        key: `l:${m}`,
        label: `闰${fullLabel}`,
        isSelected: selectedMonth === m && selectedIsLeap,
        isLeap: true,
      });
    }
  }
  return list;
}

export function buildDayGridOptions(params: {
  dayCount: number;
  mode: PickerMode;
  selectedDay: number | null;
}): GridOption[] {
  const { dayCount, mode, selectedDay } = params;
  const list: GridOption[] = [];
  for (let d = 1; d <= dayCount; d += 1) {
    const label =
      mode === 'gregorian'
        ? `${d}日`
        : (LUNAR_DAY_LABELS[d - 1] ?? String(d));
    list.push({
      key: String(d),
      label,
      isSelected: selectedDay === d,
    });
  }
  return list;
}

export function buildHourGridOptions(params: {
  mode: PickerMode;
  selectedClockHour: number | null;
  selectedBranch: TimeBranch | null;
}): GridOption[] {
  const { mode, selectedClockHour, selectedBranch } = params;
  const list: GridOption[] = [];
  if (mode === 'gregorian') {
    for (let h = 0; h < 24; h += 1) {
      list.push({
        key: String(h),
        label: `${h}时`,
        isSelected: selectedClockHour === h,
      });
    }
    return list;
  }
  for (const b of TRADITIONAL_BRANCHES) {
    list.push({
      key: b.branch,
      label: b.label,
      hint: b.approxRange.replace('（跨日）', ''),
      isSelected: selectedBranch === b.branch,
    });
  }
  return list;
}

export function buildCrumbLabels(params: {
  mode: PickerMode;
  selectedYear: number | null;
  selectedMonth: number | null;
  selectedIsLeap: boolean;
  selectedDay: number | null;
  selectedClockHour: number | null;
  selectedBranch: TimeBranch | null;
}): {
  yearCrumbLabel: string;
  monthCrumbLabel: string;
  dayCrumbLabel: string;
  hourCrumbLabel: string;
} {
  const {
    mode,
    selectedYear,
    selectedMonth,
    selectedIsLeap,
    selectedDay,
    selectedClockHour,
    selectedBranch,
  } = params;

  const yearCrumbLabel =
    selectedYear === null
      ? '年'
      : selectedYear < 0
        ? `公元前${Math.abs(selectedYear)}年`
        : `${selectedYear}年`;

  const monthCrumbLabel =
    selectedMonth === null
      ? '月'
      : mode === 'gregorian'
        ? `${selectedMonth}月`
        : formatLunarMonthLabel(selectedMonth, selectedIsLeap);

  const dayCrumbLabel =
    selectedDay === null
      ? '日'
      : mode === 'gregorian'
        ? `${selectedDay}日`
        : formatLunarDayLabel(selectedDay);

  const hourCrumbLabel =
    mode === 'gregorian'
      ? selectedClockHour !== null
        ? `${selectedClockHour}时`
        : '时'
      : selectedBranch
        ? (TRADITIONAL_BRANCHES.find((b) => b.branch === selectedBranch)?.label ?? '时')
        : '时';

  return { yearCrumbLabel, monthCrumbLabel, dayCrumbLabel, hourCrumbLabel };
}

export function extractPointSelectedFields(
  point: CalendarDatePoint | null,
): {
  year: number | null;
  month: number | null;
  isLeap: boolean;
  day: number | null;
} {
  if (!point) {
    return { year: null, month: null, isLeap: false, day: null };
  }
  if (point.calendar === 'lunar') {
    const l = point.lunar;
    return {
      year: Number.isInteger(l.year) ? l.year : null,
      month:
        point.precision !== 'year' &&
        typeof l.month === 'number' &&
        l.month >= 1 &&
        l.month <= 12
          ? l.month
          : null,
      isLeap: Boolean(l.isLeapMonth),
      day:
        point.precision === 'day' &&
        typeof l.day === 'number' &&
        l.day >= 1 &&
        l.day <= 30
          ? l.day
          : null,
    };
  }
  const parsed = parseGregorianIsoDate(point.date);
  if (!parsed) {
    return { year: null, month: null, isLeap: false, day: null };
  }
  return {
    year: parsed.year,
    month: point.precision !== 'year' && parsed.month ? parsed.month : null,
    isLeap: false,
    day: point.precision === 'day' && parsed.day ? parsed.day : null,
  };
}

export function extractSelectedFields(
  activeDate: Extract<GenealogyDate, { kind: 'date' }> | null,
): {
  year: number | null;
  month: number | null;
  isLeap: boolean;
  day: number | null;
} {
  if (!activeDate) {
    return { year: null, month: null, isLeap: false, day: null };
  }
  if (activeDate.calendar === 'lunar') {
    const l = activeDate.lunar;
    return {
      year: Number.isInteger(l.year) ? l.year : null,
      month:
        activeDate.precision !== 'year' &&
        typeof l.month === 'number' &&
        l.month >= 1 &&
        l.month <= 12
          ? l.month
          : null,
      isLeap: Boolean(l.isLeapMonth),
      day:
        activeDate.precision === 'day' &&
        typeof l.day === 'number' &&
        l.day >= 1 &&
        l.day <= 30
          ? l.day
          : null,
    };
  }
  const parsed = parseGregorianIsoDate(activeDate.date);
  if (!parsed) {
    return { year: null, month: null, isLeap: false, day: null };
  }
  return {
    year: parsed.year,
    month: activeDate.precision !== 'year' && parsed.month ? parsed.month : null,
    isLeap: false,
    day: activeDate.precision === 'day' && parsed.day ? parsed.day : null,
  };
}
