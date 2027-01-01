import React from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Switch } from './switch';

export interface InspectorHeaderBarProps {
  section?: string;
  title: string;
  badge?: string;
  action?: React.ReactNode;
  backLabel?: string;
  onBack?: () => void;
  testId?: string;
  className?: string;
}

/**
 * NocoDB 风格固定 40px 单行面包屑顶栏（ADR-0198 / ADR-0199）：
 * - 根视图：`分节 / 当前项` + 可选右侧 20px 极简灰底微徽标
 * - 下钻视图：`← 返回 / 字段名`
 */
export const InspectorHeaderBar: React.FC<InspectorHeaderBarProps> = ({
  section,
  title,
  badge,
  action,
  backLabel,
  onBack,
  testId,
  className,
}) => (
  <header
    data-testid={testId}
    className={cn(
      'shrink-0 h-10 px-4 border-b border-[#E7E7E9] dark:border-border bg-white dark:bg-background flex items-center justify-between gap-2 min-w-0',
      className,
    )}
  >
    <div className="flex items-center gap-1.5 min-w-0 text-[13px] leading-none">
      {onBack ? (
        <>
          <button
            type="button"
            onClick={onBack}
            aria-label={backLabel ? `返回${backLabel}` : '返回'}
            className="inline-flex items-center gap-1 text-[#4A5268] dark:text-muted-foreground hover:text-[#1F293A] dark:hover:text-foreground transition-colors cursor-pointer shrink-0 max-w-[120px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            <ArrowLeft size={14} className="shrink-0" />
            <span className="truncate font-medium">{backLabel || '返回'}</span>
          </button>
          <span
            className="text-[#9CA3AF] dark:text-muted-foreground/50 shrink-0 select-none"
            aria-hidden="true"
          >
            /
          </span>
          <span className="font-[550] text-[#1F293A] dark:text-foreground truncate">
            {title}
          </span>
        </>
      ) : (
        <>
          {section && (
            <>
              <span className="text-[#6A7184] dark:text-muted-foreground truncate max-w-[100px] shrink-0">
                {section}
              </span>
              <span
                className="text-[#9CA3AF] dark:text-muted-foreground/50 shrink-0 select-none"
                aria-hidden="true"
              >
                /
              </span>
            </>
          )}
          <span className="font-[550] text-[#1F293A] dark:text-foreground truncate">
            {title}
          </span>
        </>
      )}
    </div>

    {!onBack && (action || badge) && (
      <div className="shrink-0 flex items-center gap-1.5">
        {action}
        {badge && (
          <span className="shrink-0 inline-flex items-center h-5 px-1.5 rounded-[5px] bg-[#F5F6F7] dark:bg-muted text-[11px] font-medium text-[#4A5268] dark:text-muted-foreground whitespace-nowrap">
            {badge}
          </span>
        )}
      </div>
    )}
  </header>
);

export interface InspectorSectionProps {
  testId?: string;
  title?: string;
  ariaLabel?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  onPointerDown?: React.PointerEventHandler<HTMLElement>;
  onDragEnter?: React.DragEventHandler<HTMLElement>;
  onDragOver?: React.DragEventHandler<HTMLElement>;
  onDragLeave?: React.DragEventHandler<HTMLElement>;
  onDrop?: React.DragEventHandler<HTMLElement>;
}

/**
 * NocoDB 风格扁平无框分区（ADR-0198 / ADR-0199）：
 * 无外框、无折叠箭头、无组间分割线，仅以 13px/550 标题与父容器 gap-5（20px）建立节奏。
 */
export const InspectorSection: React.FC<InspectorSectionProps> = ({
  testId,
  title,
  ariaLabel,
  action,
  children,
  className,
  onPointerDown,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
}) => (
  <section
    data-testid={testId}
    aria-label={ariaLabel ?? title}
    onPointerDown={onPointerDown}
    onDragEnter={onDragEnter}
    onDragOver={onDragOver}
    onDragLeave={onDragLeave}
    onDrop={onDrop}
    className={cn('flex flex-col gap-2 min-w-0 relative', className)}
  >
    {(title || action) && (
      <div className="flex items-center justify-between gap-2 min-h-[20px]">
        {title ? (
          <h3 className="text-[13px] font-[550] leading-[18px] text-[#1F293A] dark:text-foreground truncate">
            {title}
          </h3>
        ) : (
          <span />
        )}
        {action && <div className="shrink-0 flex items-center">{action}</div>}
      </div>
    )}
    <div className="flex flex-col gap-2 min-w-0">{children}</div>
  </section>
);

export interface InspectorPropertyRowProps {
  label: string;
  required?: boolean;
  htmlFor?: string;
  labelClassName?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * NocoDB 风格水平键值属性行（左 13px/500/#374151 标签 + 右 32px 控件）。
 */
export const InspectorPropertyRow: React.FC<InspectorPropertyRowProps> = ({
  label,
  required = false,
  htmlFor,
  labelClassName,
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
        className={cn(
          'w-[68px] shrink-0 text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground truncate select-none',
          labelClassName,
        )}
      >
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </label>
    ) : (
      <span
        className={cn(
          'w-[68px] shrink-0 text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground truncate select-none',
          labelClassName,
        )}
      >
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </span>
    )}
    <div className="flex-1 min-w-0">{children}</div>
  </div>
);

