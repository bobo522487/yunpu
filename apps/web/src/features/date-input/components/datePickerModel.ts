import {
  computeRegnalGregorianYear,
  getGanzhiForLunarYear,
  getGregorianDayOptions,
  type getLunarYearInfo,
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  lunarToGregorianParts,
  resolveEraForRegnalParts,
  TRADITIONAL_BRANCHES,
} from '../calendar-adapter';
import { finalizeGenealogyDate } from '../date-core';
import {
  formatLunarDayLabel,
  formatLunarMonthLabel,
  lookupImperialEraByGregorianYear,
  resolveThreeEraBand,
  toTraditionalEraYearLabel,
  type ThreeEraBand,
} from '../date-format';
import type {
  CalendarDatePoint,
  DatePrecision,
  DateTimeValue,
  GenealogyDate,
  GregorianParts,
  LunarParts,
  RegnalParts,
  TimeBranch,
} from '@yunpu/shared';
import { DYNASTIES, findEraById, findEraByName, REIGN_ERAS } from '../era-data';

export type PickerMode = 'gregorian' | 'chinese_lunisolar' | 'regnal';
export type PickerStep = 'y' | 'm' | 'd' | 's';
export type ReignEraItem = (typeof REIGN_ERAS)[number];
type LunarYearInfoResult = ReturnType<typeof getLunarYearInfo>;

interface EraBandTab {
  id: ThreeEraBand;
  label: string;
  title: string;
}

export const ERA_BAND_TABS: ReadonlyArray<EraBandTab> = [
  { id: 'modern', label: '建国后', title: '1949年10月1日及以后（公元纪年）' },
  { id: 'republic', label: '民国', title: '1912年–1949年9月（民国纪年）' },
  { id: 'imperial', label: '清及以前', title: '1911年及以前（朝代帝号纪年）' },
];

export const IMPERIAL_DYNASTIES = DYNASTIES.filter((d) => d.id !== 'republic');
export const MINGUO_ERA = REIGN_ERAS.find((e) => e.id === 'minguo')!;

export interface GridOption {
  key: string;
  label: string;
  hint?: string;
  isSelected?: boolean;
  isLeap?: boolean;
}

function resolveGregorianYmdFromValue(
  value: GenealogyDate | null,
): { year: number; month?: number | null; day?: number | null } | null {
  if (!value || value.kind !== 'date') return null;
  if (value.calendar === 'gregorian') {
    const p = value.parts as GregorianParts;
    return { year: p.year, month: p.month ?? null, day: p.day ?? null };
  }
  if (value.calendar === 'chinese_lunisolar') {
    const p = value.parts as LunarParts;
    if (value.precision === 'day' && p.month && p.day) {
      const solar = lunarToGregorianParts(p);
      if (solar) return solar;
    }
    return { year: p.year, month: p.month ?? null, day: p.day ?? null };
  }
  if (value.calendar === 'regnal') {
    const p = value.parts as RegnalParts;
    const era = resolveEraForRegnalParts(p);
    if (era) {
      return {
        year: computeRegnalGregorianYear(era, p.yearInEra),
        month: p.month ?? null,
        day: p.day ?? null,
      };
    }
  }
  return null;
}

export function deriveInitialBandAndMode(value: GenealogyDate | null): {
  band: ThreeEraBand;
  mode: PickerMode;
  dynastyId?: string;
  eraId?: string;
} {
  if (!value || value.kind !== 'date') {
    return { band: 'modern', mode: 'gregorian' };
  }
  const ymd = resolveGregorianYmdFromValue(value);
  const band = ymd ? resolveThreeEraBand(ymd.year, ymd.month, ymd.day) : 'modern';

  if (band === 'modern') {
    return {
      band: 'modern',
      mode: value.calendar === 'chinese_lunisolar' ? 'chinese_lunisolar' : 'gregorian',
    };
  }

  if (band === 'republic') {
    return {
      band: 'republic',
      mode: value.calendar === 'chinese_lunisolar' ? 'chinese_lunisolar' : 'regnal',
    };
  }

  // imperial (<= 1911)
  if (value.calendar === 'regnal') {
    const p = value.parts as RegnalParts;
    const found = findEraById(p.eraId) ?? findEraByName(p.eraName);
    if (found && found.dynastyId !== 'republic') {
      return {
        band: 'imperial',
        mode: 'regnal',
        dynastyId: found.dynastyId,
        eraId: found.id,
      };
    }
  }
  if (ymd) {
    const lookedUp = lookupImperialEraByGregorianYear(ymd.year);
    if (lookedUp) {
      return {
        band: 'imperial',
        mode: 'regnal',
        dynastyId: lookedUp.era.dynastyId,
        eraId: lookedUp.era.id,
      };
    }
  }
  return { band: 'imperial', mode: 'regnal' };
}

