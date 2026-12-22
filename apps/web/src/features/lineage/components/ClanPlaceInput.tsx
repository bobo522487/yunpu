import React, { useId, useMemo, useState } from 'react';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../api';
import {
  collectClanPlaceCounts,
  collectClanSourceCounts,
  filterClanPlaceSuggestions,
} from '../utils/clanPlaceSuggestions';

interface ClanPlaceInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  clanPersons: readonly PersonDto[];
  mode?: 'place' | 'source';
  maxLength?: number;
  className?: string;
  disabled?: boolean;
}

/**
 * 单行地点输入框 + 本家族高频地名轻量自动补全：
 * 保持纯文本自由输入形态，仅在聚焦或键入且存在同家族历史匹配地点时弹出联想列表。
 */
export const ClanPlaceInput: React.FC<ClanPlaceInputProps> = ({
  id,
  value,
  onChange,
  clanPersons,
  mode = 'place',
  maxLength = 500,
  className,
  disabled = false,
}) => {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const allPlaces = useMemo(
    () =>
      mode === 'source'
        ? collectClanSourceCounts(clanPersons)
        : collectClanPlaceCounts(clanPersons),
    [clanPersons, mode],
  );

  const suggestions = useMemo(
    () => filterClanPlaceSuggestions(allPlaces, value, 8),
    [allPlaces, value],
  );

  const isMenuVisible = !disabled && open && suggestions.length > 0;
  const resolvedActiveIndex =
    isMenuVisible && activeIndex >= 0 && activeIndex < suggestions.length
      ? activeIndex
      : -1;

  const selectSuggestion = (label: string) => {
    onChange(label);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isMenuVisible) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev + 1 >= suggestions.length ? 0 : prev + 1,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? suggestions.length - 1 : prev - 1,
      );
    } else if (e.key === 'Enter' && resolvedActiveIndex >= 0) {
      e.preventDefault();
      selectSuggestion(suggestions[resolvedActiveIndex].label);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isMenuVisible}
        aria-controls={isMenuVisible ? listboxId : undefined}
        aria-activedescendant={
          resolvedActiveIndex >= 0
            ? `${listboxId}-opt-${resolvedActiveIndex}`
            : undefined
        }
        autoComplete="off"
        maxLength={maxLength}
        disabled={disabled}
        value={value}
        onFocus={() => {
          setOpen(true);
          setActiveIndex(-1);
        }}
        onBlur={() => {
          setOpen(false);
          setActiveIndex(-1);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          'w-full h-9 rounded-md border border-input bg-background px-3 text-[13px] text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
          className,
        )}
      />

      {isMenuVisible && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded-md border border-border bg-popover py-1 shadow-md"
        >
          {suggestions.map((item, idx) => {
            const isActive = idx === resolvedActiveIndex;
            return (
              <li
                key={item.label}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={isActive}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectSuggestion(item.label);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={cn(
                  'flex items-center justify-between gap-2 px-3 py-1.5 text-[13px] cursor-pointer select-none transition-colors',
                  isActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-popover-foreground hover:bg-accent/60',
                )}
              >
                <span className="truncate">{item.label}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                  {item.count}次
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
