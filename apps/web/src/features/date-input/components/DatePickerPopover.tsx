import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import {
  parseGregorianIsoDate,
  type CalendarDatePoint,
  type CalendarType,
  type DateQualifier,
  type GenealogyDate,
  type TimeBranch,
} from '@yunpu/shared';
import { isImeComposingEvent } from '../../../lib/ime';
import { cn } from '../../../lib/utils';
import {
  compareDatePoints,
  getGregorianDayOptions,
  getLunarYearInfo,
} from '../calendar-adapter';
import { convertCalendarPoint, finalizeGenealogyDate } from '../date-core';
import { formatCalendarDatePoint, formatGenealogyDate } from '../date-format';
import {
  generateDateSuggestions,
  parseQuickDateInput,
  type DateSuggestionItem,
} from '../date-parser';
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
  calendars?: CalendarType[];
  allowRange?: boolean;
  minYear?: number;
  maxYear?: number;
}

type SlotSuggestionCandidate =
  | { id: string; kind: 'ongoing'; primaryLabel: string; metaLabel: string }
  | {
      id: string;
      kind: 'point';
      primaryLabel: string;
      metaLabel: string;
      point: CalendarDatePoint;
    };

const DEFAULT_CALENDARS: CalendarType[] = ['gregorian', 'lunar'];
const ONGOING_EXACT_RE = /^(?:至今|现在)$/;
const ONGOING_PREFIX_RE = /^(?:至|至今|现|现在)$/;

