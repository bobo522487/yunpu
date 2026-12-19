import React from 'react';
import { ChevronRight } from 'lucide-react';
import { FormSelect } from '@/components/ui/form-select';
import type { TimeBranch } from '@yunpu/shared';
import { cn } from '../../../lib/utils';
import type { ThreeEraBand } from '../date-format';
import {
  ERA_BAND_TABS,
  type PickerStep,
} from './datePickerModel';

export interface DatePickerPopoverHeaderProps {
  eraBand: ThreeEraBand;
  isLunarSub: boolean;
  dynastyId: string;
  selectedEraId: string;
  dynastySelectOptions: Array<{ value: string; label: string }>;
  eraSelectOptions: Array<{ value: string; label: string }>;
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
  onSwitchBand: (nextBand: ThreeEraBand) => void;
  onSwitchSubCalendar: (sub: 'solar' | 'lunar') => void;
  onDynastyChange: (nextDynastyId: string) => void;
  onEraChange: (nextEraId: string) => void;
  onActiveStepChange: (step: PickerStep) => void;
  onClearCurrentStep: () => void;
}

export const DatePickerPopoverHeader: React.FC<DatePickerPopoverHeaderProps> = ({
  eraBand,
  isLunarSub,
  dynastyId,
  selectedEraId,
  dynastySelectOptions,
  eraSelectOptions,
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
  onSwitchBand,
  onSwitchSubCalendar,
  onDynastyChange,
  onEraChange,
  onActiveStepChange,
  onClearCurrentStep,
}) => (
  <>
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
              onClick={() => onSwitchBand(t.id)}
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
            onClick={() => onSwitchSubCalendar('solar')}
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
            onClick={() => onSwitchSubCalendar('lunar')}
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
          onValueChange={onDynastyChange}
          options={dynastySelectOptions}
        />
        <FormSelect
          aria-label="年号"
          size="sm"
          columns={2}
          value={selectedEraId}
          onValueChange={onEraChange}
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
