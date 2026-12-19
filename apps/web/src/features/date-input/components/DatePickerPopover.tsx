import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../../lib/utils';
import {
  getGregorianDayOptions,
  getLunarYearInfo,
} from '../calendar-adapter';
import { convertCalendarPoint } from '../date-core';
import {
  formatGenealogyDate,
  type ThreeEraBand,
} from '../date-format';
import type {
  GenealogyDate,
  GregorianParts,
  LunarParts,
  RegnalParts,
  TimeBranch,
} from '@yunpu/shared';
import { REIGN_ERAS } from '../era-data';
import {
  buildCrumbLabels,
  buildDayGridOptions,
  buildGenealogyDateFromSelection,
  buildHourGridOptions,
  buildMonthGridOptions,
  buildYearGridOptions,
  deriveInitialBandAndMode,
  deriveInitialStep,
  IMPERIAL_DYNASTIES,
  MINGUO_ERA,
  toCalendarDatePoint,
  type GridOption,
  type PickerMode,
  type PickerStep,
  type ReignEraItem,
} from './datePickerModel';
import { DatePickerPopoverHeader } from './DatePickerPopoverHeader';

export interface DatePickerPopoverProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  value: GenealogyDate | null;
  onChange: (value: GenealogyDate | null) => void;
  onClose: () => void;
  minYear?: number;
  maxYear?: number;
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
    era?: ReignEraItem;
  }) => {
    const result = buildGenealogyDateFromSelection({
      targetMode: next.mode ?? mode,
      targetBand: next.band ?? eraBand,
      year: next.year,
      month: next.month,
      isLeapMonth: next.isLeapMonth,
      day: next.day,
      clockHour: next.clockHour,
      branch: next.branch,
      era: next.era ?? selectedEra,
    });
    if (result !== undefined) {
      onChange(result);
    }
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
      const currentPoint = toCalendarDatePoint(value);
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
  const yearOptions = useMemo(
    () => buildYearGridOptions({ eraBand, mode, selectedEra, selectedYear }),
    [eraBand, mode, selectedEra, selectedYear],
  );

  const monthOptions = useMemo(
    () =>
      buildMonthGridOptions({
        useGregorianMonthDay,
        eraBand,
        selectedYear,
        mode,
        lunarInfo,
        selectedMonth,
        selectedIsLeap,
      }),
    [useGregorianMonthDay, eraBand, selectedYear, mode, lunarInfo, selectedMonth, selectedIsLeap],
  );

  const dayOptions = useMemo(
    () => buildDayGridOptions({ dayCount, useGregorianMonthDay, selectedDay }),
    [dayCount, useGregorianMonthDay, selectedDay],
  );

  const hourOptions = useMemo(
    () => buildHourGridOptions({ useTraditionalHour, selectedClockHour, selectedBranch }),
    [useTraditionalHour, selectedClockHour, selectedBranch],
  );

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

  const { yearCrumbLabel, monthCrumbLabel, dayCrumbLabel, hourCrumbLabel } =
    buildCrumbLabels({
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
    });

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
      <DatePickerPopoverHeader
        eraBand={eraBand}
        isLunarSub={isLunarSub}
        dynastyId={dynastyId}
        selectedEraId={selectedEra?.id ?? ''}
        dynastySelectOptions={dynastySelectOptions}
        eraSelectOptions={eraSelectOptions}
        activeStep={activeStep}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        selectedDay={selectedDay}
        selectedClockHour={selectedClockHour}
        selectedBranch={selectedBranch}
        yearCrumbLabel={yearCrumbLabel}
        monthCrumbLabel={monthCrumbLabel}
        dayCrumbLabel={dayCrumbLabel}
        hourCrumbLabel={hourCrumbLabel}
        onSwitchBand={handleSwitchBand}
        onSwitchSubCalendar={handleSwitchSubCalendar}
        onDynastyChange={handleDynastyChange}
        onEraChange={handleEraChange}
        onActiveStepChange={setActiveStep}
        onClearCurrentStep={handleClearCurrentStep}
      />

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