export const DatePickerPopover: React.FC<DatePickerPopoverProps> = ({
  open,
  anchorEl,
  value,
  onChange,
  onClose,
  calendars = DEFAULT_CALENDARS,
  allowRange = true,
  minYear,
  maxYear,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const startInputRef = useRef<HTMLInputElement | null>(null);
  const endInputRef = useRef<HTMLInputElement | null>(null);
  const isImeComposingRef = useRef(false);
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

  const [startDraft, setStartDraft] = useState('');
  const [endDraft, setEndDraft] = useState('');
  const [dirtySlot, setDirtySlot] = useState<RangeSlot | null>(null);
  const [slotInputError, setSlotInputError] = useState<string | null>(null);
  const [suggestionIndex, setSuggestionIndex] = useState(0);

  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(
    null,
  );

  // 仅在浮层由关闭变为打开时初始化历法标签、范围状态与激活层级
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setRangeOrderError(null);
    setSlotInputError(null);
    setDirtySlot(null);
    setSuggestionIndex(0);

    if (allowRange && value?.kind === 'range') {
      setIsRangeMode(true);
      setRangeSlot('start');
      setRangeStart(value.start);
      setRangeEnd(value.end ?? null);
      setRangeOngoing(!value.end);
      setStartDraft(formatCalendarDatePoint(value.start));
      setEndDraft(value.end ? formatCalendarDatePoint(value.end) : '至今');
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
    setStartDraft('');
    setEndDraft('');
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
      const estimatedHeight = isRangeMode ? 436 : 336;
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
        // 如果正在槽位输入草稿中，由输入框自身 Esc 优先退出联想并返回网格
        if (dirtySlot !== null) return;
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
  }, [open, anchorEl, onClose, dirtySlot]);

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

  const activeSlotDraft = rangeSlot === 'start' ? startDraft : endDraft;

  const slotSuggestions = useMemo<SlotSuggestionCandidate[]>(() => {
    if (!isRangeMode || dirtySlot !== rangeSlot) return [];
    const trimmed = activeSlotDraft.trim();
    if (!trimmed) return [];

    const out: SlotSuggestionCandidate[] = [];
    if (rangeSlot === 'end' && ONGOING_PREFIX_RE.test(trimmed)) {
      out.push({
        id: 'slot-ongoing',
        kind: 'ongoing',
        primaryLabel: '至今',
        metaLabel: '开放结束日期',
      });
    }

    const rawSugs: DateSuggestionItem[] = generateDateSuggestions(trimmed, {
      calendars,
      enableOriginal: false,
      allowRange: false,
      minYear,
      maxYear,
    });
    for (const item of rawSugs) {
      if (item.kind !== 'structured' || item.value.kind !== 'date') continue;
      const pt = toCalendarDatePoint(item.value);
      if (!pt) continue;
      out.push({
        id: item.id,
        kind: 'point',
        primaryLabel: formatCalendarDatePoint(pt),
        metaLabel: item.metaLabel,
        point: pt,
      });
    }
    return out;
  }, [isRangeMode, dirtySlot, rangeSlot, activeSlotDraft, calendars, minYear, maxYear]);

  const showSlotSuggestions =
    isRangeMode && dirtySlot === rangeSlot && slotSuggestions.length > 0;

  const focusSlotInput = (slot: RangeSlot) => {
    requestAnimationFrame(() => {
      const el = slot === 'start' ? startInputRef.current : endInputRef.current;
      el?.focus();
    });
  };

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
  ): boolean => {
    setRangeStart(nextStart);
    setRangeEnd(nextEnd);
    setRangeOngoing(nextOngoing);
    setStartDraft(nextStart ? formatCalendarDatePoint(nextStart) : '');
    setEndDraft(
      nextOngoing ? '至今' : nextEnd ? formatCalendarDatePoint(nextEnd) : '',
    );

    if (!nextStart) {
      setRangeOrderError(null);
      return false;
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
      return true;
    }

    if (nextEnd) {
      const cmp = compareDatePoints(nextStart, nextEnd);
      if (cmp !== null && cmp > 0) {
        setRangeOrderError('开始日期不能晚于结束日期');
        return false;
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
      return true;
    }

    setRangeOrderError(null);
    return false;
  };

  const handleSelectRangeMode = () => {
    if (!allowRange || isRangeMode) return;
    setIsRangeMode(true);
    setRangeOrderError(null);
    setSlotInputError(null);
    setDirtySlot(null);
    if (value?.kind === 'date') {
      const seededStart = toCalendarDatePoint(value);
      setRangeStart(seededStart);
      setRangeEnd(null);
      setRangeOngoing(false);
      setStartDraft(seededStart ? formatCalendarDatePoint(seededStart) : '');
      setEndDraft('');
      setRangeSlot('end');
      setMode(value.calendar);
      setActiveStep('y');
      focusSlotInput('end');
      return;
    }
    setRangeStart(null);
    setRangeEnd(null);
    setRangeOngoing(false);
    setStartDraft('');
    setEndDraft('');
    setRangeSlot('start');
    setActiveStep('y');
    focusSlotInput('start');
  };

  const handleQualifierChange = (nextQualifier: DateQualifier) => {
    if (isRangeMode) {
      setIsRangeMode(false);
      setQualifier(nextQualifier);
      setRangeOrderError(null);
      setSlotInputError(null);
      setDirtySlot(null);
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

  const handleRangeSlotFocus = (nextSlot: RangeSlot) => {
    if (rangeSlot !== nextSlot) {
      setRangeSlot(nextSlot);
      setSlotInputError(null);
      setSuggestionIndex(0);
    }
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
    setDirtySlot(null);
    setSlotInputError(null);
    if (nextOngoing) {
      const committed = commitRangeDraft(rangeStart, null, true);
      if (committed) {
        onClose();
      } else {
        setRangeSlot('start');
        setMode(rangeStart?.calendar ?? mode);
        setActiveStep('y');
        focusSlotInput('start');
      }
    } else {
      setRangeSlot('end');
      setRangeOngoing(false);
      setEndDraft('');
      setRangeOrderError(null);
      setMode(rangeStart?.calendar ?? mode);
      setActiveStep('y');
      focusSlotInput('end');
    }
  };

  const applySlotCandidate = (
    slot: RangeSlot,
    candidate: SlotSuggestionCandidate,
    options?: { fromKeyboardConfirm?: boolean },
  ) => {
    setDirtySlot(null);
    setSlotInputError(null);
    setSuggestionIndex(0);

    if (candidate.kind === 'ongoing') {
      const committed = commitRangeDraft(rangeStart, null, true);
      if (committed && options?.fromKeyboardConfirm) {
        onClose();
      }
      return;
    }

    const pt = candidate.point;
    setMode(pt.calendar);
    setActiveStep(deriveInitialPointStep(pt));

    if (slot === 'start') {
      const committed = commitRangeDraft(pt, rangeEnd, rangeOngoing);
      if (!rangeEnd && !rangeOngoing) {
        setRangeSlot('end');
        setMode(pt.calendar);
        setActiveStep('y');
        focusSlotInput('end');
      } else if (committed && options?.fromKeyboardConfirm) {
        onClose();
      }
      return;
    }

    const committed = commitRangeDraft(rangeStart, pt, false);
    if (committed && options?.fromKeyboardConfirm) {
      onClose();
    }
  };

  const commitSlotText = (
    slot: RangeSlot,
    options?: { fromKeyboardConfirm?: boolean },
  ): boolean => {
    if (dirtySlot !== slot) return true;
    const rawText = (slot === 'start' ? startDraft : endDraft).trim();

    if (!rawText) {
      setDirtySlot(null);
      setSlotInputError(null);
      if (slot === 'start') {
        setRangeStart(null);
        setRangeOrderError(null);
      } else {
        setRangeEnd(null);
        setRangeOngoing(false);
        setRangeOrderError(null);
      }
      return true;
    }

    if (slot === 'end' && ONGOING_EXACT_RE.test(rawText)) {
      applySlotCandidate(
        'end',
        { id: 'slot-ongoing', kind: 'ongoing', primaryLabel: '至今', metaLabel: '开放结束日期' },
        options,
      );
      return true;
    }

    if (slotSuggestions.length > 0 && slot === rangeSlot) {
      const chosen = slotSuggestions[suggestionIndex] ?? slotSuggestions[0];
      if (chosen) {
        applySlotCandidate(slot, chosen, options);
        return true;
      }
    }

    const res = parseQuickDateInput(rawText, {
      calendars,
      enableOriginal: false,
      allowRange: false,
      minYear,
      maxYear,
    });
    if (!res.ok || !res.value || res.value.kind !== 'date') {
      setSlotInputError(
        !res.ok ? res.error : '请输入有效日期（如 2018、2018-09 或 农历2018年正月）。',
      );
      return false;
    }

    const pt = toCalendarDatePoint(res.value);
    if (!pt) {
      setSlotInputError('日期格式无效。');
      return false;
    }

    applySlotCandidate(
      slot,
      {
        id: 'parsed-point',
        kind: 'point',
        primaryLabel: formatCalendarDatePoint(pt),
        metaLabel: '',
        point: pt,
      },
      options,
    );
    return true;
  };

  const handleRangeInputChange = (slot: RangeSlot, nextText: string) => {
    if (rangeSlot !== slot) {
      setRangeSlot(slot);
    }
    if (slot === 'start') {
      setStartDraft(nextText);
    } else {
      if (rangeOngoing) {
        setRangeOngoing(false);
      }
      setEndDraft(nextText);
    }
    setDirtySlot(slot);
    setSlotInputError(null);
    setSuggestionIndex(0);
  };

  const handleRangeInputKeyDown = (
    slot: RangeSlot,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (isImeComposingEvent(e, isImeComposingRef.current)) return;

    if (e.key === 'ArrowDown' && showSlotSuggestions) {
      e.preventDefault();
      setSuggestionIndex((prev) => (prev + 1) % slotSuggestions.length);
      return;
    }
    if (e.key === 'ArrowUp' && showSlotSuggestions) {
      e.preventDefault();
      setSuggestionIndex((prev) => (prev - 1 + slotSuggestions.length) % slotSuggestions.length);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (dirtySlot === slot) {
        commitSlotText(slot, { fromKeyboardConfirm: true });
      } else if (slot === 'start' && rangeStart && !rangeEnd && !rangeOngoing) {
        setRangeSlot('end');
        setMode(rangeStart.calendar);
        setActiveStep('y');
        focusSlotInput('end');
      } else if (rangeStart && (rangeEnd || rangeOngoing) && !rangeOrderError) {
        onClose();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (dirtySlot === slot) {
        e.preventDefault();
        e.stopPropagation();
        setDirtySlot(null);
        setSlotInputError(null);
        setStartDraft(rangeStart ? formatCalendarDatePoint(rangeStart) : '');
        setEndDraft(
          rangeOngoing ? '至今' : rangeEnd ? formatCalendarDatePoint(rangeEnd) : '',
        );
      }
    }
  };

  const handleRangeInputBlur = (slot: RangeSlot) => {
    if (dirtySlot === slot) {
      commitSlotText(slot, { fromKeyboardConfirm: false });
    }
  };

  const handleRangeInputClear = (slot: RangeSlot) => {
    setDirtySlot(null);
    setSlotInputError(null);
    setRangeOrderError(null);
    setRangeSlot(slot);
    setActiveStep('y');
    if (slot === 'start') {
      setRangeStart(null);
      setStartDraft('');
    } else {
      setRangeEnd(null);
      setRangeOngoing(false);
      setEndDraft('');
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
          setDirtySlot(null);
          setSlotInputError(null);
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
    setDirtySlot(null);
    setSlotInputError(null);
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
      setDirtySlot(null);
      setSlotInputError(null);
      if (activeStep === 'y') {
        if (rangeSlot === 'end') {
          setRangeEnd(null);
          setRangeOngoing(false);
          setEndDraft('');
          setRangeOrderError(null);
          onClose();
          return;
        }
        setRangeStart(null);
        setRangeEnd(null);
        setRangeOngoing(false);
        setStartDraft('');
        setEndDraft('');
        setRangeOrderError(null);
        onChange(null);
        onClose();
        return;
      }
      if (activeStep === 'm') {
        updateActiveRangePoint({ year: selectedYear, month: null, day: null });
        onClose();
        return;
      }
      updateActiveRangePoint({
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: null,
      });
      onClose();
      return;
    }

    if (activeStep === 'y') {
      onChange(null);
      onClose();
      return;
    }
    if (activeStep === 'm') {
      emitDate({ year: selectedYear, month: null, day: null });
      onClose();
      return;
    }
    if (activeStep === 'd') {
      emitDate({
        year: selectedYear,
        month: selectedMonth,
        isLeapMonth: selectedIsLeap,
        day: null,
      });
      onClose();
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
        focusSlotInput('end');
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
  const combinedRangeError = slotInputError || rangeOrderError;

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
        startInputRef={startInputRef}
        endInputRef={endInputRef}
        startInputValue={startDraft}
        endInputValue={endDraft}
        rangeOngoing={rangeOngoing}
        rangeError={combinedRangeError}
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
        onRangeSlotFocus={handleRangeSlotFocus}
        onRangeInputChange={handleRangeInputChange}
        onRangeInputKeyDown={handleRangeInputKeyDown}
        onRangeInputBlur={handleRangeInputBlur}
        onRangeInputClear={handleRangeInputClear}
        onRangeCompositionStart={() => {
          isImeComposingRef.current = true;
        }}
        onRangeCompositionEnd={() => {
          isImeComposingRef.current = false;
        }}
        onToggleRangeOngoing={handleToggleRangeOngoing}
        onActiveStepChange={(step) => {
          setDirtySlot(null);
          setSlotInputError(null);
          setActiveStep(step);
        }}
        onClearCurrentStep={handleClearCurrentStep}
      />

      {/* 3. 输入联想候选列表（原地替换网格）或全宽平铺候选网格 */}
      {showSlotSuggestions ? (
        <div
          role="listbox"
          aria-label={rangeSlot === 'start' ? '开始日期备选列表' : '结束日期备选列表'}
          className="rounded-md border border-border/70 overflow-hidden"
        >
          <div className="max-h-52 overflow-y-auto divide-y divide-border/50">
            {slotSuggestions.map((item, idx) => {
              const selected = idx === suggestionIndex;
              return (
                <div
                  key={item.id}
                  role="option"
                  aria-selected={selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setSuggestionIndex(idx)}
                  onClick={() =>
                    applySlotCandidate(rangeSlot, item, {
                      fromKeyboardConfirm: rangeSlot === 'end',
                    })
                  }
                  className={cn(
                    'px-2.5 py-1.5 flex items-center justify-between gap-2 cursor-pointer transition-colors text-[13px]',
                    selected
                      ? 'bg-[var(--surface-active)] text-foreground'
                      : 'hover:bg-[var(--surface-hover)] text-foreground',
                  )}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={cn(
                        'w-3.5 shrink-0 flex items-center justify-center',
                        selected ? 'text-primary' : 'text-transparent',
                      )}
                      aria-hidden="true"
                    >
                      <Check size={13} strokeWidth={2.5} />
                    </span>
                    <span
                      className={cn(
                        'truncate tabular-nums',
                        selected ? 'font-semibold' : 'font-medium',
                      )}
                    >
                      {item.primaryLabel}
                    </span>
                  </div>
                  <span className="text-[11.5px] text-muted-foreground whitespace-nowrap shrink-0">
                    {item.metaLabel}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="px-2.5 py-1 border-t border-border/60 bg-[var(--surface-subtle)] text-[11.5px] text-muted-foreground flex items-center justify-between gap-2">
            <span>↑↓ 选择 · Enter 采纳</span>
            <span>Esc 返回网格</span>
          </div>
        </div>
      ) : (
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
      )}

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
