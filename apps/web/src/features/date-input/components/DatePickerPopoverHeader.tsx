import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { CalendarDatePoint, DateQualifier, TimeBranch } from '@yunpu/shared';
import { cn } from '../../../lib/utils';
import { formatCalendarDatePoint } from '../date-format';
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
  rangeStart: CalendarDatePoint | null;
  rangeEnd: CalendarDatePoint | null;
  rangeOngoing: boolean;
  rangeOrderError: string | null;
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
  onRangeSlotChange: (slot: RangeSlot) => void;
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
  rangeStart,
  rangeEnd,
  rangeOngoing,
  rangeOrderError,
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
  onRangeSlotChange,
  onToggleRangeOngoing,
  onActiveStepChange,
  onClearCurrentStep,
}) => {
  const startSlotText = rangeStart ? formatCalendarDatePoint(rangeStart) : '';
  const endSlotText = rangeOngoing
    ? '至今'
    : rangeEnd
      ? formatCalendarDatePoint(rangeEnd)
      : '';

  return (
    <>
      {/* 1. 双历法切换栏：公历 / 农历 + 精确/约/以前/以后/范围 */}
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

        <div className="flex items-center gap-1 shrink-0">
          <div
            role="group"
            aria-label="日期精确度修饰"
            className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5 border border-border/60"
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
                    'px-1.5 py-0.5 rounded text-[11.5px] transition-colors cursor-pointer',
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
                  'px-1.5 py-0.5 rounded text-[11.5px] transition-colors cursor-pointer',
                  isRangeMode
                    ? 'bg-card text-foreground font-medium shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {RANGE_QUALIFIER_LABEL}
              </button>
            )}
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClearCurrentStep}
            className="px-1.5 py-0.5 rounded-md text-[12px] text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer shrink-0"
          >
            不填
          </button>
        </div>
      </div>

      {/* 1.5 范围模式下的两行起止日期槽位 */}
      {isRangeMode && (
        <div className="space-y-1.5">
          <button
            type="button"
            aria-pressed={rangeSlot === 'start'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onRangeSlotChange('start')}
            className={cn(
              'w-full flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors cursor-pointer',
              rangeSlot === 'start'
                ? 'border-primary bg-primary/5 text-foreground'
                : 'border-border/70 bg-[var(--surface-subtle)]/50 text-foreground hover:bg-[var(--surface-hover)]',
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={cn(
                  'text-[11.5px] px-1.5 py-0.5 rounded font-medium shrink-0',
                  rangeSlot === 'start'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                开始
              </span>
              <span
                className={cn(
                  'text-[13px] truncate tabular-nums',
                  startSlotText ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                {startSlotText || '请选择开始日期'}
              </span>
            </span>
            {rangeStart && (
              <span className="text-[11px] text-muted-foreground shrink-0">
                {rangeStart.calendar === 'lunar' ? '农历' : '公历'}
              </span>
            )}
          </button>

          <div
            role="button"
            tabIndex={0}
            aria-pressed={rangeSlot === 'end'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onRangeSlotChange('end')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onRangeSlotChange('end');
              }
            }}
            className={cn(
              'w-full flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors cursor-pointer',
              rangeSlot === 'end'
                ? 'border-primary bg-primary/5 text-foreground'
                : 'border-border/70 bg-[var(--surface-subtle)]/50 text-foreground hover:bg-[var(--surface-hover)]',
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={cn(
                  'text-[11.5px] px-1.5 py-0.5 rounded font-medium shrink-0',
                  rangeSlot === 'end'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                结束
              </span>
              <span
                className={cn(
                  'text-[13px] truncate tabular-nums',
                  endSlotText ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                {endSlotText || '请选择结束日期'}
              </span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              {rangeEnd && !rangeOngoing && (
                <span className="text-[11px] text-muted-foreground">
                  {rangeEnd.calendar === 'lunar' ? '农历' : '公历'}
                </span>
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
                  'px-2 py-0.5 rounded text-[11.5px] border transition-colors cursor-pointer',
                  rangeOngoing
                    ? 'border-primary bg-primary text-primary-foreground font-medium'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground hover:border-foreground/30',
                )}
              >
                至今
              </button>
            </span>
          </div>

          {rangeOrderError && (
            <p className="text-[11.5px] text-destructive px-0.5 leading-snug">
              {rangeOrderError}
            </p>
          )}
        </div>
      )}

      {/* 2. 可点击回退的面包屑条 */}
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
      </div>
    </>
  );
};
