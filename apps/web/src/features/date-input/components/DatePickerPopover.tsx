import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '../../../lib/utils';
import {
  getGanzhiForLunarYear,
  getGregorianDayOptions,
  getLunarYearInfo,
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  TRADITIONAL_BRANCHES,
} from '../calendar-adapter';
import { convertCalendarPoint, finalizeGenealogyDate } from '../date-core';
import {
  formatLunarDayLabel,
  formatLunarMonthLabel,
  hasLunarGanzhiFlag,
  toChineseYearDigits,
  toTraditionalEraYearLabel,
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
} from '../date.types';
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

const MODE_TABS: ReadonlyArray<{ id: PickerMode; label: string }> = [
  { id: 'gregorian', label: '公历' },
  { id: 'chinese_lunisolar', label: '农历' },
  { id: 'regnal', label: '年号' },
];

interface GridOption {
  key: string;
  label: string;
  hint?: string;
  isSelected?: boolean;
  isLeap?: boolean;
}

function deriveInitialMode(value: GenealogyDate | null): PickerMode {
  if (value?.kind === 'date') {
    if (value.calendar === 'chinese_lunisolar') return 'chinese_lunisolar';
    if (value.calendar === 'regnal') return 'regnal';
  }
  return 'gregorian';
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

  const [mode, setMode] = useState<PickerMode>('gregorian');
  const [activeStep, setActiveStep] = useState<PickerStep>('y');
  const [includeGanzhi, setIncludeGanzhi] = useState(false);

  // 年号两级选择
  const [dynastyId, setDynastyId] = useState<string>(DYNASTIES[1]?.id ?? 'qing');
  const [eraId, setEraId] = useState<string>(
    REIGN_ERAS.find((e) => e.dynastyId === 'qing')?.id ?? REIGN_ERAS[0]?.id ?? '',
  );

  // 浮层定位
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(
    null,
  );

  // 仅在浮层由关闭变为打开时初始化模式、干支与激活层级，避免点选写入时重置步骤
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    const initMode = deriveInitialMode(value);
    setMode(initMode);
    setActiveStep(deriveInitialStep(value));
    setIncludeGanzhi(hasLunarGanzhiFlag(value));

    if (value?.kind === 'date' && value.calendar === 'regnal') {
      const p = value.parts as RegnalParts;
      const found = findEraById(p.eraId) ?? findEraByName(p.eraName);
      if (found) {
        setDynastyId(found.dynastyId);
        setEraId(found.id);
      }
    }
  }, [open, value]);

  // 计算浮层位置（与 PlaceInput 保持一致的视口翻转与宽度策略）
  useEffect(() => {
    if (!open || !anchorEl) return;
    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 380), window.innerWidth - 24);
      const estimatedHeight = 320;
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

  const selectedEra = useMemo(
    () =>
      erasForDynasty.find((e) => e.id === eraId) ??
      erasForDynasty[0] ??
      REIGN_ERAS[0],
    [erasForDynasty, eraId],
  );

  // 从当前 value 派生已选年/月/日/时（若历法一致）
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
    const y = (activeDate.parts as RegnalParts).yearInEra;
    return Number.isInteger(y) ? y : null;
  }, [activeDate, mode]);

  const selectedMonth: number | null = useMemo(() => {
    if (!activeDate || activeDate.precision === 'year') return null;
    const m = (activeDate.parts as { month?: number | null }).month;
    return typeof m === 'number' && m >= 1 && m <= 12 ? m : null;
  }, [activeDate]);

  const selectedIsLeap = useMemo(() => {
    if (!activeDate || mode === 'gregorian') return false;
    return Boolean((activeDate.parts as LunarParts | RegnalParts).isLeapMonth);
  }, [activeDate, mode]);

  const selectedDay: number | null = useMemo(() => {
    if (!activeDate || activeDate.precision !== 'day') return null;
    const d = (activeDate.parts as { day?: number | null }).day;
    return typeof d === 'number' && d >= 1 && d <= 31 ? d : null;
  }, [activeDate]);

  const selectedClockHour: number | null =
    activeDate?.time?.type === 'clock' ? activeDate.time.hour : null;
  const selectedBranch: TimeBranch | null =
    activeDate?.time?.type === 'traditional_hour' ? activeDate.time.branch : null;

  const isLunarLike = mode === 'chinese_lunisolar' || mode === 'regnal';

  const lunarInfo = useMemo(() => {
    if (mode !== 'chinese_lunisolar' || selectedYear === null) return null;
    try {
      return getLunarYearInfo(selectedYear);
    } catch {
      return null;
    }
  }, [mode, selectedYear]);

  const dayCount = useMemo(() => {
    if (mode === 'gregorian') {
      if (selectedYear !== null && selectedMonth !== null) {
        return getGregorianDayOptions(selectedYear, selectedMonth).length || 31;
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
  }, [mode, selectedYear, selectedMonth, selectedIsLeap, lunarInfo]);

  // 组装并立即提交 GenealogyDate
  const emitDate = (next: {
    mode?: PickerMode;
    year: number | null;
    month: number | null;
    isLeapMonth?: boolean;
    day: number | null;
    clockHour?: number | null;
    branch?: TimeBranch | null;
    ganzhi?: boolean;
    era?: typeof selectedEra;
  }) => {
    const targetMode = next.mode ?? mode;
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
    if (targetMode === 'gregorian' && next.clockHour !== null && next.clockHour !== undefined) {
      time = { type: 'clock', hour: next.clockHour, minute: 0 };
    } else if (targetMode !== 'gregorian' && next.branch) {
      time = { type: 'traditional_hour', branch: next.branch };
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
      const useGanzhi = next.ganzhi ?? includeGanzhi;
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
          ...(useGanzhi ? { originalText: 'ganzhi' } : {}),
          ...(time ? { time } : {}),
        }),
      );
      return;
    }

    const era = next.era ?? selectedEra;
    if (!era) return;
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
          yearInEra: Math.max(1, Math.min(next.year, era.maxYear)),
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
  };

  // 模式切换：若已有结构化日期则尝试历法换算并立即同步
  const handleSwitchMode = (nextMode: PickerMode) => {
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
            const found =
              findEraById(res.point.parts.eraId) ??
              findEraByName(res.point.parts.eraName);
            if (found) {
              setDynastyId(found.dynastyId);
              setEraId(found.id);
            }
            emitDate({
              mode: 'regnal',
              era: found ?? selectedEra,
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

  // 候选项（当前年 -> 1800 年，约 227 年，农历每格双行带干支）
  const yearOptions = useMemo<GridOption[]>(() => {
    if (mode === 'regnal') {
      const max = Math.min(selectedEra?.maxYear ?? 60, 120);
      return Array.from({ length: max }, (_, i) => {
        const y = i + 1;
        return {
          key: String(y),
          label: `${toTraditionalEraYearLabel(y)}年`,
          isSelected: selectedYear === y,
        };
      });
    }
    const currentYear = new Date().getFullYear();
    const minGridYear = 1800;
    const count = Math.max(1, currentYear - minGridYear + 1);
    return Array.from({ length: count }, (_, i) => {
      const y = currentYear - i;
      if (mode === 'chinese_lunisolar') {
        const gz = getGanzhiForLunarYear(y)?.cycleYear ?? '';
        return {
          key: String(y),
          label: String(y),
          hint: gz,
          isSelected: selectedYear === y,
        };
      }
      return {
        key: String(y),
        label: String(y),
        isSelected: selectedYear === y,
      };
    });
  }, [mode, selectedEra, selectedYear]);

  const monthOptions = useMemo<GridOption[]>(() => {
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
  }, [mode, lunarInfo, selectedMonth, selectedIsLeap]);

  const dayOptions = useMemo<GridOption[]>(() => {
    const list: GridOption[] = [];
    for (let d = 1; d <= dayCount; d += 1) {
      const label = isLunarLike
        ? (LUNAR_DAY_LABELS[d - 1] ?? String(d))
        : `${d}日`;
      list.push({
        key: String(d),
        label,
        isSelected: selectedDay === d,
      });
    }
    return list;
  }, [dayCount, isLunarLike, selectedDay]);

  const hourOptions = useMemo<GridOption[]>(() => {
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
  }, [mode, selectedClockHour, selectedBranch]);

  const dynastySelectOptions = useMemo(
    () => DYNASTIES.map((d) => ({ value: d.id, label: d.name })),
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

  if (!open || !pos || typeof document === 'undefined') return null;

  const handleDynastyChange = (nextDynastyId: string) => {
    setDynastyId(nextDynastyId);
    const firstEra = REIGN_ERAS.find((e) => e.dynastyId === nextDynastyId);
    if (firstEra) {
      setEraId(firstEra.id);
      if (selectedYear !== null) {
        emitDate({
          mode: 'regnal',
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
        era: nextEra,
        year: Math.min(selectedYear, nextEra.maxYear),
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: selectedDay,
        branch: selectedBranch,
      });
    }
  };

  const handleToggleGanzhi = (checked: boolean) => {
    setIncludeGanzhi(checked);
    if (mode === 'chinese_lunisolar' && selectedYear !== null) {
      emitDate({
        mode: 'chinese_lunisolar',
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: selectedDay,
        branch: selectedBranch,
        ganzhi: checked,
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
        month: selectedMonth,
        isLeapMonth: false,
        day: selectedDay,
        clockHour: selectedClockHour,
        branch: selectedBranch,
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
    if (mode === 'gregorian') {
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
      : mode === 'gregorian'
        ? `${selectedYear}年`
        : mode === 'chinese_lunisolar'
          ? `${toChineseYearDigits(selectedYear)}年`
          : `${selectedEra?.eraName ?? ''}${toTraditionalEraYearLabel(selectedYear)}年`;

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
      ? 'grid-cols-4'
      : activeStep === 'm'
        ? 'grid-cols-4'
        : activeStep === 'd'
          ? 'grid-cols-5'
          : mode === 'gregorian'
            ? 'grid-cols-6'
            : 'grid-cols-4';

  const anchorWidth = anchorEl?.getBoundingClientRect().width ?? 380;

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
        width: Math.min(Math.max(anchorWidth, 380), window.innerWidth - 24),
      }}
      className="z-[130] rounded-lg border border-border bg-popover text-popover-foreground shadow-[var(--shadow-popover)] p-2.5 space-y-2"
    >
      {/* 1. 历法模式栏：公历（默认）/ 农历 / 年号 + 农历带干支 */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5 border border-border/60"
        >
          {MODE_TABS.map((t) => {
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSwitchMode(t.id)}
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

        {mode === 'chinese_lunisolar' && (
          <label
            title="农历年份后是否带干支，如「辛丑」"
            className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground hover:text-foreground cursor-pointer select-none shrink-0"
          >
            <input
              type="checkbox"
              checked={includeGanzhi}
              onChange={(e) => handleToggleGanzhi(e.target.checked)}
              className="rounded border-border accent-primary"
            />
            <span>带干支</span>
          </label>
        )}
      </div>

      {/* 2. 年号两级选择（仅年号模式） */}
      {mode === 'regnal' && (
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

      {/* 3. 可点击回退的面包屑条（与 PlaceInput 省 › 市 › 地区 完全同构） */}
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

      {/* 4. 全宽平铺候选网格（即点即生效，非末级自动推进下一级） */}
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
    </div>,
    document.body,
  );
};
