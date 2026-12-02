import * as React from 'react';
import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from './select';

const EMPTY_SENTINEL = '__yunpu_empty_option__';

export interface FormSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface FormSelectGroup {
  label: string;
  options: readonly FormSelectOption[];
}

export interface FormSelectProps {
  id?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options?: readonly FormSelectOption[];
  groups?: readonly FormSelectGroup[];
  placeholder?: string;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  contentClassName?: string;
  'aria-label'?: string;
  title?: string;
}

function toRadixValue(v: string | undefined): string | undefined {
  if (v === undefined) return undefined;
  return v === '' ? EMPTY_SENTINEL : v;
}

function fromRadixValue(v: string): string {
  return v === EMPTY_SENTINEL ? '' : v;
}

export const FormSelect: React.FC<FormSelectProps> = ({
  id,
  value,
  defaultValue,
  onValueChange,
  options,
  groups,
  placeholder,
  disabled = false,
  size = 'md',
  className,
  contentClassName,
  'aria-label': ariaLabel,
  title,
}) => {
  const sizeClass =
    size === 'xs'
      ? 'h-7 px-2 text-[12px]'
      : size === 'sm'
        ? 'h-8 px-2.5 text-[13px]'
        : 'h-9 px-3 text-[14px]';

  return (
    <Select
      value={toRadixValue(value)}
      defaultValue={toRadixValue(defaultValue)}
      onValueChange={
        onValueChange
          ? (next) => onValueChange(fromRadixValue(next))
          : undefined
      }
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        size={size === 'md' ? 'default' : 'sm'}
        aria-label={ariaLabel}
        title={title}
        className={cn(
          'w-full justify-between font-normal cursor-pointer',
          sizeClass,
          className,
        )}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent
        position="popper"
        className={cn('max-h-64', contentClassName)}
      >
        {groups && groups.length > 0
          ? groups.map((group) => (
              <SelectGroup key={group.label}>
                <SelectLabel className="px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground">
                  {group.label}
                </SelectLabel>
                {group.options.map((opt) => (
                  <SelectItem
                    key={opt.value || EMPTY_SENTINEL}
                    value={opt.value === '' ? EMPTY_SENTINEL : opt.value}
                    disabled={opt.disabled}
                  >
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))
          : (options ?? []).map((opt) => (
              <SelectItem
                key={opt.value || EMPTY_SENTINEL}
                value={opt.value === '' ? EMPTY_SENTINEL : opt.value}
                disabled={opt.disabled}
              >
                {opt.label}
              </SelectItem>
            ))}
      </SelectContent>
    </Select>
  );
};
