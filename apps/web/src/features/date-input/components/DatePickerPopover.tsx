import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
  computeRegnalGregorianYear,
  getGregorianDayOptions,
  getLunarYearInfo,
  LUNAR_DAY_LABELS,
  LUNAR_MONTH_LABELS,
  TRADITIONAL_BRANCHES,
} from '../calendar-adapter';
import { finalizeGenealogyDate } from '../date-core';
import { formatGenealogyDate } from '../date-format';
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

type PickerTab = 'gregorian' | 'chinese_lunisolar' | 'regnal' | 'phrase';
type PickerSlot = 'month' | 'day' | 'hour';

export interface DatePickerPopoverProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  value: GenealogyDate | null;
  onClose: () => void;
  onConfirm: (value: GenealogyDate | null) => void;
  minYear?: number;
  maxYear?: number;
}

const TABS: ReadonlyArray<{ id: PickerTab; label: string }> = [
  { id: 'gregorian', label: '公历' },
  { id: 'chinese_lunisolar', label: '农历' },
  { id: 'regnal', label: '年号' },
  { id: 'phrase', label: '自定义' },
];

const SHICHEN_RANGES: Record<TimeBranch, string> = {
  zi: '23:00-00:59',
  chou: '01:00-02:59',
  yin: '03:00-04:59',
  mao: '05:00-06:59',
  chen: '07:00-08:59',
  si: '09:00-10:59',
  wu: '11:00-12:59',
  wei: '13:00-14:59',
  shen: '15:00-16:59',
  you: '17:00-18:59',
  xu: '19:00-20:59',
  hai: '21:00-22:59',
};

