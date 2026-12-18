import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '../../../lib/utils';
import {
  computeRegnalGregorianYear,
  getGanzhiForLunarYear,
  getGregorianDayOptions,
  getLunarYearInfo,
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  lunarToGregorianParts,
  resolveEraForRegnalParts,
  TRADITIONAL_BRANCHES,
} from '../calendar-adapter';
import { convertCalendarPoint, finalizeGenealogyDate } from '../date-core';
import {
  formatGenealogyDate,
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

type PickerMode = 'gregorian' | 'chinese_lunisolar' | 'regnal';
type PickerStep = 'y' | 'm' | 'd' | 's';

export interface DatePickerPopoverProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  value: GenealogyDate | null;
  onChange: (value: GenealogyDate | null) => void;
  onClose: () => void;
  minYear?: number;
  maxYear?: number;
}

const ERA_BAND_TABS: ReadonlyArray<{
  id: ThreeEraBand;
  label: string;
  title: string;
}> = [
  { id: 'modern', label: '建国后', title: '1949年10月1日及以后（公元纪年）' },
  { id: 'republic', label: '民国', title: '1912年–1949年9月（民国纪年）' },
  { id: 'imperial', label: '清及以前', title: '1911年及以前（朝代帝号纪年）' },
];

const IMPERIAL_DYNASTIES = DYNASTIES.filter((d) => d.id !== 'republic');
const MINGUO_ERA = REIGN_ERAS.find((e) => e.id === 'minguo')!;

interface GridOption {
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

function deriveInitialBandAndMode(value: GenealogyDate | null): {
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

function deriveInitialStep(value: GenealogyDate | null): PickerStep {
  if (!value || value.kind !== 'date') return 'y';
  if (value.precision === 'year') return 'm';
  if (value.precision === 'month') return 'd';
  if (value.precision === 'day' && !value.time) return 's';
  return 'y';
}

export const DatePickerPopover: React.FC<DatePickerPopoverProps> = ({
  open,
  anchorEl,
  value,
  onChange,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);

  const [eraBand, setEraBand] = useState<ThreeEraBand>('modern');
  const [mode, setMode] = useState<PickerMode>('gregorian');
  const [activeStep, setActiveStep] = useState<PickerStep>('y');

  // 清及以前：朝代 + 帝号年号两级选择
  const [dynastyId, setDynastyId] = useState<string>(
    IMPERIAL_DYNASTIES[0]?.id ?? 'qing',
  );
  const [eraId, setEraId] = useState<string>(
    REIGN_ERAS.find((e) => e.dynastyId === 'qing')?.id ?? REIGN_ERAS[0]?.id ?? '',
  );

  // 浮层定位
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(
    null,
  );

  // 仅在浮层由关闭变为打开时初始化三段纪年分区与激活层级
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    const init = deriveInitialBandAndMode(value);
    setEraBand(init.band);
    setMode(init.mode);
    setActiveStep(deriveInitialStep(value));
    if (init.dynastyId) setDynastyId(init.dynastyId);
    if (init.eraId) setEraId(init.eraId);
  }, [open, value]);

