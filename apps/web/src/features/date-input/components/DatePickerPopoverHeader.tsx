import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { DateQualifier, TimeBranch } from '@yunpu/shared';
import { cn } from '../../../lib/utils';
import {
  CALENDAR_TABS,
  QUALIFIER_OPTIONS,
  type PickerMode,
  type PickerStep,
} from './datePickerModel';

export interface DatePickerPopoverHeaderProps {
  mode: PickerMode;
  qualifier: DateQualifier;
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
  onActiveStepChange: (step: PickerStep) => void;
  onClearCurrentStep: () => void;
}

export const DatePickerPopoverHeader: React.FC<DatePickerPopoverHeaderProps> = ({
  mode,
  qualifier,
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
  onActiveStepChange,
  onClearCurrentStep,
}) => (
  <>
    {/* 1. 双历法切换栏：公历 / 农历 */}
    <div className="flex items-center justify-between gap-2">
      <div
        role="tablist"
        aria-label="选择历法"
        className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5 border border-border/60"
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
                'px-3 py-0.5 rounded text-[12.5px] transition-colors cursor-pointer',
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

      <div className="flex items-center gap-1.5 shrink-0">
        <div
          role="group"
          aria-label="日期精确度修饰"
          className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5 border border-border/60"
        >
          {QUALIFIER_OPTIONS.map((q) => {
            const active = qualifier === q.id;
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
    </div>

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