function deriveInitialTab(value: GenealogyDate | null): PickerTab {
  if (!value) return 'gregorian';
  if (value.kind === 'phrase') return 'phrase';
  if (value.kind === 'date') {
    if (value.calendar === 'chinese_lunisolar') return 'chinese_lunisolar';
    if (value.calendar === 'regnal') return 'regnal';
  }
  return 'gregorian';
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
  const yearInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<PickerTab>('gregorian');
  const [activeSlot, setActiveSlot] = useState<PickerSlot>('month');

  // 年份手工输入字符串
  const [yearText, setYearText] = useState('');
  const [month, setMonth] = useState<number | null>(null);
  const [isLeapMonth, setIsLeapMonth] = useState(false);
  const [day, setDay] = useState<number | null>(null);
  const [hourBranch, setHourBranch] = useState<TimeBranch | null>(null);

  // 年号两级选择：朝代 -> 帝王/年号
  const [dynastyId, setDynastyId] = useState<string>(DYNASTIES[1]?.id ?? 'qing');
  const [eraId, setEraId] = useState<string>(
    REIGN_ERAS.find((e) => e.dynastyId === 'qing')?.id ?? REIGN_ERAS[0]?.id ?? '',
  );

  // 自定义原文
  const [phraseText, setPhraseText] = useState('');

  // 浮层定位
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // 打开时从 value 初始化草稿
  useEffect(() => {
    if (!open) return;
    const initTab = deriveInitialTab(value);
    setTab(initTab);
    setActiveSlot('month');

    const timeBranch =
      value?.time?.type === 'traditional_hour' ? value.time.branch : null;
    setHourBranch(timeBranch);

    if (!value) {
      setYearText('');
      setMonth(null);
      setIsLeapMonth(false);
      setDay(null);
      setPhraseText('');
      return;
    }

    if (value.kind === 'phrase') {
      setPhraseText(value.originalText || '');
      setYearText('');
      setMonth(null);
      setIsLeapMonth(false);
      setDay(null);
      return;
    }

    if (value.kind === 'date') {
      if (value.calendar === 'gregorian') {
        const p = value.parts as GregorianParts;
        setYearText(Number.isInteger(p.year) ? String(p.year) : '');
        setMonth(p.month ?? null);
        setIsLeapMonth(false);
        setDay(p.day ?? null);
        return;
      }
      if (value.calendar === 'chinese_lunisolar') {
        const p = value.parts as LunarParts;
        setYearText(Number.isInteger(p.year) ? String(p.year) : '');
        setMonth(p.month ?? null);
        setIsLeapMonth(Boolean(p.isLeapMonth));
        setDay(p.day ?? null);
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
        setDay(p.day ?? null);
        return;
      }
    }

    setYearText('');
    setMonth(null);
    setIsLeapMonth(false);
    setDay(null);
  }, [open, value]);

  // 计算浮层位置（贴近 anchorEl，靠近底部自动向上翻）
  useEffect(() => {
    if (!open || !anchorEl) return;
    const updatePosition = () => {
      const rect = anchorEl.getBoundingClientRect();
      const width = Math.min(416, window.innerWidth - 24);
      const estimatedHeight = 380;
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

  const parsedYear = useMemo(() => {
    const trimmed = yearText.trim();
    if (!trimmed || !/^-?\d+$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isSafeInteger(n) ? n : null;
  }, [yearText]);

  const lunarInfo = useMemo(() => {
    if (tab !== 'chinese_lunisolar' || parsedYear === null) return null;
    try {
      return getLunarYearInfo(parsedYear);
    } catch {
      return null;
    }
  }, [tab, parsedYear]);

  const dayOptions = useMemo(() => {
    if (tab === 'gregorian') {
      const y = parsedYear ?? 2000;
      const m = month ?? 1;
      return getGregorianDayOptions(y, m);
    }
    if (tab === 'chinese_lunisolar' && lunarInfo?.supported && month) {
      const matched = lunarInfo.months.find(
        (m) => m.month === month && m.isLeapMonth === isLeapMonth,
      );
      const count = matched?.days ?? 30;
      return Array.from({ length: count }, (_, i) => i + 1);
    }
    return Array.from({ length: 30 }, (_, i) => i + 1);
  }, [tab, parsedYear, month, isLeapMonth, lunarInfo]);

  const previewDate = useMemo<GenealogyDate | null>(() => {
    const time: DateTimeValue | null = hourBranch
      ? { type: 'traditional_hour', branch: hourBranch }
      : null;

    if (tab === 'phrase') {
      const text = phraseText.trim();
      if (!text) return null;
      return {
        schemaVersion: 1,
        kind: 'phrase',
        originalText: text,
        ...(time ? { time } : {}),
      };
    }

    if (parsedYear === null) return null;

    const precision: DatePrecision =
      month !== null && day !== null
        ? 'day'
        : month !== null
          ? 'month'
          : 'year';

    if (tab === 'gregorian') {
      if (parsedYear < minYear || parsedYear > maxYear) return null;
      const safeDay =
        precision === 'day' && day !== null
          ? Math.min(day, dayOptions.length)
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

    if (tab === 'chinese_lunisolar') {
      if (parsedYear < minYear || parsedYear > maxYear) return null;
      const safeDay =
        precision === 'day' && day !== null
          ? Math.min(day, dayOptions.length)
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
        ...(time ? { time } : {}),
      });
    }

    // regnal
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
    tab,
    phraseText,
    parsedYear,
    month,
    isLeapMonth,
    day,
    hourBranch,
    minYear,
    maxYear,
    dayOptions.length,
    selectedEra,
  ]);

  const regnalGregorianHint = useMemo(() => {
    if (tab !== 'regnal' || !selectedEra || parsedYear === null) return null;
    if (parsedYear < 1 || parsedYear > selectedEra.maxYear) return null;
    const gYear = computeRegnalGregorianYear(selectedEra, parsedYear);
    return gYear < 0 ? `公元前${Math.abs(gYear)}` : `${gYear}`;
  }, [tab, selectedEra, parsedYear]);

  if (!open || !pos || typeof document === 'undefined') return null;

  const monthSlotLabel =
    month === null
      ? '月'
      : tab === 'gregorian'
        ? `${month}月`
        : `${isLeapMonth ? '闰' : ''}${LUNAR_MONTH_LABELS[month] ?? `${month}月`}`;

  const daySlotLabel =
    day === null
      ? '日'
      : tab === 'gregorian'
        ? `${day}日`
        : (LUNAR_DAY_LABELS[day - 1] ?? `${day}日`);

  const hourSlotLabel =
    hourBranch === null
      ? '时辰'
      : (TRADITIONAL_BRANCHES.find((b) => b.branch === hourBranch)?.label ??
        '时辰');

  const handleSave = () => {
    if (!previewDate) return;
    onConfirm(previewDate);
    onClose();
  };

  const handleDynastyChange = (nextDynastyId: string) => {
    setDynastyId(nextDynastyId);
    const firstEra = REIGN_ERAS.find((e) => e.dynastyId === nextDynastyId);
    if (firstEra) setEraId(firstEra.id);
    if (!yearText.trim()) setYearText('1');
  };

  const previewText = previewDate ? formatGenealogyDate(previewDate) : '';

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="选择日期"
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        width: Math.min(416, window.innerWidth - 24),
      }}
      className="z-[120] rounded-xl border border-border bg-card text-foreground shadow-xl overflow-hidden"
    >
      {/* 1. 顶部 4 档历法 Tab + 关闭 */}
      <div className="flex items-center justify-between border-b border-border px-3.5">
        <div role="tablist" className="flex items-center gap-4">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(t.id);
                  if (t.id === 'gregorian') setIsLeapMonth(false);
                  if (t.id === 'regnal' && !yearText.trim()) setYearText('1');
                }}
                className={cn(
                  'relative py-2.5 text-[13.5px] transition-colors cursor-pointer',
                  active
                    ? 'font-semibold text-primary'
                    : 'font-medium text-muted-foreground hover:text-foreground',
                )}
              >
                {t.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-primary rounded-full"
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground cursor-pointer"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      {/* 2. 主体内容 */}
      {tab === 'phrase' ? (
        <div className="p-4 space-y-3">
          <input
            type="text"
            autoFocus
            value={phraseText}
            onChange={(e) => setPhraseText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && previewDate) {
                e.preventDefault();
                handleSave();
              }
            }}
            placeholder="输入自定义日期，如：约清末、民国初"
            className="w-full h-9 rounded-md border border-border bg-card px-3 text-[14px] text-foreground placeholder:text-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      ) : (
        <div className="p-3.5 space-y-3">
          {/* 年号朝代/帝王两级选择 */}
          {tab === 'regnal' && (
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="朝代"
                value={dynastyId}
                onChange={(e) => handleDynastyChange(e.target.value)}
                className="h-8 rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {DYNASTIES.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="年号"
                value={selectedEra?.id ?? ''}
                onChange={(e) => setEraId(e.target.value)}
                className="h-8 rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {erasForDynasty.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.eraName} · {e.ruler}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 4 栏状态头：年份手工输入 | 月 | 日 | 时辰 */}
          <div className="grid grid-cols-4 gap-1.5">
            <div className="relative">
              <input
                ref={yearInputRef}
                type="text"
                inputMode="numeric"
                aria-label={tab === 'regnal' ? '年号年数' : '年份'}
                value={yearText}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^\d-]/g, '');
                  setYearText(cleaned);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && previewDate) {
                    e.preventDefault();
                    handleSave();
                  }
                }}
                placeholder={
                  tab === 'regnal'
                    ? `1–${selectedEra?.maxYear ?? 60}年`
                    : '输入年份'
                }
                className="w-full h-8 rounded-md border border-border bg-card px-2 text-center text-[13px] font-medium text-foreground placeholder:text-placeholder tabular-nums focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary"
              />
            </div>

            {(
              [
                { id: 'month', label: monthSlotLabel },
                { id: 'day', label: daySlotLabel },
                { id: 'hour', label: hourSlotLabel },
              ] as const
            ).map((slot) => {
              const active = activeSlot === slot.id;
              const filled =
                (slot.id === 'month' && month !== null) ||
                (slot.id === 'day' && day !== null) ||
                (slot.id === 'hour' && hourBranch !== null);
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setActiveSlot(slot.id)}
                  className={cn(
                    'h-8 rounded-md border text-[13px] tabular-nums transition-colors cursor-pointer truncate px-1.5',
                    active
                      ? 'border-primary bg-[var(--surface-active)] text-primary font-semibold'
                      : filled
                        ? 'border-border bg-card text-foreground font-medium hover:bg-[var(--surface-hover)]'
                        : 'border-border bg-[var(--surface-subtle)] text-muted-foreground hover:bg-[var(--surface-hover)]',
                  )}
                >
                  {slot.label}
                </button>
              );
            })}
          </div>

          {/* 网格点选区 */}
          <div className="min-h-[168px]">
            {activeSlot === 'month' && (
              <div className="space-y-2">
                {tab === 'chinese_lunisolar' &&
                  lunarInfo?.leapMonth &&
                  lunarInfo.leapMonth > 0 && (
                    <label className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isLeapMonth}
                        onChange={(e) => {
                          setIsLeapMonth(e.target.checked);
                          if (e.target.checked) setMonth(lunarInfo.leapMonth);
                        }}
                      />
                      <span>
                        闰{LUNAR_MONTH_LABELS[lunarInfo.leapMonth]}
                      </span>
                    </label>
                  )}

                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMonth(null);
                      setIsLeapMonth(false);
                      setDay(null);
                    }}
                    className={cn(
                      'h-9 rounded-md text-[13px] transition-colors cursor-pointer',
                      month === null
                        ? 'bg-primary text-primary-foreground font-medium'
                        : 'bg-[var(--surface-subtle)] text-muted-foreground hover:bg-[var(--surface-hover)]',
                    )}
                  >
                    -
                  </button>
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => {
                    const selected = month === m;
                    const text =
                      tab === 'gregorian'
                        ? `${m}月`
                        : (LUNAR_MONTH_LABELS[m] ?? `${m}月`);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setMonth(m);
                          if (
                            tab === 'chinese_lunisolar' &&
                            lunarInfo?.leapMonth !== m
                          ) {
                            setIsLeapMonth(false);
                          }
                          setActiveSlot('day');
                        }}
                        className={cn(
                          'h-9 rounded-md text-[13px] tabular-nums transition-colors cursor-pointer',
                          selected
                            ? 'bg-primary text-primary-foreground font-semibold'
                            : 'bg-[var(--surface-subtle)]/70 text-foreground hover:bg-[var(--surface-hover)]',
                        )}
                      >
                        {text}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeSlot === 'day' && (
              <div className="grid grid-cols-7 gap-1">
                <button
                  type="button"
                  onClick={() => setDay(null)}
                  className={cn(
                    'h-8 rounded-md text-[12px] transition-colors cursor-pointer',
                    day === null
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'bg-[var(--surface-subtle)] text-muted-foreground hover:bg-[var(--surface-hover)]',
                  )}
                >
                  -
                </button>
                {dayOptions.map((d) => {
                  const selected = day === d;
                  const text =
                    tab === 'gregorian'
                      ? String(d)
                      : (LUNAR_DAY_LABELS[d - 1] ?? String(d));
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setDay(d);
                        setActiveSlot('hour');
                      }}
                      className={cn(
                        'h-8 rounded-md text-[12px] tabular-nums transition-colors cursor-pointer',
                        selected
                          ? 'bg-primary text-primary-foreground font-semibold'
                          : 'bg-[var(--surface-subtle)]/70 text-foreground hover:bg-[var(--surface-hover)]',
                      )}
                    >
                      {text}
                    </button>
                  );
                })}
              </div>
            )}

            {activeSlot === 'hour' && (
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setHourBranch(null)}
                  className={cn(
                    'h-11 rounded-md text-[13px] transition-colors cursor-pointer flex items-center justify-center',
                    hourBranch === null
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'bg-[var(--surface-subtle)] text-muted-foreground hover:bg-[var(--surface-hover)]',
                  )}
                >
                  -
                </button>
                {TRADITIONAL_BRANCHES.map((item) => {
                  const selected = hourBranch === item.branch;
                  return (
                    <button
                      key={item.branch}
                      type="button"
                      onClick={() => setHourBranch(item.branch)}
                      className={cn(
                        'h-11 rounded-md px-1 transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight',
                        selected
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-[var(--surface-subtle)]/70 text-foreground hover:bg-[var(--surface-hover)]',
                      )}
                    >
                      <span className="text-[13px] font-medium">
                        {item.label}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] tabular-nums mt-0.5',
                          selected
                            ? 'text-primary-foreground/85'
                            : 'text-muted-foreground',
                        )}
                      >
                        {SHICHEN_RANGES[item.branch]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. 底部实时预览 + 保存 */}
      <div className="flex items-center justify-between gap-2 border-t border-border bg-[var(--surface-subtle)]/60 px-3.5 py-2.5">
        <div className="min-w-0 flex-1 text-[13px] text-foreground truncate tabular-nums">
          {previewText ? (
            <>
              <span>{previewText}</span>
              {regnalGregorianHint && (
                <span className="ml-1.5 text-[12px] text-muted-foreground">
                  ({regnalGregorianHint})
                </span>
              )}
            </>
          ) : (
            <span className="text-muted-foreground text-[12px]">
              {tab === 'phrase' ? '输入自定义文本' : '请输入年份'}
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={!previewDate}
          onClick={handleSave}
          className="px-3.5 py-1 rounded-full bg-primary text-primary-foreground text-[13px] font-medium disabled:opacity-40 cursor-pointer shrink-0"
        >
          保存
        </button>
      </div>
    </div>,
    document.body,
  );
};