export function deriveInitialStep(value: GenealogyDate | null): PickerStep {
  if (!value || value.kind !== 'date') return 'y';
  if (value.precision === 'year') return 'm';
  if (value.precision === 'month') return 'd';
  if (value.precision === 'day' && !value.time) return 's';
  return 'y';
}

export function toCalendarDatePoint(value: GenealogyDate): CalendarDatePoint | null {
  if (value.kind !== 'date') return null;
  if (value.calendar === 'gregorian') {
    return {
      calendar: 'gregorian',
      precision: value.precision,
      parts: value.parts as GregorianParts,
    };
  }
  if (value.calendar === 'chinese_lunisolar') {
    return {
      calendar: 'chinese_lunisolar',
      precision: value.precision,
      parts: value.parts as LunarParts,
    };
  }
  if (value.calendar === 'regnal') {
    return {
      calendar: 'regnal',
      precision: value.precision,
      parts: value.parts as RegnalParts,
    };
  }
  return null;
}

interface BuildGenealogyDateInput {
  targetMode: PickerMode;
  targetBand: ThreeEraBand;
  year: number | null;
  month: number | null;
  isLeapMonth?: boolean;
  day: number | null;
  clockHour?: number | null;
  branch?: TimeBranch | null;
  era?: ReignEraItem;
}

/** 返回 null 表示清空日期；返回 undefined 表示缺少年号需跳过 onChange。 */
export function buildGenealogyDateFromSelection(
  input: BuildGenealogyDateInput,
): GenealogyDate | null | undefined {
  const { targetMode, targetBand } = input;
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

  if (targetMode === 'gregorian') {
    const safeDay =
      precision === 'day' && input.day !== null
        ? Math.min(
            input.day,
            input.month !== null
              ? getGregorianDayOptions(input.year, input.month).length || 31
              : 31,
          )
        : undefined;
    return finalizeGenealogyDate({
      schemaVersion: 1,
      kind: 'date',
      calendar: 'gregorian',
      qualifier: 'exact',
      precision,
      parts: {
        year: input.year,
        ...(input.month !== null ? { month: input.month } : {}),
        ...(safeDay !== undefined ? { day: safeDay } : {}),
      },
      ...(time ? { time } : {}),
    });
  }

  if (targetMode === 'chinese_lunisolar') {
    return finalizeGenealogyDate({
      schemaVersion: 1,
      kind: 'date',
      calendar: 'chinese_lunisolar',
      qualifier: 'exact',
      precision,
      parts: {
        year: input.year,
        ...(input.month !== null
          ? { month: input.month, isLeapMonth: Boolean(input.isLeapMonth) }
          : {}),
        ...(precision === 'day' && input.day !== null
          ? { day: Math.min(input.day, 30) }
          : {}),
      },
      ...(time ? { time } : {}),
    });
  }

  const era = targetBand === 'republic' ? MINGUO_ERA : input.era;
  if (!era) return undefined;
  const clampedYear =
    targetBand === 'republic'
      ? Math.max(1, Math.min(input.year, 38))
      : Math.max(1, Math.min(input.year, era.maxYear));
  const safeDay =
    precision === 'day' && input.day !== null
      ? targetBand === 'republic'
        ? Math.min(
            input.day,
            input.month !== null
              ? getGregorianDayOptions(1911 + clampedYear, input.month).length || 31
              : 31,
          )
        : Math.min(input.day, 30)
      : undefined;

  return finalizeGenealogyDate({
    schemaVersion: 1,
    kind: 'date',
    calendar: 'regnal',
    qualifier: 'exact',
    precision,
    parts: {
      dynastyId: era.dynastyId,
      eraId: era.id,
      eraName: era.eraName,
      yearInEra: clampedYear,
      ...(input.month !== null
        ? {
            month: input.month,
            isLeapMonth:
              targetBand === 'republic' ? false : Boolean(input.isLeapMonth),
          }
        : {}),
      ...(safeDay !== undefined ? { day: safeDay } : {}),
    },
    ...(time ? { time } : {}),
  });
}

