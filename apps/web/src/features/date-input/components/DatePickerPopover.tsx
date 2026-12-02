import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { FormSelect } from '@/components/ui/form-select';
import { cn } from '../../../lib/utils';
import {
  computeRegnalGregorianYear,
  getGanzhiForLunarYear,
  getGregorianDayOptions,
  getLunarYearInfo,
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  TRADITIONAL_BRANCHES,
} from '../calendar-adapter';
import { finalizeGenealogyDate } from '../date-core';
import {
  formatGenealogyDate,
  hasLunarGanzhiFlag,
  toChineseYearDigits,
} from '../date-format';
import type {
  DatePrecision,
  DateTimeValue,
  GenealogyDate,
  GregorianParts,
  LunarParts,
  RegnalParts,
  TimeBranch,
} from '../date.types';
import { DYNASTIES, findEraById, findEraByName, REIGN_ERAS } from '../era-data';

type PickerMode = 'chinese_lunisolar' | 'gregorian' | 'regnal' | 'phrase';
type OpenPartMenu = 'y' | 'm' | 'd' | 's' | null;

export interface DatePickerPopoverProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  value: GenealogyDate | null;
  onClose: () => void;
  onConfirm: (value: GenealogyDate | null) => void;
  minYear?: number;
  maxYear?: number;
}

const MODE_TABS: ReadonlyArray<{ id: PickerMode; label: string }> = [
  { id: 'chinese_lunisolar', label: '农历' },
  { id: 'gregorian', label: '公历' },
  { id: 'regnal', label: '年号' },
  { id: 'phrase', label: '自定义' },
];

const CN_DIGIT_MAP: Record<string, string> = {
  '〇': '0',
  '零': '0',
  '一': '1',
  '二': '2',
  '三': '3',
  '四': '4',
  '五': '5',
  '六': '6',
  '七': '7',
  '八': '8',
  '九': '9',
};

function parseYearInput(raw: string): number | null {
  const s = raw.trim().replace(/年$/, '');
  if (!s) return null;
  const converted = s
    .split('')
    .map((ch) => CN_DIGIT_MAP[ch] ?? ch)
    .join('');
  if (!/^-?\d+$/.test(converted)) return null;
  const n = Number(converted);
  return Number.isSafeInteger(n) ? n : null;
}

function parseMonthInput(
  raw: string,
  isLunarLike: boolean,
): { month: number; isLeapMonth: boolean } | null {
  const s = raw.trim();
  if (!s) return null;
  const isLeap = s.startsWith('闰');
  const body = isLeap ? s.slice(1) : s;
  if (/^\d{1,2}$/.test(body)) {
    const n = Number(body);
    if (n >= 1 && n <= 12) return { month: n, isLeapMonth: isLunarLike && isLeap };
  }
  const normalized = body.endsWith('月') ? body : `${body}月`;
  for (const [k, label] of Object.entries(LUNAR_MONTH_LABELS)) {
    if (label === normalized || label.replace('月', '') === body) {
      return { month: Number(k), isLeapMonth: isLunarLike && isLeap };
    }
  }
  return null;
}

function parseDayInput(raw: string): number | null {
  const s = raw.trim().replace(/日$/, '');
  if (!s) return null;
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    if (n >= 1 && n <= 31) return n;
  }
  const idx = LUNAR_DAY_LABELS.indexOf(s);
  if (idx >= 0) return idx + 1;
  return null;
}

function parseClockHourInput(raw: string): number | null {
  const s = raw.trim().replace(/时$/, '');
  if (!s) return null;
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    if (n >= 0 && n <= 23) return n;
  }
  return null;
}

function parseBranchInput(raw: string): TimeBranch | null {
  const s = raw.trim().replace(/时$/, '');
  if (!s) return null;
  const found = TRADITIONAL_BRANCHES.find(
    (b) => b.shortLabel === s || b.label === `${s}时` || b.branch === s.toLowerCase(),
  );
  return found?.branch ?? null;
}

