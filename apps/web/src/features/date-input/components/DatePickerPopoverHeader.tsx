import React from 'react';
import { ChevronRight, X } from 'lucide-react';
import type { DateQualifier, TimeBranch } from '@yunpu/shared';
import { cn } from '../../../lib/utils';
import {
  CALENDAR_TABS,
  QUALIFIER_OPTIONS,
  RANGE_QUALIFIER_LABEL,
  type PickerMode,
  type PickerStep,
  type RangeSlot,
} from './datePickerModel';

export interface DatePickerPopoverHeaderProps {
  mode: PickerMode;
  qualifier: DateQualifier;
  allowRange: boolean;
  isRangeMode: boolean;
  rangeSlot: RangeSlot;
  startInputRef: React.RefObject<HTMLInputElement | null>;
  endInputRef: React.RefObject<HTMLInputElement | null>;
  startInputValue: string;
  endInputValue: string;
  rangeOngoing: boolean;
  rangeError: string | null;
  activeStep: PickerStep;
  selectedYear: number | null;
  selectedMonth: number | null;
  selectedDay: number | null;
  selectedClockHour: number | null;
  selectedBranch: TimeBranch | null;
  yearCrumbLabel: string;
  monthCrumbLabel: string;
  dayCrumbLabel: string;
  hourCrumbLabel: string;
  onSwitchMode: (nextMode: PickerMode) => void;
  onQualifierChange: (nextQualifier: DateQualifier) => void;
  onSelectRangeMode: () => void;
  onRangeSlotFocus: (slot: RangeSlot) => void;
  onRangeInputChange: (slot: RangeSlot, nextText: string) => void;
  onRangeInputKeyDown: (
    slot: RangeSlot,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => void;
  onRangeInputBlur: (slot: RangeSlot) => void;
  onRangeInputClear: (slot: RangeSlot) => void;
  onRangeCompositionStart: () => void;
  onRangeCompositionEnd: () => void;
  onToggleRangeOngoing: () => void;
  onActiveStepChange: (step: PickerStep) => void;
  onClearCurrentStep: () => void;
}

export const DatePickerPopoverHeader: React.FC<DatePickerPopoverHeaderProps> = ({
  mode,
  qualifier,
  allowRange,
  isRangeMode,
  rangeSlot,
  startInputRef,
  endInputRef,
  startInputValue,
  endInputValue,
  rangeOngoing,
  rangeError,
  activeStep,
  selectedYear,
  selectedMonth,
  selectedDay,
  selectedClockHour,
  selectedBranch,
  yearCrumbLabel,
  monthCrumbLabel,
  dayCrumbLabel,
  hourCrumbLabel,
  onSwitchMode,
  onQualifierChange,
  onSelectRangeMode,
  onRangeSlotFocus,
  onRangeInputChange,
  onRangeInputKeyDown,
  onRangeInputBlur,
  onRangeInputClear,
  onRangeCompositionStart,
  onRangeCompositionEnd,
  onToggleRangeOngoing,
  onActiveStepChange,
  onClearCurrentStep,
}) => (
  <>
    {/* 1. 顶栏：公历/农历 + 精确/约/以前/以后/范围 */}
    <div className="flex items-center justify-between gap-2">
      <div
        role="tablist"
        aria-label="选择历法"
        className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5 border border-border/60 shrink-0"
      >
        {CALENDAR_TABS.map((t) => {
          const active = mode === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              title={t.title}
              aria-selected={active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onSwitchMode(t.id)}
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

      <div
        role="group"
        aria-label="日期精确度修饰"
        className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5 border border-border/60 shrink-0"
      >
        {QUALIFIER_OPTIONS.map((q) => {
          const active = !isRangeMode && qualifier === q.id;
          return (
            <button
              key={q.id}
              type="button"
              aria-pressed={active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onQualifierChange(q.id)}
              className={cn(
                'px-2 py-0.5 rounded text-[11.5px] transition-colors cursor-pointer',
                active
                  ? 'bg-card text-foreground font-medium shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {q.label}
            </button>
          );
        })}
        {allowRange && (
          <button
            type="button"
            aria-pressed={isRangeMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onSelectRangeMode}
            className={cn(
              'px-2 py-0.5 rounded text-[11.5px] transition-colors cursor-pointer',
              isRangeMode
                ? 'bg-card text-foreground font-medium shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {RANGE_QUALIFIER_LABEL}
          </button>
        )}
      </div>
    </div>

    {/* 1.5 范围模式下的两行可输入起止日期框 */}
    {isRangeMode && (
      <div className="space-y-1.5">
        <div
          onClick={() => {
            onRangeSlotFocus('start');
            startInputRef.current?.focus();
          }}
          className={cn(
            'flex items-center gap-2 rounded-md border px-2 py-1 transition-colors cursor-text',
            rangeSlot === 'start'
              ? 'border-primary ring-1 ring-primary/20 bg-card'
              : 'border-border/70 bg-[var(--surface-subtle)]/50 hover:border-border',
          )}
        >
          <span
            className={cn(
              'text-[11.5px] px-1.5 py-0.5 rounded font-medium shrink-0 select-none',
              rangeSlot === 'start'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground',
            )}
          >
            开始
          </span>
          <input
            ref={startInputRef}
            type="text"
            autoComplete="off"
            data-1p-ignore=""
            data-lpignore=""
            data-bwignore=""
            aria-label="开始日期"
            value={startInputValue}
            placeholder="输入或点选开始日期（如 2018、2018.9）"
            onFocus={() => onRangeSlotFocus('start')}
            onChange={(e) => onRangeInputChange('start', e.target.value)}
            onKeyDown={(e) => onRangeInputKeyDown('start', e)}
            onBlur={() => onRangeInputBlur('start')}
            onCompositionStart={onRangeCompositionStart}
            onCompositionEnd={onRangeCompositionEnd}
            className="flex-1 min-w-0 bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground/75 focus:outline-none tabular-nums"
          />
          {startInputValue.trim() && (
            <button
              type="button"
              aria-label="清空开始日期"
              title="清空开始日期"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                onRangeInputClear('start');
                startInputRef.current?.focus();
              }}
              className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
            >
              <X size={12} aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          onClick={() => {
            onRangeSlotFocus('end');
            endInputRef.current?.focus();
          }}
          className={cn(
            'flex items-center gap-2 rounded-md border px-2 py-1 transition-colors cursor-text',
            rangeSlot === 'end'
              ? 'border-primary ring-1 ring-primary/20 bg-card'
              : 'border-border/70 bg-[var(--surface-subtle)]/50 hover:border-border',
          )}
        >
          <span
            className={cn(
              'text-[11.5px] px-1.5 py-0.5 rounded font-medium shrink-0 select-none',
              rangeSlot === 'end'
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground',
            )}
          >
            结束
          </span>
          <input
            ref={endInputRef}
            type="text"
            autoComplete="off"
            data-1p-ignore=""
            data-lpignore=""
            data-bwignore=""
            aria-label="结束日期"
            value={endInputValue}
            placeholder="输入或点选结束日期，或点右侧至今"
            onFocus={() => onRangeSlotFocus('end')}
            onChange={(e) => onRangeInputChange('end', e.target.value)}
            onKeyDown={(e) => onRangeInputKeyDown('end', e)}
            onBlur={() => onRangeInputBlur('end')}
            onCompositionStart={onRangeCompositionStart}
            onCompositionEnd={onRangeCompositionEnd}
            className="flex-1 min-w-0 bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground/75 focus:outline-none tabular-nums"
          />
          {(endInputValue.trim() || rangeOngoing) && (
            <button
              type="button"
              aria-label="清空结束日期"
              title="清空结束日期"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                onRangeInputClear('end');
                endInputRef.current?.focus();
              }}
              className="h-5 w-5 rounded flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
            >
              <X size={12} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            aria-pressed={rangeOngoing}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleRangeOngoing();
            }}
            className={cn(
              'px-2 py-0.5 rounded text-[11.5px] border transition-colors cursor-pointer shrink-0',
              rangeOngoing
                ? 'border-primary bg-primary text-primary-foreground font-medium'
                : 'border-border bg-card text-muted-foreground hover:text-foreground hover:border-foreground/30',
            )}
          >
            至今
          </button>
        </div>

        {rangeError && (
          <p className="text-[11.5px] text-destructive px-0.5 leading-snug">
            {rangeError}
          </p>
        )}
      </div>
    )}

    {/* 2. 可点击回退的面包屑条 + 右侧「不填」 */}
    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/60">
      <div className="flex items-center flex-wrap gap-1 text-[12.5px] min-w-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onActiveStepChange('y')}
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
              onClick={() => onActiveStepChange('m')}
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
              onClick={() => onActiveStepChange('d')}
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

        {!isRangeMode &&
          selectedYear !== null &&
          selectedMonth !== null &&
          selectedDay !== null && (
            <>
              <ChevronRight
                size={12}
                className="text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onActiveStepChange('s')}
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
        onClick={onClearCurrentStep}
        className="px-2 py-0.5 rounded-md text-[12px] text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer shrink-0"
      >
        不填
      </button>
    </div>
  </>
);
