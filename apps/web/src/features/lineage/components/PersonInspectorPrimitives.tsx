import React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../../lib/utils';

interface InspectorSectionProps {
  testId?: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  onDragEnter?: React.DragEventHandler<HTMLElement>;
  onDragOver?: React.DragEventHandler<HTMLElement>;
  onDragLeave?: React.DragEventHandler<HTMLElement>;
  onDrop?: React.DragEventHandler<HTMLElement>;
}

/**
 * NocoDB 风格扁平无框分区（ADR-0198）：
 * 无外框、无折叠箭头、无组间分割线，仅以 13px/550 标题与父容器 gap-5（20px）建立节奏。
 */
export const InspectorSection: React.FC<InspectorSectionProps> = ({
  testId,
  title,
  action,
  children,
  className,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
}) => (
  <section
    data-testid={testId}
    onDragEnter={onDragEnter}
    onDragOver={onDragOver}
    onDragLeave={onDragLeave}
    onDrop={onDrop}
    className={cn('flex flex-col gap-2 min-w-0 relative', className)}
  >
    <div className="flex items-center justify-between gap-2 min-h-[20px]">
      <h3 className="text-[13px] font-[550] leading-[18px] text-[#1F293A] dark:text-foreground truncate">
        {title}
      </h3>
      {action && <div className="shrink-0 flex items-center">{action}</div>}
    </div>
    <div className="flex flex-col gap-2 min-w-0">{children}</div>
  </section>
);

interface InspectorPropertyRowProps {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * NocoDB 风格水平键值属性行（左 13px/500/#374151 标签 + 右 32px 控件）。
 */
export const InspectorPropertyRow: React.FC<InspectorPropertyRowProps> = ({
  label,
  htmlFor,
  children,
  className,
}) => (
  <div
    className={cn(
      'flex items-center justify-between gap-3 min-h-[32px] min-w-0',
      className,
    )}
  >
    {htmlFor ? (
      <label
        htmlFor={htmlFor}
        className="w-[68px] shrink-0 text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground truncate"
      >
        {label}
      </label>
    ) : (
      <span className="w-[68px] shrink-0 text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground truncate">
        {label}
      </span>
    )}
    <div className="flex-1 min-w-0">{children}</div>
  </div>
);

export const INSPECTOR_INPUT_CLASS =
  'h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 text-[13px] font-medium text-[#1F293A] dark:text-foreground placeholder:text-[#9CA3AF] placeholder:font-normal transition-colors focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed';

interface InspectorSegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface InspectorSegmentedControlProps<T extends string> {
  testId?: string;
  ariaLabel: string;
  value: T;
  options: ReadonlyArray<InspectorSegmentedOption<T>>;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/**
 * NocoDB 风格紧凑分段控件（26px 内项、6px 圆角、激活白底 + primary 描边与文字）。
 */
export function InspectorSegmentedControl<T extends string>({
  testId,
  ariaLabel,
  value,
  options,
  disabled = false,
  onChange,
}: InspectorSegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      data-testid={testId}
      className="inline-flex w-full h-8 items-center rounded-[8px] bg-[#F3F4F6] dark:bg-muted p-[3px] gap-0.5"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => {
              if (!disabled && opt.value !== value) {
                onChange(opt.value);
              }
            }}
            className={cn(
              'flex-1 h-[26px] rounded-[6px] px-2 text-[12px] leading-none transition-all cursor-pointer truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
              active
                ? 'bg-white dark:bg-card font-semibold text-primary shadow-[inset_0_0_0_1px_var(--primary),0_1px_2px_rgba(0,0,0,0.05)]'
                : 'font-medium text-[#374151] dark:text-muted-foreground hover:text-[#1F293A] dark:hover:text-foreground',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

interface InspectorDrillButtonProps {
  testId?: string;
  value?: string;
  placeholder?: string;
  ariaLabel?: string;
  readOnly?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * NocoDB 风格右侧下钻配置触发按钮（32px 高、8px 圆角、值左对齐 + 右侧微弱箭头）。
 */
export const InspectorDrillButton: React.FC<InspectorDrillButtonProps> = ({
  testId,
  value,
  placeholder = '未填写',
  ariaLabel,
  readOnly = false,
  onClick,
  className,
}) => {
  const isEmpty = !value?.trim();
  if (readOnly || !onClick) {
    return (
      <div
        data-testid={testId}
        className={cn(
          'h-8 w-full rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 flex items-center min-w-0 text-[13px]',
          isEmpty
            ? 'text-[#9CA3AF]'
            : 'font-medium text-[#1F293A] dark:text-foreground',
          className,
        )}
      >
        <span className="truncate tabular-nums">
          {isEmpty ? placeholder : value}
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn(
        'group h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center justify-between gap-2 min-w-0 text-[13px] text-left transition-colors cursor-pointer',
        'hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)]',
        'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20',
        className,
      )}
    >
      <span
        className={cn(
          'truncate tabular-nums',
          isEmpty
            ? 'font-normal text-[#9CA3AF]'
            : 'font-medium text-[#1F293A] dark:text-foreground',
        )}
      >
        {isEmpty ? placeholder : value}
      </span>
      <ChevronRight
        size={14}
        aria-hidden="true"
        className="shrink-0 text-[#9CA3AF] group-hover:text-[#4A5268] transition-colors"
      />
    </button>
  );
};