function deriveInitialMode(value: GenealogyDate | null): PickerMode {
  if (!value) return 'gregorian';
  if (value.kind === 'phrase') return 'phrase';
  if (value.kind === 'date') {
    if (value.calendar === 'chinese_lunisolar') return 'chinese_lunisolar';
    if (value.calendar === 'regnal') return 'regnal';
  }
  return 'gregorian';
}

interface PartOption {
  key: string;
  label: string;
  inputLabel?: string;
  hint?: string;
  isSelected?: boolean;
  isLeap?: boolean;
}

export const DatePickerPopover: React.FC<DatePickerPopoverProps> = ({
  open,
  anchorEl,
  value,
  onClose,
  onConfirm,
  minYear = -3000,
  maxYear = 9999,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<PickerMode>('gregorian');
  const [includeGanzhi, setIncludeGanzhi] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenPartMenu>(null);

  // 分段框输入文本与结构值
  const [yearText, setYearText] = useState('');
  const [month, setMonth] = useState<number | null>(null);
  const [monthText, setMonthText] = useState('');
  const [isLeapMonth, setIsLeapMonth] = useState(false);
  const [day, setDay] = useState<number | null>(null);
  const [dayText, setDayText] = useState('');
  const [clockHour, setClockHour] = useState<number | null>(null);
  const [hourBranch, setHourBranch] = useState<TimeBranch | null>(null);
  const [hourText, setHourText] = useState('');

  // 年号两级选择
  const [dynastyId, setDynastyId] = useState<string>(DYNASTIES[1]?.id ?? 'qing');
  const [eraId, setEraId] = useState<string>(
    REIGN_ERAS.find((e) => e.dynastyId === 'qing')?.id ?? REIGN_ERAS[0]?.id ?? '',
  );

  // 自定义原文
  const [phraseText, setPhraseText] = useState('');

  // 浮层定位
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const isLunarLike = mode === 'chinese_lunisolar' || mode === 'regnal';

  // 打开时从 value 初始化
  useEffect(() => {
    if (!open) return;
    const initMode = deriveInitialMode(value);
    setMode(initMode);
    setOpenMenu(!value && initMode !== 'phrase' ? 'y' : null);
    setIncludeGanzhi(hasLunarGanzhiFlag(value));

    const lunarLikeInit =
      initMode === 'chinese_lunisolar' || initMode === 'regnal';

    if (value?.time?.type === 'clock') {
      setClockHour(value.time.hour);
      setHourBranch(null);
      setHourText(String(value.time.hour));
    } else if (value?.time?.type === 'traditional_hour') {
      const targetBranch = value.time.branch;
      const b = TRADITIONAL_BRANCHES.find((x) => x.branch === targetBranch);
      setHourBranch(targetBranch);
      setClockHour(null);
      setHourText(b?.shortLabel ?? '');
    } else {
      setClockHour(null);
      setHourBranch(null);
      setHourText('');
    }

    if (!value) {
      setYearText('');
      setMonth(null);
      setMonthText('');
      setIsLeapMonth(false);
      setDay(null);
      setDayText('');
      setPhraseText('');
      return;
    }

    if (value.kind === 'phrase') {
      setPhraseText(value.originalText || '');
      setYearText('');
      setMonth(null);
      setMonthText('');
      setIsLeapMonth(false);
      setDay(null);
      setDayText('');
      return;
    }

    if (value.kind === 'date') {
      if (value.calendar === 'gregorian') {
        const p = value.parts as GregorianParts;
        setYearText(Number.isInteger(p.year) ? String(p.year) : '');
        setMonth(p.month ?? null);
        setMonthText(p.month ? String(p.month) : '');
        setIsLeapMonth(false);
        setDay(p.day ?? null);
        setDayText(p.day ? String(p.day) : '');
        return;
      }
      if (value.calendar === 'chinese_lunisolar') {
        const p = value.parts as LunarParts;
        setYearText(Number.isInteger(p.year) ? toChineseYearDigits(p.year) : '');
        setMonth(p.month ?? null);
        setIsLeapMonth(Boolean(p.isLeapMonth));
        setMonthText(
          p.month
            ? `${p.isLeapMonth ? '闰' : ''}${(LUNAR_MONTH_LABELS[p.month] ?? `${p.month}月`).replace(/月$/, '')}`
            : '',
        );
        setDay(p.day ?? null);
        setDayText(p.day ? (LUNAR_DAY_LABELS[p.day - 1] ?? String(p.day)) : '');
        return;
      }
      if (value.calendar === 'regnal') {
        const p = value.parts as RegnalParts;
        const found = findEraById(p.eraId) ?? findEraByName(p.eraName);
        if (found) {
          setDynastyId(found.dynastyId);
          setEraId(found.id);
        }
        setYearText(Number.isInteger(p.yearInEra) ? String(p.yearInEra) : '1');
        setMonth(p.month ?? null);
        setIsLeapMonth(Boolean(p.isLeapMonth));
        setMonthText(
          p.month
            ? `${p.isLeapMonth ? '闰' : ''}${(LUNAR_MONTH_LABELS[p.month] ?? `${p.month}月`).replace(/月$/, '')}`
            : '',
        );
        setDay(p.day ?? null);
        setDayText(
          p.day
            ? lunarLikeInit
              ? (LUNAR_DAY_LABELS[p.day - 1] ?? String(p.day))
              : String(p.day)
            : '',
        );
        return;
      }
    }
  }, [open, value]);

  // 计算浮层位置
  useEffect(() => {
    if (!open || !anchorEl) return;
    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const width = Math.min(440, window.innerWidth - 24);
      const estimatedHeight = 220;
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const top =
        spaceBelow >= estimatedHeight || spaceBelow >= rect.top
          ? Math.min(rect.bottom + 6, window.innerHeight - estimatedHeight - 12)
          : Math.max(12, rect.top - estimatedHeight - 6);
      const left = Math.max(
        12,
        Math.min(rect.left, window.innerWidth - width - 12),
      );
      setPos({ left, top: Math.max(12, top) });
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
        if (openMenu) {
          setOpenMenu(null);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, anchorEl, openMenu, onClose]);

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

  const parsedYear = useMemo(() => parseYearInput(yearText), [yearText]);

  const lunarInfo = useMemo(() => {
    if (mode !== 'chinese_lunisolar' || parsedYear === null) return null;
    try {
      return getLunarYearInfo(parsedYear);
    } catch {
      return null;
    }
  }, [mode, parsedYear]);

  const dayCount = useMemo(() => {
    if (mode === 'gregorian') {
      return getGregorianDayOptions(parsedYear ?? 2000, month ?? 1).length;
    }
    if (mode === 'chinese_lunisolar' && lunarInfo?.supported && month) {
      const found = lunarInfo.months.find(
        (m) => m.month === month && m.isLeapMonth === isLeapMonth,
      );
      return found?.days ?? 30;
    }
    return 30;
  }, [mode, parsedYear, month, isLeapMonth, lunarInfo]);

  // 切换模式时同步显示格式
  const handleSwitchMode = (nextMode: PickerMode) => {
    setMode(nextMode);
    setOpenMenu(null);
    if (nextMode === 'gregorian') {
      setIsLeapMonth(false);
      if (parsedYear !== null) setYearText(String(parsedYear));
      setMonthText(month ? String(month) : '');
      setDayText(day ? String(day) : '');
      setHourBranch(null);
      setHourText(clockHour !== null ? String(clockHour) : '');
    } else if (nextMode === 'chinese_lunisolar') {
      if (parsedYear !== null) setYearText(toChineseYearDigits(parsedYear));
      setMonthText(
        month
          ? `${isLeapMonth ? '闰' : ''}${(LUNAR_MONTH_LABELS[month] ?? `${month}月`).replace(/月$/, '')}`
          : '',
      );
      setDayText(day ? (LUNAR_DAY_LABELS[day - 1] ?? String(day)) : '');
      setClockHour(null);
      const b = TRADITIONAL_BRANCHES.find((x) => x.branch === hourBranch);
      setHourText(b?.shortLabel ?? '');
    } else if (nextMode === 'regnal') {
      if (!yearText.trim() || (parsedYear !== null && parsedYear > (selectedEra?.maxYear ?? 60))) {
        setYearText('1');
      }
      setMonthText(
        month
          ? `${isLeapMonth ? '闰' : ''}${(LUNAR_MONTH_LABELS[month] ?? `${month}月`).replace(/月$/, '')}`
          : '',
      );
      setDayText(day ? (LUNAR_DAY_LABELS[day - 1] ?? String(day)) : '');
      setClockHour(null);
      const b = TRADITIONAL_BRANCHES.find((x) => x.branch === hourBranch);
      setHourText(b?.shortLabel ?? '');
    }
  };

  // 构建预览 GenealogyDate
  const previewDate = useMemo<GenealogyDate | null>(() => {
    if (mode === 'phrase') {
      const text = phraseText.trim();
      if (!text) return null;
      return {
        schemaVersion: 1,
        kind: 'phrase',
        originalText: text,
      };
    }

    if (parsedYear === null) return null;

    const precision: DatePrecision =
      month !== null && day !== null
        ? 'day'
        : month !== null
          ? 'month'
          : 'year';

    const time: DateTimeValue | null =
      mode === 'gregorian'
        ? clockHour !== null
          ? { type: 'clock', hour: clockHour, minute: 0 }
          : null
        : hourBranch
          ? { type: 'traditional_hour', branch: hourBranch }
          : null;

    if (mode === 'gregorian') {
      if (parsedYear < minYear || parsedYear > maxYear) return null;
      const safeDay =
        precision === 'day' && day !== null
          ? Math.min(day, dayCount)
          : undefined;
      return finalizeGenealogyDate({
        schemaVersion: 1,
        kind: 'date',
        calendar: 'gregorian',
        qualifier: 'exact',
        precision,
        parts: {
          year: parsedYear,
          ...(month !== null ? { month } : {}),
          ...(safeDay !== undefined ? { day: safeDay } : {}),
        },
        ...(time ? { time } : {}),
      });
    }

    if (mode === 'chinese_lunisolar') {
      if (parsedYear < minYear || parsedYear > maxYear) return null;
      const safeDay =
        precision === 'day' && day !== null
          ? Math.min(day, dayCount)
          : undefined;
      return finalizeGenealogyDate({
        schemaVersion: 1,
        kind: 'date',
        calendar: 'chinese_lunisolar',
        qualifier: 'exact',
        precision,
        parts: {
          year: parsedYear,
          ...(month !== null ? { month, isLeapMonth } : {}),
          ...(safeDay !== undefined ? { day: safeDay } : {}),
        },
        ...(includeGanzhi ? { originalText: 'ganzhi' } : {}),
        ...(time ? { time } : {}),
      });
    }

    if (!selectedEra || parsedYear < 1 || parsedYear > selectedEra.maxYear) {
      return null;
    }
    const safeDay =
      precision === 'day' && day !== null ? Math.min(day, 30) : undefined;
    return finalizeGenealogyDate({
      schemaVersion: 1,
      kind: 'date',
      calendar: 'regnal',
      qualifier: 'exact',
      precision,
      parts: {
        dynastyId: selectedEra.dynastyId,
        eraId: selectedEra.id,
        eraName: selectedEra.eraName,
        yearInEra: parsedYear,
        ...(month !== null ? { month, isLeapMonth } : {}),
        ...(safeDay !== undefined ? { day: safeDay } : {}),
      },
      ...(time ? { time } : {}),
    });
  }, [
    mode,
    phraseText,
    parsedYear,
    month,
    isLeapMonth,
    day,
    dayCount,
    clockHour,
    hourBranch,
    includeGanzhi,
    minYear,
    maxYear,
    selectedEra,
  ]);

  const regnalGregorianHint = useMemo(() => {
    if (mode !== 'regnal' || !selectedEra || parsedYear === null) return null;
    if (parsedYear < 1 || parsedYear > selectedEra.maxYear) return null;
    const gYear = computeRegnalGregorianYear(selectedEra, parsedYear);
    return gYear < 0 ? `公元前${Math.abs(gYear)}` : `${gYear}`;
  }, [mode, selectedEra, parsedYear]);

  // 平铺网格下拉候选项
  const yearOptions = useMemo<PartOption[]>(() => {
    if (mode === 'regnal') {
      const max = Math.min(selectedEra?.maxYear ?? 60, 120);
      return Array.from({ length: max }, (_, i) => {
        const y = i + 1;
        return {
          key: String(y),
          label: y === 1 ? '元年' : `${y}年`,
          inputLabel: String(y),
          isSelected: parsedYear === y,
        };
      });
    }
    const currentYear = new Date().getFullYear();
    return Array.from({ length: 140 }, (_, i) => {
      const y = currentYear - i;
      if (mode === 'chinese_lunisolar') {
        const gz = getGanzhiForLunarYear(y)?.cycleYear ?? '';
        return {
          key: String(y),
          label: String(y),
          inputLabel: toChineseYearDigits(y),
          hint: gz,
          isSelected: parsedYear === y,
        };
      }
      return {
        key: String(y),
        label: String(y),
        inputLabel: String(y),
        isSelected: parsedYear === y,
      };
    });
  }, [mode, selectedEra, parsedYear]);

  const monthOptions = useMemo<PartOption[]>(() => {
    const list: PartOption[] = [];
    if (mode === 'gregorian') {
      for (let m = 1; m <= 12; m += 1) {
        list.push({
          key: String(m),
          label: `${m}月`,
          inputLabel: String(m),
          isSelected: month === m && !isLeapMonth,
        });
      }
      return list;
    }
    for (let m = 1; m <= 12; m += 1) {
      const fullLabel = LUNAR_MONTH_LABELS[m] ?? `${m}月`;
      const shortLabel = fullLabel.replace(/月$/, '');
      list.push({
        key: `n:${m}`,
        label: fullLabel,
        inputLabel: shortLabel,
        isSelected: month === m && !isLeapMonth,
      });
      if (mode === 'chinese_lunisolar' && lunarInfo?.leapMonth === m) {
        list.push({
          key: `l:${m}`,
          label: `闰${fullLabel}`,
          inputLabel: `闰${shortLabel}`,
          isSelected: month === m && isLeapMonth,
          isLeap: true,
        });
      }
    }
    return list;
  }, [mode, lunarInfo, month, isLeapMonth]);

  const dayOptions = useMemo<PartOption[]>(() => {
    const list: PartOption[] = [];
    for (let d = 1; d <= dayCount; d += 1) {
      const label = isLunarLike
        ? (LUNAR_DAY_LABELS[d - 1] ?? String(d))
        : String(d);
      list.push({
        key: String(d),
        label,
        inputLabel: label,
        isSelected: day === d,
      });
    }
    return list;
  }, [dayCount, isLunarLike, day]);

  const hourOptions = useMemo<PartOption[]>(() => {
    const list: PartOption[] = [];
    if (mode === 'gregorian') {
      for (let h = 0; h < 24; h += 1) {
        list.push({
          key: String(h),
          label: `${h}时`,
          inputLabel: String(h),
          isSelected: clockHour === h,
        });
      }
      return list;
    }
    for (const b of TRADITIONAL_BRANCHES) {
      list.push({
        key: b.branch,
        label: b.label,
        inputLabel: b.shortLabel,
        hint: b.approxRange.replace('（跨日）', ''),
        isSelected: hourBranch === b.branch,
      });
    }
    return list;
  }, [mode, clockHour, hourBranch]);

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

  const previewText = previewDate ? formatGenealogyDate(previewDate) : '';

  const handleConfirm = () => {
    if (!previewDate) return;
    onConfirm(previewDate);
    onClose();
  };

  const handleClear = () => {
    onConfirm(null);
    onClose();
  };

  const handleDynastyChange = (nextDynastyId: string) => {
    setDynastyId(nextDynastyId);
    const firstEra = REIGN_ERAS.find((e) => e.dynastyId === nextDynastyId);
    if (firstEra) setEraId(firstEra.id);
    if (!yearText.trim()) setYearText('1');
  };

  const handleClearActiveMenu = () => {
    if (openMenu === 'y') {
      setYearText('');
      setMonth(null);
      setMonthText('');
      setIsLeapMonth(false);
      setDay(null);
      setDayText('');
    } else if (openMenu === 'm') {
      setMonth(null);
      setMonthText('');
      setIsLeapMonth(false);
      setDay(null);
      setDayText('');
    } else if (openMenu === 'd') {
      setDay(null);
      setDayText('');
    } else if (openMenu === 's') {
      setClockHour(null);
      setHourBranch(null);
      setHourText('');
    }
    setOpenMenu(null);
  };

  const handleSelectGridOption = (opt: PartOption) => {
    if (openMenu === 'y') {
      setYearText(opt.inputLabel ?? opt.label);
      setOpenMenu('m');
      return;
    }
    if (openMenu === 'm') {
      if (opt.key.startsWith('l:')) {
        setMonth(Number(opt.key.slice(2)));
        setIsLeapMonth(true);
        setMonthText(opt.inputLabel ?? opt.label);
      } else if (opt.key.startsWith('n:')) {
        setMonth(Number(opt.key.slice(2)));
        setIsLeapMonth(false);
        setMonthText(opt.inputLabel ?? opt.label);
      } else {
        const m = Number(opt.key);
        setMonth(m);
        setIsLeapMonth(false);
        setMonthText(String(m));
      }
      setOpenMenu('d');
      return;
    }
    if (openMenu === 'd') {
      setDay(Number(opt.key));
      setDayText(opt.inputLabel ?? opt.label);
      setOpenMenu('s');
      return;
    }
    if (openMenu === 's') {
      if (mode === 'gregorian') {
        setClockHour(Number(opt.key));
        setHourBranch(null);
        setHourText(opt.inputLabel ?? opt.label);
      } else {
        setHourBranch(opt.key as TimeBranch);
        setClockHour(null);
        setHourText(opt.inputLabel ?? opt.label);
      }
      setOpenMenu(null);
    }
  };

  const activeGridOptions =
    openMenu === 'y'
      ? yearOptions
      : openMenu === 'm'
        ? monthOptions
        : openMenu === 'd'
          ? dayOptions
          : openMenu === 's'
            ? hourOptions
            : [];

  const activeGridColsClass =
    openMenu === 'y'
      ? 'grid-cols-4'
      : openMenu === 'm'
        ? 'grid-cols-4'
        : openMenu === 'd'
          ? 'grid-cols-5'
          : openMenu === 's'
            ? mode === 'gregorian'
              ? 'grid-cols-6'
              : 'grid-cols-4'
            : 'grid-cols-4';

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="选择日期"
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        width: Math.min(440, window.innerWidth - 24),
      }}
      className="z-[120] rounded-lg border border-border bg-card text-foreground shadow-[var(--shadow-popover)] p-3 space-y-2.5"
    >
      {/* 1. 顶部模式栏：农历 / 公历 / 年号 / 自定义 + 年份带干支 */}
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
                onClick={() => handleSwitchMode(t.id)}
                className={cn(
                  'px-2.5 py-1 rounded text-[12.5px] transition-colors cursor-pointer',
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
              onChange={(e) => setIncludeGanzhi(e.target.checked)}
              className="rounded border-border accent-primary"
            />
            <span>年份带干支</span>
          </label>
        )}
      </div>

      {/* 2. 年号两级选择（仅年号模式，统一使用自定义 FormSelect） */}
      {mode === 'regnal' && (
        <div className="grid grid-cols-2 gap-2">
          <FormSelect
            aria-label="朝代"
            size="sm"
            value={dynastyId}
            onValueChange={handleDynastyChange}
            options={dynastySelectOptions}
          />
          <FormSelect
            aria-label="年号"
            size="sm"
            value={selectedEra?.id ?? ''}
            onValueChange={setEraId}
            options={eraSelectOptions}
          />
        </div>
      )}

      {/* 3. 输入区：自定义单行 OR 4 段可输可选框 + 全宽平铺网格下拉 */}
      {mode === 'phrase' ? (
        <input
          type="text"
          autoFocus
          value={phraseText}
          onChange={(e) => setPhraseText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && previewDate) {
              e.preventDefault();
              handleConfirm();
            }
          }}
          placeholder="手动输入日期"
          className="w-full h-9 rounded-md border border-border bg-card px-3 text-[13.5px] text-foreground placeholder:text-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      ) : (
        <div className="relative">
          <div className="flex items-center gap-1">
            {/* 年 */}
            <div className="relative flex items-center flex-[1.5] min-w-0">
              <input
                type="text"
                aria-label="年"
                value={yearText}
                onFocus={() => setOpenMenu('y')}
                placeholder={mode === 'regnal' ? '1' : '年'}
                onChange={(e) => setYearText(e.target.value)}
                onBlur={() => {
                  if (mode === 'chinese_lunisolar' && parsedYear !== null) {
                    setYearText(toChineseYearDigits(parsedYear));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && previewDate) {
                    e.preventDefault();
                    handleConfirm();
                  } else if (e.key === 'ArrowDown') {
                    setOpenMenu('y');
                  }
                }}
                className={cn(
                  'w-full h-8 rounded-md border bg-card pl-2 pr-6 text-[13px] text-foreground tabular-nums focus-visible:outline-none focus-visible:border-primary transition-colors',
                  openMenu === 'y'
                    ? 'border-primary ring-2 ring-primary/15'
                    : 'border-border',
                )}
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label="选择年"
                onClick={() => setOpenMenu((m) => (m === 'y' ? null : 'y'))}
                className="absolute right-0.5 h-7 w-5 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            </div>
            <span className="text-[12.5px] text-muted-foreground shrink-0">年</span>

            {/* 月 */}
            <div className="relative flex items-center flex-1 min-w-0">
              <input
                type="text"
                aria-label="月"
                value={monthText}
                onFocus={() => setOpenMenu('m')}
                onChange={(e) => {
                  const raw = e.target.value;
                  setMonthText(raw);
                  if (!raw.trim()) {
                    setMonth(null);
                    setIsLeapMonth(false);
                    setDay(null);
                    setDayText('');
                    return;
                  }
                  const parsed = parseMonthInput(raw, isLunarLike);
                  if (parsed) {
                    setMonth(parsed.month);
                    setIsLeapMonth(parsed.isLeapMonth);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && previewDate) {
                    e.preventDefault();
                    handleConfirm();
                  } else if (e.key === 'ArrowDown') {
                    setOpenMenu('m');
                  }
                }}
                className={cn(
                  'w-full h-8 rounded-md border bg-card pl-2 pr-6 text-[13px] text-foreground tabular-nums focus-visible:outline-none focus-visible:border-primary transition-colors',
                  openMenu === 'm'
                    ? 'border-primary ring-2 ring-primary/15'
                    : 'border-border',
                )}
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label="选择月"
                onClick={() => setOpenMenu((m) => (m === 'm' ? null : 'm'))}
                className="absolute right-0.5 h-7 w-5 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            </div>
            <span className="text-[12.5px] text-muted-foreground shrink-0">月</span>

            {/* 日 */}
            <div className="relative flex items-center flex-1 min-w-0">
              <input
                type="text"
                aria-label="日"
                value={dayText}
                onFocus={() => setOpenMenu('d')}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDayText(raw);
                  if (!raw.trim()) {
                    setDay(null);
                    return;
                  }
                  const parsed = parseDayInput(raw);
                  if (parsed !== null) setDay(Math.min(parsed, dayCount));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && previewDate) {
                    e.preventDefault();
                    handleConfirm();
                  } else if (e.key === 'ArrowDown') {
                    setOpenMenu('d');
                  }
                }}
                className={cn(
                  'w-full h-8 rounded-md border bg-card pl-2 pr-6 text-[13px] text-foreground tabular-nums focus-visible:outline-none focus-visible:border-primary transition-colors',
                  openMenu === 'd'
                    ? 'border-primary ring-2 ring-primary/15'
                    : 'border-border',
                )}
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label="选择日"
                onClick={() => setOpenMenu((m) => (m === 'd' ? null : 'd'))}
                className="absolute right-0.5 h-7 w-5 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            </div>
            <span className="text-[12.5px] text-muted-foreground shrink-0">日</span>

            {/* 时 */}
            <div className="relative flex items-center flex-1 min-w-0">
              <input
                type="text"
                aria-label={mode === 'gregorian' ? '时' : '时辰'}
                value={hourText}
                onFocus={() => setOpenMenu('s')}
                onChange={(e) => {
                  const raw = e.target.value;
                  setHourText(raw);
                  if (!raw.trim()) {
                    setClockHour(null);
                    setHourBranch(null);
                    return;
                  }
                  if (mode === 'gregorian') {
                    const h = parseClockHourInput(raw);
                    if (h !== null) {
                      setClockHour(h);
                      setHourBranch(null);
                    }
                  } else {
                    const b = parseBranchInput(raw);
                    if (b) {
                      setHourBranch(b);
                      setClockHour(null);
                    }
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && previewDate) {
                    e.preventDefault();
                    handleConfirm();
                  } else if (e.key === 'ArrowDown') {
                    setOpenMenu('s');
                  }
                }}
                className={cn(
                  'w-full h-8 rounded-md border bg-card pl-2 pr-6 text-[13px] text-foreground tabular-nums focus-visible:outline-none focus-visible:border-primary transition-colors',
                  openMenu === 's'
                    ? 'border-primary ring-2 ring-primary/15'
                    : 'border-border',
                )}
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label={mode === 'gregorian' ? '选择时' : '选择时辰'}
                onClick={() => setOpenMenu((m) => (m === 's' ? null : 's'))}
                className="absolute right-0.5 h-7 w-5 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            </div>
            <span className="text-[12.5px] text-muted-foreground shrink-0">时</span>
          </div>

          {/* 全宽平铺网格下拉浮层（与地点组件统一：可点击回退层级 + 平铺候选） */}
          {openMenu && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-lg border border-border bg-popover text-popover-foreground shadow-[var(--shadow-popover)] p-2">
              <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-border/60">
                <div className="flex items-center gap-1 text-[12px]">
                  {(
                    [
                      { id: 'y', label: '年' },
                      { id: 'm', label: '月' },
                      { id: 'd', label: '日' },
                      { id: 's', label: mode === 'gregorian' ? '时' : '时辰' },
                    ] as const
                  ).map((step) => (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => setOpenMenu(step.id)}
                      className={cn(
                        'px-2 py-0.5 rounded-md transition-colors cursor-pointer',
                        openMenu === step.id
                          ? 'bg-primary text-primary-foreground font-medium'
                          : 'text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]',
                      )}
                    >
                      {step.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleClearActiveMenu}
                  className="px-2 py-0.5 rounded-md text-[12px] text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer"
                >
                  不填
                </button>
              </div>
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
                    onClick={() => handleSelectGridOption(opt)}
                    className={cn(
                      'flex flex-col items-center justify-center rounded-md px-1.5 transition-colors cursor-pointer tabular-nums',
                      opt.hint ? 'py-1.5' : 'py-1.5 min-h-[32px]',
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
            </div>
          )}
        </div>
      )}

      {/* 4. 实时预览行 */}
      <div
        title={previewText || undefined}
        className="text-[12.5px] text-muted-foreground truncate tabular-nums px-0.5"
      >
        {previewText ? (
          <>
            <span>记为：</span>
            <span className="text-foreground font-medium">{previewText}</span>
            {regnalGregorianHint && (
              <span className="ml-1.5 text-muted-foreground">
                ({regnalGregorianHint})
              </span>
            )}
          </>
        ) : (
          <span>记为：—</span>
        )}
      </div>

      {/* 5. 底部操作栏：清空 | 取消 / 确定 */}
      <div className="flex items-center gap-2 pt-1.5 border-t border-border/70">
        <button
          type="button"
          onClick={handleClear}
          className="px-2 py-1 rounded text-[12.5px] text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
        >
          清空
        </button>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1 rounded-md border border-border bg-card text-[12.5px] text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
        >
          取消
        </button>
        <button
          type="button"
          disabled={!previewDate}
          onClick={handleConfirm}
          className="px-3.5 py-1 rounded-md bg-primary text-primary-foreground text-[12.5px] font-medium disabled:opacity-40 cursor-pointer"
        >
          确定
        </button>
      </div>
    </div>,
    document.body,
  );
};