export function buildYearGridOptions(params: {
  eraBand: ThreeEraBand;
  mode: PickerMode;
  selectedEra: ReignEraItem | undefined;
  selectedYear: number | null;
}): GridOption[] {
  const { eraBand, mode, selectedEra, selectedYear } = params;
  if (eraBand === 'modern') {
    const currentYear = new Date().getFullYear();
    const count = Math.max(1, currentYear - 1949 + 1);
    return Array.from({ length: count }, (_, i) => {
      const y = currentYear - i;
      const gz = getGanzhiForLunarYear(y)?.cycleYear ?? '';
      return {
        key: String(y),
        label: `${y}`,
        hint: gz,
        isSelected: selectedYear === y,
      };
    });
  }

  if (eraBand === 'republic') {
    // 民国元年（1912）至民国三十八年（1949）
    return Array.from({ length: 38 }, (_, i) => {
      const minguoY = 38 - i;
      const gYear = 1911 + minguoY;
      const gz = getGanzhiForLunarYear(gYear)?.cycleYear ?? '';
      const keyVal = mode === 'chinese_lunisolar' ? gYear : minguoY;
      return {
        key: String(keyVal),
        label: `民国${toTraditionalEraYearLabel(minguoY)}年`,
        hint: `${gYear} ${gz}`,
        isSelected: selectedYear === keyVal,
      };
    });
  }

  // 清及以前（<= 1911）：按所选朝代与帝号年号列出年次，双行标注公元 + 干支
  const max = Math.min(selectedEra?.maxYear ?? 60, 120);
  return Array.from({ length: max }, (_, i) => {
    const y = i + 1;
    const gYear = selectedEra
      ? computeRegnalGregorianYear(selectedEra, y)
      : null;
    const gz =
      gYear && gYear > 0 ? getGanzhiForLunarYear(gYear)?.cycleYear ?? '' : '';
    return {
      key: String(y),
      label: `${toTraditionalEraYearLabel(y)}年`,
      hint: gYear !== null ? `${gYear}${gz ? ` ${gz}` : ''}` : undefined,
      isSelected: selectedYear === y,
    };
  });
}

export function buildMonthGridOptions(params: {
  useGregorianMonthDay: boolean;
  eraBand: ThreeEraBand;
  selectedYear: number | null;
  mode: PickerMode;
  lunarInfo: LunarYearInfoResult | null;
  selectedMonth: number | null;
  selectedIsLeap: boolean;
}): GridOption[] {
  const {
    useGregorianMonthDay,
    eraBand,
    selectedYear,
    mode,
    lunarInfo,
    selectedMonth,
    selectedIsLeap,
  } = params;
  const list: GridOption[] = [];
  if (useGregorianMonthDay) {
    for (let m = 1; m <= 12; m += 1) {
      // 民国三十八年（1949）仅至 9 月；1949 年建国后从 10 月起
      if (eraBand === 'republic' && selectedYear === 38 && m >= 10) continue;
      if (eraBand === 'modern' && selectedYear === 1949 && m < 10) continue;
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
    if (mode === 'chinese_lunisolar' && lunarInfo?.leapMonth === m) {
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
  useGregorianMonthDay: boolean;
  selectedDay: number | null;
}): GridOption[] {
  const { dayCount, useGregorianMonthDay, selectedDay } = params;
  const list: GridOption[] = [];
  for (let d = 1; d <= dayCount; d += 1) {
    const label = useGregorianMonthDay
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
  useTraditionalHour: boolean;
  selectedClockHour: number | null;
  selectedBranch: TimeBranch | null;
}): GridOption[] {
  const { useTraditionalHour, selectedClockHour, selectedBranch } = params;
  const list: GridOption[] = [];
  if (!useTraditionalHour) {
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
  eraBand: ThreeEraBand;
  mode: PickerMode;
  selectedEra: ReignEraItem | undefined;
  useGregorianMonthDay: boolean;
  useTraditionalHour: boolean;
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
    eraBand,
    mode,
    selectedEra,
    useGregorianMonthDay,
    useTraditionalHour,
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
      : eraBand === 'republic'
        ? mode === 'chinese_lunisolar'
          ? `民国${toTraditionalEraYearLabel(selectedYear - 1911)}年`
          : `民国${toTraditionalEraYearLabel(selectedYear)}年`
        : eraBand === 'imperial'
          ? `${selectedEra?.eraName ?? ''}${toTraditionalEraYearLabel(selectedYear)}年`
          : `公元${selectedYear}年`;

  const monthCrumbLabel =
    selectedMonth === null
      ? '月'
      : useGregorianMonthDay
        ? `${selectedMonth}月`
        : formatLunarMonthLabel(selectedMonth, selectedIsLeap);

  const dayCrumbLabel =
    selectedDay === null
      ? '日'
      : useGregorianMonthDay
        ? `${selectedDay}日`
        : formatLunarDayLabel(selectedDay);

  const hourCrumbLabel = !useTraditionalHour
    ? selectedClockHour !== null
      ? `${selectedClockHour}时`
      : '时'
    : selectedBranch
      ? (TRADITIONAL_BRANCHES.find((b) => b.branch === selectedBranch)?.label ??
        '时')
      : '时';

  return { yearCrumbLabel, monthCrumbLabel, dayCrumbLabel, hourCrumbLabel };
}