export interface InspectorReadOnlyFieldProps {
  id?: string;
  testId?: string;
  ariaLabel?: string;
  value?: string | null;
  multiline?: boolean;
  className?: string;
}

/**
 * 查看者只读输入框：统一 32px 单行 / 自适应多行浅灰轻描边静态值槽，
 * 保留文本可选中复制，无灰化禁用态、无多选项平铺、空值保持空白。
 */
export const InspectorReadOnlyField: React.FC<InspectorReadOnlyFieldProps> = ({
  id,
  testId,
  ariaLabel,
  value,
  multiline = false,
  className,
}) => {
  const displayValue =
    typeof value === 'string' && value.trim().length > 0
      ? multiline
        ? value
        : value.trim()
      : '';

  if (multiline) {
    return (
      <div
        id={id}
        data-testid={testId}
        data-readonly="true"
        aria-label={ariaLabel}
        aria-readonly="true"
        className={cn(
          'min-h-[60px] w-full rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 py-2 text-[13px] leading-[20px] text-[#1F293A] dark:text-foreground whitespace-pre-wrap break-words select-text',
          className,
        )}
      >
        {displayValue}
      </div>
    );
  }

  return (
    <div
      id={id}
      data-testid={testId}
      data-readonly="true"
      aria-label={ariaLabel}
      aria-readonly="true"
      className={cn(
        'h-8 w-full rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 flex items-center min-w-0 text-[13px] font-medium text-[#1F293A] dark:text-foreground select-text',
        className,
      )}
    >
      <span className="truncate tabular-nums">{displayValue}</span>
    </div>
  );
};

export const INSPECTOR_INPUT_CLASS =
  'h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 text-[13px] font-medium text-[#1F293A] dark:text-foreground placeholder:text-[#9CA3AF] placeholder:font-normal transition-colors focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed';

export interface InspectorSwitchRowProps {
  id?: string;
  label: string;
  checked: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  testId?: string;
  onCheckedChange: (checked: boolean) => void;
  className?: string;
}

/**
 * NocoDB 风格 32px 紧凑开关行（左 13px/500/#374151 标签 + 右 Switch；只读态收敛为单值只读框）。
 */
export const InspectorSwitchRow: React.FC<InspectorSwitchRowProps> = ({
  id,
  label,
  checked,
  readOnly = false,
  disabled = false,
  testId,
  onCheckedChange,
  className,
}) =>
  readOnly ? (
    <InspectorPropertyRow label={label} className={className}>
      <InspectorReadOnlyField
        id={id}
        testId={testId}
        ariaLabel={label}
        value={checked ? '开启' : '关闭'}
      />
    </InspectorPropertyRow>
  ) : (
  <div
    data-testid={testId}
    className={cn(
      'flex items-center justify-between gap-3 min-h-[32px] min-w-0',
      className,
    )}
  >
    <label
      htmlFor={id}
      className={cn(
        'text-[13px] font-medium leading-[18px] text-[#374151] dark:text-muted-foreground truncate select-none',
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer',
      )}
    >
      {label}
    </label>
    <Switch
      id={id}
      checked={checked}
      disabled={disabled}
      onCheckedChange={onCheckedChange}
    />
  </div>
);

export interface InspectorSegmentedOption<T extends string> {
  value: T;
  label: string;
  testId?: string;
}

export interface InspectorSegmentedControlProps<T extends string> {
  testId?: string;
  ariaLabel: string;
  value: T;
  options: ReadonlyArray<InspectorSegmentedOption<T>>;
  readOnly?: boolean;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/**
 * NocoDB 风格紧凑分段控件（26px 内项、6px 圆角、激活白底 + primary 描边与文字；只读态仅展示当前选中项单值只读框）。
 */
export function InspectorSegmentedControl<T extends string>({
  testId,
  ariaLabel,
  value,
  options,
  readOnly = false,
  disabled = false,
  onChange,
}: InspectorSegmentedControlProps<T>) {
  if (readOnly) {
    const activeOption = options.find((opt) => opt.value === value);
    return (
      <InspectorReadOnlyField
        testId={testId}
        ariaLabel={ariaLabel}
        value={activeOption?.label ?? ''}
      />
    );
  }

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
            data-testid={opt.testId}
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

export interface InspectorDrillButtonProps {
  testId?: string;
  value?: string;
  placeholder?: string;
  ariaLabel?: string;
  readOnly?: boolean;
  disabled?: boolean;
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
  disabled = false,
  onClick,
  className,
}) => {
  const isEmpty = !value?.trim();
  if (readOnly || !onClick) {
    return (
      <InspectorReadOnlyField
        testId={testId}
        ariaLabel={ariaLabel}
        value={value}
        className={className}
      />
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'group h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center justify-between gap-2 min-w-0 text-[13px] text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-55',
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
