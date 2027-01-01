import * as React from 'react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FIELD_CONTROL_CLASS } from './field-styles';
import { InspectorReadOnlyField } from './inspector-primitives';

export interface FormSelectOption {
  value: string;
  label: string;
  shortLabel?: string;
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
  readOnly?: boolean;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
  layout?: 'auto' | 'grid' | 'list';
  columns?: 1 | 2 | 3 | 4;
  className?: string;
  contentClassName?: string;
  'aria-label'?: string;
  title?: string;
}

interface PopoverLayout {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

function resolveGridColumns(
  allOptions: readonly FormSelectOption[],
  layout: 'auto' | 'grid' | 'list',
  explicitColumns?: 1 | 2 | 3 | 4,
): 1 | 2 | 3 | 4 {
  if (explicitColumns) return explicitColumns;
  if (layout === 'list') return 1;

  const count = allOptions.length;
  if (count <= 1) return 1;

  const maxLen = allOptions.reduce(
    (acc, opt) => Math.max(acc, opt.label.trim().length),
    0,
  );

  if (layout === 'auto' && maxLen >= 10) return 1;
  if (maxLen >= 8) return 2;
  if (count >= 9 && maxLen <= 6) return 4;
  if (count >= 5) return 3;
  if (count >= 3) return 3;
  return 2;
}

const GRID_COLS_CLASS: Record<1 | 2 | 3 | 4, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
};

const MIN_POPOVER_WIDTH: Record<1 | 2 | 3 | 4, number> = {
  1: 200,
  2: 240,
  3: 276,
  4: 344,
};

export const FormSelect: React.FC<FormSelectProps> = ({
  id,
  value,
  defaultValue,
  onValueChange,
  options,
  groups,
  placeholder = '',
  readOnly = false,
  disabled = false,
  size = 'md',
  layout = 'auto',
  columns,
  className,
  contentClassName,
  'aria-label': ariaLabel,
  title,
}) => {
  const reactId = useId();
  const listboxId = `${reactId}-listbox`;

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(
    defaultValue ?? '',
  );
  const currentValue = isControlled ? value : internalValue;

  const [open, setOpen] = useState(false);
  const [popoverLayout, setPopoverLayout] = useState<PopoverLayout | null>(
    null,
  );

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const normalizedGroups = useMemo<readonly FormSelectGroup[]>(() => {
    if (groups && groups.length > 0) return groups;
    return [{ label: '', options: options ?? [] }];
  }, [groups, options]);

  const allOptions = useMemo(
    () => normalizedGroups.flatMap((g) => g.options),
    [normalizedGroups],
  );

  const selectedOption = useMemo(
    () => allOptions.find((opt) => opt.value === currentValue),
    [allOptions, currentValue],
  );

  const resolvedCols = useMemo(
    () => resolveGridColumns(allOptions, layout, columns),
    [allOptions, layout, columns],
  );

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const desiredWidth = Math.min(
      Math.max(rect.width, MIN_POPOVER_WIDTH[resolvedCols]),
      Math.max(200, viewportW - 24),
    );
    const left = Math.max(
      12,
      Math.min(rect.left, viewportW - desiredWidth - 12),
    );
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;

    if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
      setPopoverLayout({
        left,
        width: desiredWidth,
        top: rect.bottom + 6,
        maxHeight: Math.min(300, Math.max(120, spaceBelow)),
      });
    } else {
      setPopoverLayout({
        left,
        width: desiredWidth,
        bottom: viewportH - rect.top + 6,
        maxHeight: Math.min(300, Math.max(120, spaceAbove)),
      });
    }
  }, [resolvedCols]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    let rafId = 0;
    const onReposition = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updatePosition);
    };
    window.addEventListener('scroll', onReposition, true);
    window.addEventListener('resize', onReposition);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onReposition, true);
      window.removeEventListener('resize', onReposition);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (contentRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const handleSelect = (opt: FormSelectOption) => {
    if (opt.disabled) return;
    if (!isControlled) {
      setInternalValue(opt.value);
    }
    onValueChange?.(opt.value);
    setOpen(false);
  };

  const sizeClass =
    size === 'xs'
      ? 'h-6 px-1.5 text-[12px] gap-1'
      : size === 'sm'
        ? 'h-7 px-2 text-[12.5px] gap-1.5'
        : 'h-8 px-2.5 text-[13px] gap-1.5';

  const popoverPortal =
    open && popoverLayout && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={contentRef}
            id={listboxId}
            role="listbox"
            data-slot="select-content"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              left: popoverLayout.left,
              width: popoverLayout.width,
              top: popoverLayout.top,
              bottom: popoverLayout.bottom,
            }}
            className={cn(
              'z-[150] rounded-lg border border-border bg-popover text-popover-foreground shadow-[var(--shadow-popover)] p-2 overflow-hidden',
              contentClassName,
            )}
          >
            <div
              style={{ maxHeight: popoverLayout.maxHeight }}
              className="overflow-y-auto pr-0.5 space-y-2"
            >
              {normalizedGroups.map((group, gIdx) => (
                <div
                  key={group.label || `group-${gIdx}`}
                  className={cn(
                    gIdx > 0 && 'pt-2 border-t border-border/60',
                  )}
                >
                  {group.label && (
                    <div className="px-1 pb-1 text-[11.5px] font-medium text-muted-foreground">
                      {group.label}
                    </div>
                  )}
                  <div
                    className={cn(
                      'grid gap-1',
                      GRID_COLS_CLASS[resolvedCols],
                    )}
                  >
                    {group.options.map((opt) => {
                      const isSelected = opt.value === currentValue;
                      return (
                        <button
                          key={opt.value || '__empty__'}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelect(opt)}
                          title={opt.label}
                          className={cn(
                            'rounded-md px-2 py-1.5 text-[12.5px] transition-colors truncate',
                            resolvedCols === 1 ? 'text-left' : 'text-center',
                            opt.disabled
                              ? 'opacity-40 cursor-not-allowed text-muted-foreground'
                              : isSelected
                                ? 'bg-primary text-primary-foreground font-semibold shadow-xs cursor-pointer'
                                : 'text-foreground hover:bg-[var(--surface-hover)] cursor-pointer',
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )
      : null;

  if (readOnly) {
    const readOnlyLabel = selectedOption
      ? (selectedOption.shortLabel ?? selectedOption.label)
      : '';
    return (
      <InspectorReadOnlyField
        id={id}
        ariaLabel={ariaLabel}
        value={readOnlyLabel}
        className={cn(
          size === 'xs' && 'h-6 px-1.5 text-[12px]',
          size === 'sm' && 'h-7 px-2 text-[12.5px]',
          className,
        )}
      />
    );
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            if (!open) {
              e.preventDefault();
              setOpen(true);
            }
          }
        }}
        className={cn(
          'flex w-full items-center justify-between font-normal cursor-pointer select-none',
          FIELD_CONTROL_CLASS,
          sizeClass,
          !selectedOption && 'text-placeholder',
          open && 'ring-2 ring-ring',
          className,
        )}
      >
        <span className="truncate">
          {selectedOption
            ? (selectedOption.shortLabel ?? selectedOption.label)
            : placeholder}
        </span>
        <ChevronDown
          size={size === 'xs' ? 12 : 14}
          aria-hidden="true"
          className={cn(
            'shrink-0 text-muted-foreground/75 transition-transform duration-150',
            open && 'rotate-180 text-foreground',
          )}
        />
      </button>
      {popoverPortal}
    </>
  );
};
