import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type DateQualifier,
  type GenealogyDate,
  type TimeBranch,
} from '@yunpu/shared';
import { cn } from '../../../lib/utils';
import {
  compareDatePoints,
  getGregorianDayOptions,
  getLunarYearInfo,
} from '../calendar-adapter';
import { convertCalendarPoint, finalizeGenealogyDate } from '../date-core';
import { formatGenealogyDate } from '../date-format';
import {
  buildCalendarDatePointFromSelection,
  buildCrumbLabels,
  buildDayGridOptions,
  buildGenealogyDateFromSelection,
  buildHourGridOptions,
  buildMonthGridOptions,
  buildYearGridOptions,
  deriveInitialMode,
  deriveInitialPointStep,
  deriveInitialStep,
  extractPointSelectedFields,
  extractSelectedFields,
  toCalendarDatePoint,
  type GridOption,
  type PickerMode,
  type PickerStep,
  type RangeSlot,
} from './datePickerModel';
import { DatePickerPopoverHeader } from './DatePickerPopoverHeader';

export interface DatePickerPopoverProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  value: GenealogyDate | null;
  onChange: (value: GenealogyDate | null) => void;
  onClose: () => void;
  allowRange?: boolean;
  minYear?: number;
  maxYear?: number;
}

export const DatePickerPopover: React.FC<DatePickerPopoverProps> = ({
  open,
  anchorEl,
  value,
  onChange,
  onClose,
  allowRange = true,
  minYear,
  maxYear,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);

  const [mode, setMode] = useState<PickerMode>('gregorian');
  const [qualifier, setQualifier] = useState<DateQualifier>('exact');
  const [activeStep, setActiveStep] = useState<PickerStep>('y');

  const [isRangeMode, setIsRangeMode] = useState(false);
  const [rangeSlot, setRangeSlot] = useState<RangeSlot>('start');
  const [rangeStart, setRangeStart] = useState<CalendarDatePoint | null>(null);
  const [rangeEnd, setRangeEnd] = useState<CalendarDatePoint | null>(null);
  const [rangeOngoing, setRangeOngoing] = useState(false);
  const [rangeOrderError, setRangeOrderError] = useState<string | null>(null);

  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(
    null,
  );

  // 仅在浮层由关闭变为打开时初始化历法标签、范围状态与激活层级
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setRangeOrderError(null);
    if (allowRange && value?.kind === 'range') {
      setIsRangeMode(true);
      setRangeSlot('start');
      setRangeStart(value.start);
      setRangeEnd(value.end ?? null);
      setRangeOngoing(!value.end);
      setMode(value.start.calendar);
      setQualifier('exact');
      setActiveStep(deriveInitialPointStep(value.start));
      return;
    }

    setIsRangeMode(false);
    setRangeSlot('start');
    setRangeStart(null);
    setRangeEnd(null);
    setRangeOngoing(false);
    setMode(deriveInitialMode(value));
    setQualifier(value?.kind === 'date' ? value.qualifier : 'exact');
    setActiveStep(deriveInitialStep(value));
  }, [open, value, allowRange]);

  // 计算浮层位置
  useEffect(() => {
    if (!open || !anchorEl) return;
    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 416), window.innerWidth - 24);
      const estimatedHeight = isRangeMode ? 428 : 336;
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
  }, [open, anchorEl, isRangeMode]);

  // 点击外部或按 Esc 关闭
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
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

  const activeDate =
    !isRangeMode && value?.kind === 'date' && value.calendar === mode ? value : null;

  const activeRangePoint = useMemo(() => {
    if (!isRangeMode) return null;
    const pt = rangeSlot === 'start' ? rangeStart : rangeEnd;
    return pt && pt.calendar === mode ? pt : null;
  }, [isRangeMode, rangeSlot, rangeStart, rangeEnd, mode]);

  const {
    year: selectedYear,
    month: selectedMonth,
    isLeap: selectedIsLeap,
    day: selectedDay,
  } = useMemo(
    () =>
      isRangeMode
        ? extractPointSelectedFields(activeRangePoint)
        : extractSelectedFields(activeDate),
    [isRangeMode, activeRangePoint, activeDate],
  );

  const selectedClockHour: number | null =
    !isRangeMode && activeDate?.time?.type === 'clock' ? activeDate.time.hour : null;
  const selectedBranch: TimeBranch | null =
    !isRangeMode && activeDate?.time?.type === 'traditional_hour'
      ? activeDate.time.branch
      : null;

  const lunarInfo = useMemo(() => {
    if (mode !== 'lunar' || selectedYear === null) return null;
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
    if (lunarInfo && selectedMonth !== null) {
      const found = lunarInfo.months.find(
        (m) => m.month === selectedMonth && m.isLeapMonth === selectedIsLeap,
      );
      if (found) return found.days;
    }
    return 30;
  }, [mode, selectedYear, selectedMonth, selectedIsLeap, lunarInfo]);

  const emitDate = (next: {
    mode?: PickerMode;
    qualifier?: DateQualifier;
    year: number | null;
    month: number | null;
    isLeapMonth?: boolean;
    day: number | null;
    clockHour?: number | null;
    branch?: TimeBranch | null;
  }) => {
    const result = buildGenealogyDateFromSelection({
      targetMode: next.mode ?? mode,
      qualifier: next.qualifier ?? qualifier,
      year: next.year,
      month: next.month,
      isLeapMonth: next.isLeapMonth,
      day: next.day,
      clockHour: next.clockHour,
      branch: next.branch,
    });
    onChange(result);
  };

  const commitRangeDraft = (
    nextStart: CalendarDatePoint | null,
    nextEnd: CalendarDatePoint | null,
    nextOngoing: boolean,
  ) => {
    setRangeStart(nextStart);
    setRangeEnd(nextEnd);
    setRangeOngoing(nextOngoing);

    if (!nextStart) {
      setRangeOrderError(null);
      return;
    }

    if (nextOngoing) {
      setRangeOrderError(null);
      onChange(
        finalizeGenealogyDate({
          schemaVersion: 2,
          kind: 'range',
          start: nextStart,
          end: null,
        }),
      );
      return;
    }

    if (nextEnd) {
      const cmp = compareDatePoints(nextStart, nextEnd);
      if (cmp !== null && cmp > 0) {
        setRangeOrderError('开始日期不能晚于结束日期');
        return;
      }
      setRangeOrderError(null);
      onChange(
        finalizeGenealogyDate({
          schemaVersion: 2,
          kind: 'range',
          start: nextStart,
          end: nextEnd,
        }),
      );
      return;
    }

    setRangeOrderError(null);
  };

  const handleSelectRangeMode = () => {
    if (!allowRange || isRangeMode) return;
    setIsRangeMode(true);
    setRangeOrderError(null);
    if (value?.kind === 'date') {
      const seededStart = toCalendarDatePoint(value);
      setRangeStart(seededStart);
      setRangeEnd(null);
      setRangeOngoing(false);
      setRangeSlot('end');
      setMode(value.calendar);
      setActiveStep('y');
      return;
    }
    setRangeStart(null);
    setRangeEnd(null);
    setRangeOngoing(false);
    setRangeSlot('start');
    setActiveStep('y');
  };

  const handleQualifierChange = (nextQualifier: DateQualifier) => {
    if (isRangeMode) {
      setIsRangeMode(false);
      setQualifier(nextQualifier);
      setRangeOrderError(null);
      if (rangeStart) {
        const fields = extractPointSelectedFields(rangeStart);
        setMode(rangeStart.calendar);
        setActiveStep(deriveInitialPointStep(rangeStart));
        emitDate({
          mode: rangeStart.calendar,
          qualifier: nextQualifier,
          year: fields.year,
          month: fields.month,
          isLeapMonth: fields.isLeap,
          day: fields.day,
        });
      }
      return;
    }

    if (nextQualifier === qualifier) return;
    setQualifier(nextQualifier);
    if (selectedYear !== null) {
      emitDate({
        qualifier: nextQualifier,
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: selectedDay,
        clockHour: selectedClockHour,
        branch: selectedBranch,
      });
    }
  };

  const handleRangeSlotChange = (nextSlot: RangeSlot) => {
    setRangeSlot(nextSlot);
    const targetPoint = nextSlot === 'start' ? rangeStart : rangeEnd;
    const inheritedMode =
      nextSlot === 'end'
        ? (rangeEnd?.calendar ?? rangeStart?.calendar ?? mode)
        : (rangeStart?.calendar ?? mode);
    setMode(inheritedMode);
    setActiveStep(deriveInitialPointStep(targetPoint));
  };

  const handleToggleRangeOngoing = () => {
    const nextOngoing = !rangeOngoing;
    setRangeSlot('end');
    if (nextOngoing) {
      commitRangeDraft(rangeStart, null, true);
    } else {
      setRangeOngoing(false);
      setRangeOrderError(null);
      setMode(rangeStart?.calendar ?? mode);
      setActiveStep('y');
    }
  };

  const handleSwitchMode = (nextMode: PickerMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);

    if (isRangeMode) {
      const currentPoint = rangeSlot === 'start' ? rangeStart : rangeEnd;
      if (currentPoint) {
        const res = convertCalendarPoint(currentPoint, nextMode);
        if (res.carried) {
          if (rangeSlot === 'start') {
            commitRangeDraft(res.point, rangeEnd, rangeOngoing);
          } else {
            commitRangeDraft(rangeStart, res.point, false);
          }
          return;
        }
      }
      setActiveStep('y');
      return;
    }

    if (value?.kind === 'date') {
      const currentPoint = toCalendarDatePoint(value);
      if (currentPoint) {
        const res = convertCalendarPoint(currentPoint, nextMode);
        if (res.carried) {
          if (res.point.calendar === 'gregorian') {
            const parsed = parseGregorianIsoDate(res.point.date);
            if (parsed) {
              emitDate({
                mode: 'gregorian',
                year: parsed.year,
                month: parsed.month ?? null,
                day: parsed.day ?? null,
                clockHour: value.time?.type === 'clock' ? value.time.hour : null,
              });
              return;
            }
          } else {
            emitDate({
              mode: 'lunar',
              year: res.point.lunar.year,
              month: res.point.lunar.month ?? null,
              isLeapMonth: Boolean(res.point.lunar.isLeapMonth),
              day: res.point.lunar.day ?? null,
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

  const yearOptions = useMemo(
    () => buildYearGridOptions({ mode, selectedYear, minYear, maxYear }),
    [mode, selectedYear, minYear, maxYear],
  );

  const monthOptions = useMemo(
    () =>
      buildMonthGridOptions({
        mode,
        lunarInfo,
        selectedMonth,
        selectedIsLeap,
      }),
    [mode, lunarInfo, selectedMonth, selectedIsLeap],
  );

  const dayOptions = useMemo(
    () => buildDayGridOptions({ dayCount, mode, selectedDay }),
    [dayCount, mode, selectedDay],
  );

  const hourOptions = useMemo(
    () => buildHourGridOptions({ mode, selectedClockHour, selectedBranch }),
    [mode, selectedClockHour, selectedBranch],
  );

  const previewText = useMemo(() => {
    if (isRangeMode) {
      if (rangeStart && rangeOngoing) {
        return formatGenealogyDate({
          schemaVersion: 2,
          kind: 'range',
          start: rangeStart,
          end: null,
        });
      }
      if (rangeStart && rangeEnd && !rangeOrderError) {
        return formatGenealogyDate({
          schemaVersion: 2,
          kind: 'range',
          start: rangeStart,
          end: rangeEnd,
        });
      }
      return '';
    }
    return value ? formatGenealogyDate(value) : '';
  }, [isRangeMode, rangeStart, rangeEnd, rangeOngoing, rangeOrderError, value]);

  if (!open || !pos || typeof document === 'undefined') return null;

  const updateActiveRangePoint = (next: {
    year: number | null;
    month: number | null;
    isLeapMonth?: boolean;
    day: number | null;
  }) => {
    const point = buildCalendarDatePointFromSelection({
      targetMode: mode,
      year: next.year,
      month: next.month,
      isLeapMonth: next.isLeapMonth,
      day: next.day,
    });
    if (rangeSlot === 'start') {
      commitRangeDraft(point, rangeEnd, rangeOngoing);
    } else {
      commitRangeDraft(rangeStart, point, false);
    }
    return point;
  };

  const handleClearCurrentStep = () => {
    if (isRangeMode) {
      if (activeStep === 'y') {
        if (rangeSlot === 'end') {
          setRangeEnd(null);
          setRangeOngoing(false);
          setRangeOrderError(null);
          return;
        }
        setRangeStart(null);
        setRangeEnd(null);
        setRangeOngoing(false);
        setRangeOrderError(null);
        onChange(null);
        return;
      }
      if (activeStep === 'm') {
        updateActiveRangePoint({ year: selectedYear, month: null, day: null });
        return;
      }
      updateActiveRangePoint({
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: null,
      });
      return;
    }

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
    if (isRangeMode) {
      if (activeStep === 'y') {
        const y = Number(opt.key);
        updateActiveRangePoint({
          year: y,
          month: null,
          isLeapMonth: false,
          day: null,
        });
        setActiveStep('m');
        return;
      }
      if (activeStep === 'm') {
        const isLeap = opt.key.startsWith('l:');
        const m = Number(opt.key.includes(':') ? opt.key.slice(2) : opt.key);
        updateActiveRangePoint({
          year: selectedYear,
          month: m,
          isLeapMonth: isLeap,
          day: selectedDay,
        });
        setActiveStep('d');
        return;
      }
      const d = Number(opt.key);
      const nextPoint = updateActiveRangePoint({
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: d,
      });
      if (rangeSlot === 'start' && !rangeEnd && !rangeOngoing && nextPoint) {
        setRangeSlot('end');
        setMode(nextPoint.calendar);
        setActiveStep('y');
      }
      return;
    }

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

  const { yearCrumbLabel, monthCrumbLabel, dayCrumbLabel, hourCrumbLabel } =
    buildCrumbLabels({
      mode,
      selectedYear,
      selectedMonth,
      selectedIsLeap,
      selectedDay,
      selectedClockHour,
      selectedBranch,
    });

  const effectiveStep: PickerStep =
    isRangeMode && activeStep === 's' ? 'd' : activeStep;

  const activeGridOptions =
    effectiveStep === 'y'
      ? yearOptions
      : effectiveStep === 'm'
        ? monthOptions
        : effectiveStep === 'd'
          ? dayOptions
          : hourOptions;

  const activeGridColsClass =
    effectiveStep === 'y'
      ? 'grid-cols-4'
      : effectiveStep === 'm'
        ? 'grid-cols-4'
        : effectiveStep === 'd'
          ? 'grid-cols-5'
          : mode === 'gregorian'
            ? 'grid-cols-6'
            : 'grid-cols-4';

  const anchorWidth = anchorEl?.getBoundingClientRect().width ?? 416;
  const canConfirmRange =
    isRangeMode && Boolean(rangeStart) && (Boolean(rangeEnd) || rangeOngoing) && !rangeOrderError;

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
        width: Math.min(Math.max(anchorWidth, 416), window.innerWidth - 24),
      }}
      className="z-[130] rounded-lg border border-border bg-popover text-popover-foreground shadow-[var(--shadow-popover)] p-2.5 space-y-2"
    >
      <DatePickerPopoverHeader
        mode={mode}
        qualifier={qualifier}
        allowRange={allowRange}
        isRangeMode={isRangeMode}
        rangeSlot={rangeSlot}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        rangeOngoing={rangeOngoing}
        rangeOrderError={rangeOrderError}
        activeStep={effectiveStep}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        selectedDay={selectedDay}
        selectedClockHour={selectedClockHour}
        selectedBranch={selectedBranch}
        yearCrumbLabel={yearCrumbLabel}
        monthCrumbLabel={monthCrumbLabel}
        dayCrumbLabel={dayCrumbLabel}
        hourCrumbLabel={hourCrumbLabel}
        onSwitchMode={handleSwitchMode}
        onQualifierChange={handleQualifierChange}
        onSelectRangeMode={handleSelectRangeMode}
        onRangeSlotChange={handleRangeSlotChange}
        onToggleRangeOngoing={handleToggleRangeOngoing}
        onActiveStepChange={setActiveStep}
        onClearCurrentStep={handleClearCurrentStep}
      />

      {/* 3. 全宽平铺候选网格 */}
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

      {/* 4. 实时展示预览条 */}
      {(previewText || canConfirmRange) && (
        <div className="pt-1.5 border-t border-border/60 flex items-center justify-between gap-2 text-[12px]">
          <span className="text-muted-foreground shrink-0">展示预览</span>
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium text-foreground truncate tabular-nums">
              {previewText}
            </span>
            {canConfirmRange && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onClose}
                className="px-2 py-0.5 rounded bg-primary text-primary-foreground text-[11.5px] font-medium hover:opacity-90 transition-opacity cursor-pointer shrink-0"
              >
                完成
              </button>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
};