  // 计算浮层位置
  useEffect(() => {
    if (!open || !anchorEl) return;
    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 392), window.innerWidth - 24);
      const estimatedHeight = 348;
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const left = Math.max(
        12,
        Math.min(rect.left, window.innerWidth - width - 12),
      );
      if (spaceBelow >= estimatedHeight || spaceBelow >= spaceAbove) {
        setPos({ left, top: rect.bottom + 6 });
      } else {
        setPos({ left, bottom: window.innerHeight - rect.top + 6 });
      }
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorEl]);

  // 点击外部或按 Esc 关闭
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      if (
        target instanceof Element &&
        target.closest('[data-slot="select-content"]')
      ) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, anchorEl, onClose]);

  const erasForDynasty = useMemo(
    () => REIGN_ERAS.filter((e) => e.dynastyId === dynastyId),
    [dynastyId],
  );

  const selectedEra = useMemo(() => {
    if (eraBand === 'republic') return MINGUO_ERA;
    return (
      erasForDynasty.find((e) => e.id === eraId) ??
      erasForDynasty[0] ??
      REIGN_ERAS[1] ??
      REIGN_ERAS[0]
    );
  }, [eraBand, erasForDynasty, eraId]);

  const activeDate =
    value?.kind === 'date' && value.calendar === mode ? value : null;

  const selectedYear: number | null = useMemo(() => {
    if (!activeDate) return null;
    if (mode === 'gregorian') {
      const y = (activeDate.parts as GregorianParts).year;
      return Number.isInteger(y) ? y : null;
    }
    if (mode === 'chinese_lunisolar') {
      const y = (activeDate.parts as LunarParts).year;
      return Number.isInteger(y) ? y : null;
    }
    const p = activeDate.parts as RegnalParts;
    if (eraBand === 'republic' && p.eraId !== 'minguo') return null;
    if (eraBand === 'imperial' && p.eraId === 'minguo') return null;
    return Number.isInteger(p.yearInEra) ? p.yearInEra : null;
  }, [activeDate, mode, eraBand]);

  const selectedMonth: number | null = useMemo(() => {
    if (!activeDate || activeDate.precision === 'year') return null;
    const m = (activeDate.parts as { month?: number | null }).month;
    return typeof m === 'number' && m >= 1 && m <= 12 ? m : null;
  }, [activeDate]);

  const selectedIsLeap = useMemo(() => {
    if (!activeDate || mode === 'gregorian') return false;
    if (eraBand === 'republic' && mode === 'regnal') return false;
    return Boolean((activeDate.parts as LunarParts | RegnalParts).isLeapMonth);
  }, [activeDate, mode, eraBand]);

  const selectedDay: number | null = useMemo(() => {
    if (!activeDate || activeDate.precision !== 'day') return null;
    const d = (activeDate.parts as { day?: number | null }).day;
    return typeof d === 'number' && d >= 1 && d <= 31 ? d : null;
  }, [activeDate]);

  const selectedClockHour: number | null =
    activeDate?.time?.type === 'clock' ? activeDate.time.hour : null;
  const selectedBranch: TimeBranch | null =
    activeDate?.time?.type === 'traditional_hour' ? activeDate.time.branch : null;

  // 民国公历模式下月日走公历（1月..12月、1日..31日），其余年号/农历模式走农历月日
  const useGregorianMonthDay =
    mode === 'gregorian' || (eraBand === 'republic' && mode === 'regnal');
  const useTraditionalHour = !useGregorianMonthDay || eraBand !== 'modern';

  const lunarInfo = useMemo(() => {
    if (mode !== 'chinese_lunisolar' || selectedYear === null) return null;
    try {
      return getLunarYearInfo(selectedYear);
    } catch {
      return null;
    }
  }, [mode, selectedYear]);

  const dayCount = useMemo(() => {
    if (useGregorianMonthDay) {
      const gYear =
        eraBand === 'republic' && mode === 'regnal' && selectedYear !== null
          ? 1911 + selectedYear
          : selectedYear;
      if (gYear !== null && selectedMonth !== null) {
        return getGregorianDayOptions(gYear, selectedMonth).length || 31;
      }
      return 31;
    }
    if (mode === 'chinese_lunisolar' && lunarInfo && selectedMonth !== null) {
      const found = lunarInfo.months.find(
        (m) => m.month === selectedMonth && m.isLeapMonth === selectedIsLeap,
      );
      if (found) return found.days;
    }
    return 30;
  }, [useGregorianMonthDay, eraBand, mode, selectedYear, selectedMonth, selectedIsLeap, lunarInfo]);

  // 组装并立即提交 GenealogyDate
  const emitDate = (next: {
    mode?: PickerMode;
    band?: ThreeEraBand;
    year: number | null;
    month: number | null;
    isLeapMonth?: boolean;
    day: number | null;
    clockHour?: number | null;
    branch?: TimeBranch | null;
    era?: typeof selectedEra;
  }) => {
    const targetMode = next.mode ?? mode;
    const targetBand = next.band ?? eraBand;
    if (next.year === null) {
      onChange(null);
      return;
    }
    const precision: DatePrecision =
      next.month !== null && next.day !== null
        ? 'day'
        : next.month !== null
          ? 'month'
          : 'year';

    let time: DateTimeValue | undefined;
    if (next.branch) {
      time = { type: 'traditional_hour', branch: next.branch };
    } else if (next.clockHour !== null && next.clockHour !== undefined) {
      time = { type: 'clock', hour: next.clockHour, minute: 0 };
    }

    if (targetMode === 'gregorian') {
      const safeDay =
        precision === 'day' && next.day !== null
          ? Math.min(
              next.day,
              next.month !== null
                ? getGregorianDayOptions(next.year, next.month).length || 31
                : 31,
            )
          : undefined;
      onChange(
        finalizeGenealogyDate({
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision,
          parts: {
            year: next.year,
            ...(next.month !== null ? { month: next.month } : {}),
            ...(safeDay !== undefined ? { day: safeDay } : {}),
          },
          ...(time ? { time } : {}),
        }),
      );
      return;
    }

    if (targetMode === 'chinese_lunisolar') {
      onChange(
        finalizeGenealogyDate({
          schemaVersion: 1,
          kind: 'date',
          calendar: 'chinese_lunisolar',
          qualifier: 'exact',
          precision,
          parts: {
            year: next.year,
            ...(next.month !== null
              ? { month: next.month, isLeapMonth: Boolean(next.isLeapMonth) }
              : {}),
            ...(precision === 'day' && next.day !== null
              ? { day: Math.min(next.day, 30) }
              : {}),
          },
          ...(time ? { time } : {}),
        }),
      );
      return;
    }

    const era = targetBand === 'republic' ? MINGUO_ERA : next.era ?? selectedEra;
    if (!era) return;
    const clampedYear =
      targetBand === 'republic'
        ? Math.max(1, Math.min(next.year, 38))
        : Math.max(1, Math.min(next.year, era.maxYear));
    const safeDay =
      precision === 'day' && next.day !== null
        ? targetBand === 'republic'
          ? Math.min(
              next.day,
              next.month !== null
                ? getGregorianDayOptions(1911 + clampedYear, next.month).length || 31
                : 31,
            )
          : Math.min(next.day, 30)
        : undefined;

    onChange(
      finalizeGenealogyDate({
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
          ...(next.month !== null
            ? {
                month: next.month,
                isLeapMonth:
                  targetBand === 'republic' ? false : Boolean(next.isLeapMonth),
              }
            : {}),
          ...(safeDay !== undefined ? { day: safeDay } : {}),
        },
        ...(time ? { time } : {}),
      }),
    );
  };

  // 切换三段纪年分区
  const handleSwitchBand = (nextBand: ThreeEraBand) => {
    if (nextBand === eraBand) return;
    setEraBand(nextBand);
    if (nextBand === 'modern') {
      setMode('gregorian');
    } else if (nextBand === 'republic') {
      setMode('regnal');
    } else {
      setMode('regnal');
    }
    setActiveStep('y');
  };

  // 在「建国后」或「民国」段内切换公历 / 农历录入
  const handleSwitchSubCalendar = (sub: 'solar' | 'lunar') => {
    const nextMode: PickerMode =
      sub === 'lunar'
        ? 'chinese_lunisolar'
        : eraBand === 'republic'
          ? 'regnal'
          : 'gregorian';
    if (nextMode === mode) return;
    setMode(nextMode);

    if (value?.kind === 'date') {
      const currentPoint: CalendarDatePoint | null =
        value.calendar === 'gregorian'
          ? {
              calendar: 'gregorian',
              precision: value.precision,
              parts: value.parts as GregorianParts,
            }
          : value.calendar === 'chinese_lunisolar'
            ? {
                calendar: 'chinese_lunisolar',
                precision: value.precision,
                parts: value.parts as LunarParts,
              }
            : value.calendar === 'regnal'
              ? {
                  calendar: 'regnal',
                  precision: value.precision,
                  parts: value.parts as RegnalParts,
                }
              : null;

      if (currentPoint) {
        const res = convertCalendarPoint(currentPoint, nextMode);
        if (res.carried) {
          if (res.point.calendar === 'gregorian') {
            emitDate({
              mode: 'gregorian',
              band: eraBand,
              year: res.point.parts.year,
              month: res.point.parts.month ?? null,
              day: res.point.parts.day ?? null,
              clockHour: value.time?.type === 'clock' ? value.time.hour : null,
            });
            return;
          }
          if (res.point.calendar === 'chinese_lunisolar') {
            emitDate({
              mode: 'chinese_lunisolar',
              band: eraBand,
              year: res.point.parts.year,
              month: res.point.parts.month ?? null,
              isLeapMonth: Boolean(res.point.parts.isLeapMonth),
              day: res.point.parts.day ?? null,
              branch:
                value.time?.type === 'traditional_hour'
                  ? value.time.branch
                  : null,
            });
            return;
          }
          if (res.point.calendar === 'regnal') {
            emitDate({
              mode: 'regnal',
              band: eraBand,
              era: eraBand === 'republic' ? MINGUO_ERA : selectedEra,
              year: res.point.parts.yearInEra,
              month: res.point.parts.month ?? null,
              isLeapMonth: Boolean(res.point.parts.isLeapMonth),
              day: res.point.parts.day ?? null,
              branch:
                value.time?.type === 'traditional_hour'
                  ? value.time.branch
                  : null,
            });
            return;
          }
        }
      }
    }
    setActiveStep('y');
  };

  // 年份候选网格（严格按三段纪年区间呈现，附带公元与干支提示）
  const yearOptions = useMemo<GridOption[]>(() => {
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
  }, [eraBand, mode, selectedEra, selectedYear]);

  const monthOptions = useMemo<GridOption[]>(() => {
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
  }, [useGregorianMonthDay, eraBand, selectedYear, mode, lunarInfo, selectedMonth, selectedIsLeap]);

  const dayOptions = useMemo<GridOption[]>(() => {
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
  }, [dayCount, useGregorianMonthDay, selectedDay]);

  const hourOptions = useMemo<GridOption[]>(() => {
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
  }, [useTraditionalHour, selectedClockHour, selectedBranch]);

  const dynastySelectOptions = useMemo(
    () => IMPERIAL_DYNASTIES.map((d) => ({ value: d.id, label: d.name })),
    [],
  );

  const eraSelectOptions = useMemo(
    () =>
      erasForDynasty.map((e) => ({
        value: e.id,
        label: `${e.eraName} · ${e.ruler}`,
      })),
    [erasForDynasty],
  );

  const threeEraPreview = useMemo(
    () => (value ? formatGenealogyDate(value, { style: 'three_era' }) : ''),
    [value],
  );

  if (!open || !pos || typeof document === 'undefined') return null;

  const handleDynastyChange = (nextDynastyId: string) => {
    setDynastyId(nextDynastyId);
    const firstEra = REIGN_ERAS.find((e) => e.dynastyId === nextDynastyId);
    if (firstEra) {
      setEraId(firstEra.id);
      if (selectedYear !== null) {
        emitDate({
          mode: 'regnal',
          band: 'imperial',
          era: firstEra,
          year: Math.min(selectedYear, firstEra.maxYear),
          month: selectedMonth,
          isLeapMonth: selectedIsLeap,
          day: selectedDay,
          branch: selectedBranch,
        });
      }
    }
  };

  const handleEraChange = (nextEraId: string) => {
    setEraId(nextEraId);
    const nextEra = erasForDynasty.find((e) => e.id === nextEraId);
    if (nextEra && selectedYear !== null) {
      emitDate({
        mode: 'regnal',
        band: 'imperial',
        era: nextEra,
        year: Math.min(selectedYear, nextEra.maxYear),
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: selectedDay,
        branch: selectedBranch,
      });
    }
  };

  const handleClearCurrentStep = () => {
    if (activeStep === 'y') {
      onChange(null);
      return;
    }
    if (activeStep === 'm') {
      emitDate({ year: selectedYear, month: null, day: null });
      return;
    }
    if (activeStep === 'd') {
      emitDate({
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: null,
      });
      return;
    }
    emitDate({
      year: selectedYear,
      month: selectedMonth,
      isLeapMonth: selectedIsLeap,
      day: selectedDay,
      clockHour: null,
      branch: null,
    });
    onClose();
  };

  const handleSelectOption = (opt: GridOption) => {
    if (activeStep === 'y') {
      const y = Number(opt.key);
      emitDate({
        year: y,
        month: null,
        isLeapMonth: false,
        day: null,
        clockHour: null,
        branch: null,
      });
      setActiveStep('m');
      return;
    }
    if (activeStep === 'm') {
      const isLeap = opt.key.startsWith('l:');
      const m = Number(opt.key.includes(':') ? opt.key.slice(2) : opt.key);
      emitDate({
        year: selectedYear,
        month: m,
        isLeapMonth: isLeap,
        day: selectedDay,
        clockHour: selectedClockHour,
        branch: selectedBranch,
      });
      setActiveStep('d');
      return;
    }
    if (activeStep === 'd') {
      const d = Number(opt.key);
      emitDate({
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: d,
        clockHour: selectedClockHour,
        branch: selectedBranch,
      });
      setActiveStep('s');
      return;
    }
    if (!useTraditionalHour) {
      emitDate({
        year: selectedYear,
        month: selectedMonth,
        day: selectedDay,
        clockHour: Number(opt.key),
      });
    } else {
      emitDate({
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: selectedDay,
        branch: opt.key as TimeBranch,
      });
    }
    onClose();
  };

  // 面包屑展示文案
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

  const activeGridOptions =
    activeStep === 'y'
      ? yearOptions
      : activeStep === 'm'
        ? monthOptions
        : activeStep === 'd'
          ? dayOptions
          : hourOptions;

  const activeGridColsClass =
    activeStep === 'y'
      ? eraBand === 'republic'
        ? 'grid-cols-3'
        : 'grid-cols-4'
      : activeStep === 'm'
        ? 'grid-cols-4'
        : activeStep === 'd'
          ? 'grid-cols-5'
          : !useTraditionalHour
            ? 'grid-cols-6'
            : 'grid-cols-4';

  const anchorWidth = anchorEl?.getBoundingClientRect().width ?? 392;
  const isLunarSub = mode === 'chinese_lunisolar';

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="选择日期"
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        bottom: pos.bottom,
        width: Math.min(Math.max(anchorWidth, 392), window.innerWidth - 24),
      }}
      className="z-[130] rounded-lg border border-border bg-popover text-popover-foreground shadow-[var(--shadow-popover)] p-2.5 space-y-2"
    >
      {/* 1. 三段纪年分期栏 + 建国后/民国段内公历/农历切换 */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="三段纪年分期"
          className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5 border border-border/60"
        >
          {ERA_BAND_TABS.map((t) => {
            const active = eraBand === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                title={t.title}
                aria-selected={active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSwitchBand(t.id)}
                className={cn(
                  'px-2.5 py-0.5 rounded text-[12.5px] transition-colors cursor-pointer',
                  active
                    ? 'bg-card text-foreground font-semibold shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {eraBand !== 'imperial' && (
          <div
            role="group"
            aria-label="历法录入方式"
            className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5 border border-border/60 shrink-0"
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSwitchSubCalendar('solar')}
              className={cn(
                'px-2 py-0.5 rounded text-[11.5px] transition-colors cursor-pointer',
                !isLunarSub
                  ? 'bg-card text-foreground font-medium shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              公历
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSwitchSubCalendar('lunar')}
              className={cn(
                'px-2 py-0.5 rounded text-[11.5px] transition-colors cursor-pointer',
                isLunarSub
                  ? 'bg-card text-foreground font-medium shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              农历
            </button>
          </div>
        )}
      </div>

      {/* 2. 清及以前：朝代 + 帝号年号两级选择 */}
      {eraBand === 'imperial' && (
        <div className="grid grid-cols-2 gap-2">
          <FormSelect
            aria-label="朝代"
            size="sm"
            columns={4}
            value={dynastyId}
            onValueChange={handleDynastyChange}
            options={dynastySelectOptions}
          />
          <FormSelect
            aria-label="年号"
            size="sm"
            columns={2}
            value={selectedEra?.id ?? ''}
            onValueChange={handleEraChange}
            options={eraSelectOptions}
          />
        </div>
      )}

      {/* 3. 可点击回退的面包屑条 */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/60">
        <div className="flex items-center flex-wrap gap-1 text-[12.5px] min-w-0">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveStep('y')}
            className={cn(
              'px-2 py-0.5 rounded-md transition-colors cursor-pointer tabular-nums',
              activeStep === 'y'
                ? 'bg-primary text-primary-foreground font-medium'
                : 'text-foreground hover:bg-[var(--surface-hover)] font-medium',
            )}
          >
            {yearCrumbLabel}
          </button>

          {selectedYear !== null && (
            <>
              <ChevronRight
                size={12}
                className="text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setActiveStep('m')}
                className={cn(
                  'px-2 py-0.5 rounded-md transition-colors cursor-pointer tabular-nums',
                  activeStep === 'm'
                    ? 'bg-primary text-primary-foreground font-medium'
                    : selectedMonth !== null
                      ? 'text-foreground hover:bg-[var(--surface-hover)] font-medium'
                      : 'text-muted-foreground hover:bg-[var(--surface-hover)]',
                )}
              >
                {monthCrumbLabel}
              </button>
            </>
          )}

          {selectedYear !== null && selectedMonth !== null && (
            <>
              <ChevronRight
                size={12}
                className="text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setActiveStep('d')}
                className={cn(
                  'px-2 py-0.5 rounded-md transition-colors cursor-pointer tabular-nums',
                  activeStep === 'd'
                    ? 'bg-primary text-primary-foreground font-medium'
                    : selectedDay !== null
                      ? 'text-foreground hover:bg-[var(--surface-hover)] font-medium'
                      : 'text-muted-foreground hover:bg-[var(--surface-hover)]',
                )}
              >
                {dayCrumbLabel}
              </button>
            </>
          )}

          {selectedYear !== null && selectedMonth !== null && selectedDay !== null && (
            <>
              <ChevronRight
                size={12}
                className="text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setActiveStep('s')}
                className={cn(
                  'px-2 py-0.5 rounded-md transition-colors cursor-pointer tabular-nums',
                  activeStep === 's'
                    ? 'bg-primary text-primary-foreground font-medium'
                    : selectedClockHour !== null || selectedBranch !== null
                      ? 'text-foreground hover:bg-[var(--surface-hover)] font-medium'
                      : 'text-muted-foreground hover:bg-[var(--surface-hover)]',
                )}
              >
                {hourCrumbLabel}
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleClearCurrentStep}
          className="px-2 py-0.5 rounded-md text-[12px] text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer shrink-0"
        >
          不填
        </button>
      </div>

      {/* 4. 全宽平铺候选网格 */}
      <div
        className={cn(
          'grid gap-1 max-h-60 overflow-y-auto pr-0.5',
          activeGridColsClass,
        )}
      >
        {activeGridOptions.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleSelectOption(opt)}
            className={cn(
              'flex flex-col items-center justify-center rounded-md px-1.5 py-1.5 transition-colors cursor-pointer tabular-nums',
              opt.isSelected
                ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                : opt.isLeap
                  ? 'bg-primary/8 text-primary hover:bg-primary/15 font-medium'
                  : 'text-foreground hover:bg-[var(--surface-hover)]',
            )}
          >
            <span className="text-[13px] leading-tight">{opt.label}</span>
            {opt.hint && (
              <span
                className={cn(
                  'text-[11px] leading-tight mt-0.5',
                  opt.isSelected
                    ? 'text-primary-foreground/85'
                    : 'text-muted-foreground',
                )}
              >
                {opt.hint}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* 5. 三段纪年实时预览条 */}
      {threeEraPreview && (
        <div className="pt-1.5 border-t border-border/60 flex items-center justify-between gap-2 text-[12px]">
          <span className="text-muted-foreground shrink-0">三段纪年</span>
          <span className="font-medium text-foreground truncate tabular-nums">
            {threeEraPreview}
          </span>
        </div>
      )}
    </div>,
    document.body,
  );
};
