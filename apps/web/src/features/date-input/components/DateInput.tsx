import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Check, X } from 'lucide-react';
import type { CalendarType, GenealogyDate } from '@yunpu/shared';
import { isImeComposingEvent } from '../../../lib/ime';
import { cn } from '../../../lib/utils';
import { MAX_ORIGINAL_TEXT_LENGTH } from '../date-core';
import { formatGenealogyDate } from '../date-format';
import {
  generateDateSuggestions,
  parseQuickDateInput,
  type DateSuggestionItem,
} from '../date-parser';
import { DatePickerPopover } from './DatePickerPopover';

export interface DateInputProps {
  id?: string;
  label?: string;
  value: GenealogyDate | null;
  onChange: (value: GenealogyDate | null) => void;
  calendars?: CalendarType[];
  enableTime?: boolean;
  enableOriginal?: boolean;
  allowRange?: boolean;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  error?: string;
  minYear?: number;
  maxYear?: number;
  size?: 'sm' | 'md';
  className?: string;
}

interface DropdownLayout {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const DEFAULT_CALENDARS: CalendarType[] = ['gregorian', 'lunar'];

export const DateInput: React.FC<DateInputProps> = ({
  id,
  label = '日期',
  value,
  onChange,
  calendars = DEFAULT_CALENDARS,
  enableOriginal = true,
  allowRange = true,
  required = false,
  disabled = false,
  readOnly = false,
  placeholder = '',
  error,
  minYear = -3000,
  maxYear = 9999,
  size = 'md',
  className,
}) => {
  const reactId = useId();
  const listboxId = `${reactId}-listbox`;

  const [open, setOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [forceOpenMenu, setForceOpenMenu] = useState(false);
  const [menuDismissed, setMenuDismissed] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dropdownLayout, setDropdownLayout] = useState<DropdownLayout | null>(
    null,
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const isImeComposingRef = useRef(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const suppressNextFocusOpenRef = useRef(false);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);

  const displayText = useMemo(() => formatGenealogyDate(value), [value]);

  useEffect(() => {
    setIsEditing(false);
    setIsDirty(false);
    setForceOpenMenu(false);
    setMenuDismissed(false);
    setDraftText(displayText);
    setParseError(null);
    setActiveIndex(0);
  }, [value, displayText]);

  const canEdit = !disabled && !readOnly;
  const shownText = isEditing ? draftText : displayText;
  const hasVisibleText = Boolean(shownText.trim());
  const activeError = error || parseError;

  const suggestions = useMemo(() => {
    if (!canEdit || !isEditing || (!isDirty && !forceOpenMenu)) return [];
    return generateDateSuggestions(draftText, {
      calendars,
      enableOriginal,
      allowRange,
      minYear,
      maxYear,
    });
  }, [
    canEdit,
    isEditing,
    isDirty,
    forceOpenMenu,
    draftText,
    calendars,
    enableOriginal,
    allowRange,
    minYear,
    maxYear,
  ]);

  const showDropdown =
    canEdit &&
    isEditing &&
    !open &&
    !menuDismissed &&
    (isDirty || forceOpenMenu) &&
    suggestions.length > 0;

  useEffect(() => {
    setActiveIndex(0);
  }, [draftText, suggestions.length]);

  useEffect(() => {
    if (!showDropdown) return;
    const el = optionRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [showDropdown, activeIndex]);

  const updateDropdownPosition = useCallback(() => {
    if (!wrapperRef.current || typeof window === 'undefined') return;
    const rect = wrapperRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const desiredWidth = Math.min(
      Math.max(rect.width, 300),
      Math.max(240, viewportWidth - 24),
    );
    const left = Math.max(
      12,
      Math.min(rect.left, viewportWidth - desiredWidth - 12),
    );
    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;

    if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
      setDropdownLayout({
        left,
        width: desiredWidth,
        top: rect.bottom + 4,
        maxHeight: Math.min(280, Math.max(120, spaceBelow)),
      });
    } else {
      setDropdownLayout({
        left,
        width: desiredWidth,
        bottom: viewportHeight - rect.top + 4,
        maxHeight: Math.min(280, Math.max(120, spaceAbove)),
      });
    }
  }, []);

  useEffect(() => {
    if (!showDropdown) return;
    updateDropdownPosition();
    let rafId = 0;
    const handleReposition = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateDropdownPosition);
    };
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [showDropdown, updateDropdownPosition, suggestions.length]);

  const selectSuggestion = (
    item: DateSuggestionItem,
    options?: { openPopover?: boolean },
  ) => {
    setParseError(null);
    setIsDirty(false);
    setForceOpenMenu(false);
    setMenuDismissed(true);
    setDraftText(item.primaryLabel);
    onChange(item.value);

    const shouldOpenPopover = options?.openPopover ?? true;
    const v = item.value;
    const isNonLeafDate =
      v.kind === 'date' &&
      (v.precision === 'year' ||
        v.precision === 'month' ||
        (v.precision === 'day' && !v.time));
    if (shouldOpenPopover && isNonLeafDate) {
      setIsEditing(false);
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const commitInlineText = (): boolean => {
    if (!isDirty) {
      setIsEditing(false);
      setForceOpenMenu(false);
      setParseError(null);
      return true;
    }

    if (!draftText.trim()) {
      setParseError(null);
      setIsDirty(false);
      setForceOpenMenu(false);
      setMenuDismissed(true);
      setDraftText('');
      onChange(null);
      return true;
    }

    const activeItem = suggestions[activeIndex];
    if (activeItem && activeItem.kind === 'structured') {
      selectSuggestion(activeItem, { openPopover: false });
      setIsEditing(false);
      return true;
    }

    const firstStructured = suggestions.find((s) => s.kind === 'structured');
    if (firstStructured) {
      selectSuggestion(firstStructured, { openPopover: false });
      setIsEditing(false);
      return true;
    }

    const res = parseQuickDateInput(draftText, {
      calendars,
      enableOriginal,
      allowRange,
      minYear,
      maxYear,
    });

    if (!res.ok) {
      setParseError('error' in res ? res.error : '日期格式无效。');
      return false;
    }

    setParseError(null);
    setIsDirty(false);
    setForceOpenMenu(false);
    setMenuDismissed(true);
    setDraftText(formatGenealogyDate(res.value));
    onChange(res.value);
    return true;
  };

  const handleOpenDialog = () => {
    if (!canEdit) return;
    if (isEditing && isDirty) {
      commitInlineText();
    }
    setParseError(null);
    setIsEditing(false);
    setIsDirty(false);
    setForceOpenMenu(false);
    setMenuDismissed(true);
    setOpen(true);
  };

  const handleCloseDialog = () => {
    suppressNextFocusOpenRef.current = true;
    setOpen(false);
  };

  const handlePopoverChange = (next: GenealogyDate | null) => {
    setParseError(null);
    setIsEditing(false);
    setIsDirty(false);
    setForceOpenMenu(false);
    setMenuDismissed(true);
    setDraftText(formatGenealogyDate(next));
    onChange(next);
  };

  const activeSuggestion = showDropdown ? suggestions[activeIndex] : undefined;

  const listboxPortal =
    showDropdown && dropdownLayout && typeof document !== 'undefined'
      ? createPortal(
          <div
            id={listboxId}
            role="listbox"
            aria-label={`${label}备选列表`}
            style={{
              position: 'fixed',
              left: dropdownLayout.left,
              width: dropdownLayout.width,
              top: dropdownLayout.top,
              bottom: dropdownLayout.bottom,
            }}
            className="z-[105] bg-popover text-popover-foreground border border-border rounded-lg shadow-[var(--shadow-popover)] overflow-hidden transition-opacity duration-150"
          >
            <div
              style={{ maxHeight: dropdownLayout.maxHeight }}
              className="overflow-y-auto divide-y divide-border/50"
            >
              {suggestions.map((item, idx) => {
                const selected = idx === activeIndex;
                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    id={`${reactId}-${item.id}`}
                    role="option"
                    aria-selected={selected}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectSuggestion(item)}
                    className={cn(
                      'px-3 py-2 flex items-center justify-between gap-3 cursor-pointer transition-colors duration-100 text-[13px]',
                      selected
                        ? 'bg-[var(--surface-active)] text-foreground'
                        : 'hover:bg-[var(--surface-hover)] text-foreground',
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          'w-3.5 shrink-0 flex items-center justify-center',
                          selected ? 'text-primary' : 'text-transparent',
                        )}
                        aria-hidden="true"
                      >
                        <Check size={13} strokeWidth={2.5} />
                      </span>
                      <span
                        className={cn(
                          'truncate tabular-nums',
                          selected ? 'font-semibold' : 'font-medium',
                        )}
                      >
                        {item.primaryLabel}
                      </span>
                    </div>
                    <span className="text-[12px] text-muted-foreground whitespace-nowrap shrink-0">
                      {item.metaLabel}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="px-3 py-1.5 border-t border-border/60 bg-[var(--surface-subtle)] text-[12px] text-muted-foreground flex items-center justify-between gap-2">
              <span>↑↓ 选择 · Enter 采纳 · Tab 确认首选</span>
              <span className="whitespace-nowrap">Esc 收起</span>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="w-full">
      <div ref={wrapperRef} className="relative flex items-center w-full">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-haspopup="listbox"
          aria-autocomplete="list"
          aria-controls={showDropdown ? listboxId : undefined}
          aria-activedescendant={
            activeSuggestion ? `${reactId}-${activeSuggestion.id}` : undefined
          }
          autoComplete="off"
          maxLength={MAX_ORIGINAL_TEXT_LENGTH}
          data-1p-ignore=""
          data-lpignore=""
          data-bwignore=""
          value={shownText}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={Boolean(activeError) || undefined}
          onFocus={() => {
            if (!canEdit) return;
            setIsEditing(true);
            setDraftText(displayText);
            setIsDirty(false);
            setForceOpenMenu(false);
            setMenuDismissed(false);
            setParseError(null);
            if (suppressNextFocusOpenRef.current) {
              suppressNextFocusOpenRef.current = false;
              return;
            }
            if (!open) {
              setOpen(true);
            }
          }}
          onClick={() => {
            if (!canEdit || open || isDirty) return;
            setOpen(true);
          }}
          onChange={(e) => {
            if (!canEdit) return;
            const nextText = e.target.value;
            setIsEditing(true);
            setDraftText(nextText);
            setIsDirty(true);
            setForceOpenMenu(false);
            setMenuDismissed(false);
            setActiveIndex(0);
            if (open && nextText.trim()) {
              setOpen(false);
            }
            if (parseError) setParseError(null);
          }}
          onCompositionStart={() => {
            isImeComposingRef.current = true;
          }}
          onCompositionEnd={() => {
            isImeComposingRef.current = false;
          }}
          onKeyDown={(e) => {
            if (!canEdit) return;
            if (isImeComposingEvent(e, isImeComposingRef.current)) return;
            if (e.key === 'ArrowDown') {
              if (e.altKey) {
                e.preventDefault();
                handleOpenDialog();
                return;
              }
              if (showDropdown) {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % suggestions.length);
                return;
              }
              if (draftText.trim()) {
                e.preventDefault();
                setIsEditing(true);
                setForceOpenMenu(true);
                setMenuDismissed(false);
                setActiveIndex(0);
              }
              return;
            }
            if (e.key === 'ArrowUp') {
              if (showDropdown) {
                e.preventDefault();
                setActiveIndex(
                  (prev) => (prev - 1 + suggestions.length) % suggestions.length,
                );
              }
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (showDropdown && suggestions[activeIndex]) {
                selectSuggestion(suggestions[activeIndex]);
                setIsEditing(false);
              } else {
                const ok = commitInlineText();
                if (ok) setIsEditing(false);
              }
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              if (showDropdown) {
                setMenuDismissed(true);
                setForceOpenMenu(false);
                return;
              }
              setDraftText(displayText);
              setIsDirty(false);
              setForceOpenMenu(false);
              setMenuDismissed(false);
              setParseError(null);
              setIsEditing(false);
              inputRef.current?.blur();
              return;
            }
            if (e.key === 'F4') {
              e.preventDefault();
              handleOpenDialog();
            }
          }}
          onBlur={() => {
            if (!canEdit) return;
            setForceOpenMenu(false);
            setMenuDismissed(true);
            const ok = commitInlineText();
            if (ok) {
              setIsEditing(false);
            }
          }}
          className={cn(
            'flex w-full rounded-md border border-input bg-card pl-3 py-1 text-foreground shadow-[var(--shadow-control)] transition-[color,border-color,box-shadow] duration-150 outline-none placeholder:text-placeholder placeholder:font-normal hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:shadow-[var(--shadow-field-focus)] disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground disabled:border-border/60 disabled:shadow-none disabled:hover:border-border/60 disabled:opacity-100 tabular-nums',
            size === 'sm' ? 'h-8 text-[13px]' : 'h-9 text-[14px]',
            hasVisibleText && canEdit ? 'pr-15' : 'pr-9',
            open && !activeError ? 'ring-2 ring-ring' : '',
            activeError
              ? 'border-destructive hover:border-destructive focus-visible:border-destructive focus-visible:ring-destructive focus-visible:shadow-[var(--shadow-field-focus-error)]'
              : '',
            className,
          )}
        />

        {hasVisibleText && canEdit && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setDraftText('');
              setIsDirty(false);
              setForceOpenMenu(false);
              setMenuDismissed(true);
              setParseError(null);
              setIsEditing(false);
              onChange(null);
              inputRef.current?.focus();
            }}
            aria-label={`清空${label}`}
            title="清空日期"
            className="absolute right-8 top-1/2 -translate-y-1/2 h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <X size={13} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          disabled={!canEdit}
          aria-label={`打开${label}选择器`}
          aria-haspopup="dialog"
          aria-expanded={open}
          title="选择公历或农历日期、时辰"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              handleOpenDialog();
            }
          }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-[var(--surface-active)] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <Calendar size={14} aria-hidden="true" />
        </button>
      </div>

      {activeError && (
        <p className="mt-1 text-[12px] text-destructive leading-snug">
          {activeError}
        </p>
      )}

      {listboxPortal}

      <DatePickerPopover
        open={open}
        anchorEl={wrapperRef.current}
        value={value}
        onChange={handlePopoverChange}
        onClose={handleCloseDialog}
        calendars={calendars}
        allowRange={allowRange}
        minYear={minYear}
        maxYear={maxYear}
      />
    </div>
  );
};
