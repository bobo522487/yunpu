import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, MapPin, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { PersonRecord } from '../../lineage/types';
import {
  MAX_PLACE_TEXT_LENGTH,
  extractClanPlaceStats,
  formatGenealogyPlace,
  generatePlaceSuggestions,
  getDefaultPlaceSuggestions,
  getPlaceRefineChildren,
  isLosslessPlaceCarry,
  matchRegionFromText,
} from '../place-core';
import type {
  GenealogyPlace,
  PlaceAdminLevel,
  PlaceSuggestionItem,
} from '../place.types';

export interface PlaceInputProps {
  id?: string;
  label?: string;
  value: GenealogyPlace | null;
  onChange: (value: GenealogyPlace | null) => void;
  clanPersons?: PersonRecord[];
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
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

const LEVEL_BADGE_LABELS: Record<PlaceAdminLevel, string> = {
  country: '国家',
  province: '省',
  city: '市',
  district: '区县',
};

const LEVEL_BADGE_CLASS: Record<PlaceAdminLevel, string> = {
  country: 'bg-primary/10 text-primary',
  province: 'bg-primary/10 text-primary',
  city: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  district: 'bg-muted text-muted-foreground',
};

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-transparent text-primary font-semibold">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function getSelectedBreadcrumbs(
  place: GenealogyPlace | null | undefined
): Array<{ level: PlaceAdminLevel; name: string }> {
  if (!place || place.kind !== 'structured') return [];
  const items: Array<{ level: PlaceAdminLevel; name: string }> = [];
  if (place.country && place.countryCode !== 'CN' && place.country !== '中国') {
    items.push({ level: 'country', name: place.country });
  }
  if (place.province) {
    items.push({ level: 'province', name: place.province });
  }
  if (place.city) {
    items.push({ level: 'city', name: place.city });
  }
  if (place.district) {
    items.push({ level: 'district', name: place.district });
  }
  return items;
}

export const PlaceInput: React.FC<PlaceInputProps> = ({
  id,
  label = '地点',
  value,
  onChange,
  clanPersons = [],
  placeholder = '输入省市区县、拼音首字母或原始地名',
  error,
  disabled = false,
  readOnly = false,
  required = false,
  size = 'md',
  className,
}) => {
  const reactId = useId();
  const listboxId = `${reactId}-listbox`;

  const [isOpen, setIsOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [userMovedHighlight, setUserMovedHighlight] = useState(false);
  const [dropdownLayout, setDropdownLayout] = useState<DropdownLayout | null>(
    null
  );

  const isComposingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);

  const displayText = useMemo(() => formatGenealogyPlace(value), [value]);
  const clanPlaces = useMemo(
    () => extractClanPlaceStats(clanPersons),
    [clanPersons]
  );

  useEffect(() => {
    setIsDirty(false);
    setUserMovedHighlight(false);
    setDraftText(displayText);
    setActiveIndex(0);
  }, [value, displayText]);

  const canEdit = !disabled && !readOnly;
  const shownText = isOpen || isDirty ? draftText : displayText;
  const hasVisibleText = Boolean(shownText.trim());

  const breadcrumbs = useMemo(() => getSelectedBreadcrumbs(value), [value]);
  const refineChildren = useMemo(
    () => (!isDirty ? getPlaceRefineChildren(value) : []),
    [isDirty, value]
  );

  const suggestions = useMemo(() => {
    if (!canEdit || !isOpen) return [];
    const q = draftText.trim();
    if (!isDirty && !q) {
      return getDefaultPlaceSuggestions(clanPlaces);
    }
    if (!isDirty && refineChildren.length > 0) {
      return [];
    }
    if (!q) {
      return getDefaultPlaceSuggestions(clanPlaces);
    }
    return generatePlaceSuggestions(q, { clanPlaces, maxResults: 12 });
  }, [canEdit, isOpen, isDirty, draftText, clanPlaces, refineChildren.length]);

  const showRefinePanel = !isDirty && breadcrumbs.length > 0 && refineChildren.length > 0;
  const showDropdown =
    canEdit && isOpen && (showRefinePanel || suggestions.length > 0);

  useEffect(() => {
    setActiveIndex(0);
    setUserMovedHighlight(false);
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
      Math.max(rect.width, 360),
      Math.max(260, viewportWidth - 24)
    );
    const left = Math.max(
      12,
      Math.min(rect.left, viewportWidth - desiredWidth - 12)
    );
    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;

    if (spaceBelow >= 220 || spaceBelow >= spaceAbove) {
      setDropdownLayout({
        left,
        width: desiredWidth,
        top: rect.bottom + 6,
        maxHeight: Math.min(320, Math.max(140, spaceBelow)),
      });
    } else {
      setDropdownLayout({
        left,
        width: desiredWidth,
        bottom: viewportHeight - rect.top + 6,
        maxHeight: Math.min(320, Math.max(140, spaceAbove)),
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
  }, [showDropdown, updateDropdownPosition, suggestions.length, refineChildren.length]);

  // 点击外部关闭浮层
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (wrapperRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  const selectSuggestion = (
    item: PlaceSuggestionItem,
    options?: { keepOpenIfRefinable?: boolean }
  ) => {
    setIsDirty(false);
    setUserMovedHighlight(false);
    setDraftText(item.primaryLabel);
    onChange(item.value);

    const nextChildren = options?.keepOpenIfRefinable
      ? getPlaceRefineChildren(item.value)
      : [];
    if (nextChildren.length > 0) {
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  const commitInlineText = (): void => {
    if (!isDirty) return;

    const trimmed = draftText.trim();
    if (!trimmed) {
      setIsDirty(false);
      setDraftText('');
      onChange(null);
      return;
    }

    const activeItem = suggestions[activeIndex];
    if (
      activeItem &&
      (userMovedHighlight || isLosslessPlaceCarry(trimmed, activeItem))
    ) {
      selectSuggestion(activeItem);
      return;
    }

    const firstLossless = suggestions.find(
      (s) => s.kind !== 'phrase' && isLosslessPlaceCarry(trimmed, s)
    );
    if (firstLossless) {
      selectSuggestion(firstLossless);
      return;
    }

    const matched = matchRegionFromText(trimmed);
    const nextPlace: GenealogyPlace = matched ?? {
      schemaVersion: 1,
      kind: 'phrase',
      originalText: trimmed,
    };
    setIsDirty(false);
    setDraftText(formatGenealogyPlace(nextPlace));
    onChange(nextPlace);
  };

  const activeSuggestion =
    showDropdown && !showRefinePanel ? suggestions[activeIndex] : undefined;

  const listboxPortal =
    showDropdown && dropdownLayout && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={dropdownRef}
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
            className="z-[130] bg-popover text-popover-foreground border border-border rounded-lg shadow-[var(--shadow-popover)] overflow-hidden"
          >
            {/* 已选结构化地名：路径胶囊 + 细化到下一级（可选） */}
            {showRefinePanel && (
              <div
                style={{ maxHeight: dropdownLayout.maxHeight }}
                className="overflow-y-auto p-2.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center gap-1 text-[12px]">
                  {breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={`${crumb.level}-${crumb.name}`}>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-primary font-medium">
                        <span>{crumb.name}</span>
                        <span className="text-[10.5px] opacity-70">
                          {LEVEL_BADGE_LABELS[crumb.level]}
                        </span>
                      </span>
                      {idx < breadcrumbs.length - 1 && (
                        <ChevronRight
                          size={12}
                          className="text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                    </React.Fragment>
                  ))}
                </div>

                <div className="border-t border-border/60 pt-2">
                  <div className="text-[12px] text-muted-foreground mb-1.5">
                    细化到下一级（可选，不强制）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {refineChildren.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          selectSuggestion(child, { keepOpenIfRefinable: true })
                        }
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[12.5px] transition-colors cursor-pointer',
                          child.abolished
                            ? 'border-amber-500/30 bg-amber-500/5 text-foreground hover:border-amber-500/60 hover:bg-amber-500/10'
                            : 'border-border bg-card text-foreground hover:border-primary hover:text-primary hover:bg-primary/5'
                        )}
                      >
                        <span>{child.displayName ?? child.primaryLabel}</span>
                        {child.abolished && (
                          <span className="text-[10.5px] text-amber-600 dark:text-amber-400">
                            已撤销
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 搜索结果列表 / 默认常用推荐 */}
            {!showRefinePanel && (
              <div
                style={{ maxHeight: dropdownLayout.maxHeight }}
                className="overflow-y-auto p-1.5 space-y-0.5"
              >
                {!draftText.trim() && (
                  <div className="px-2 py-1 text-[11.5px] text-muted-foreground">
                    {clanPlaces.length > 0 ? '本族常用与热门地区' : '热门地区'}
                  </div>
                )}

                {suggestions.map((item, idx) => {
                  const selected = idx === activeIndex;
                  const isPhrase = item.kind === 'phrase';

                  if (isPhrase) {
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
                        onMouseEnter={() => {
                          setActiveIndex(idx);
                          setUserMovedHighlight(true);
                        }}
                        onClick={() => selectSuggestion(item)}
                        className={cn(
                          'mt-1 pt-2 px-2.5 py-2 border-t border-border/60 rounded-md flex items-center justify-between gap-2 cursor-pointer transition-colors text-[13px]',
                          selected
                            ? 'bg-primary/10 text-primary font-medium'
                            : 'text-primary hover:bg-[var(--surface-hover)] font-medium'
                        )}
                      >
                        <span className="truncate">
                          使用原文「{item.primaryLabel}」
                        </span>
                        <span className="text-[11.5px] text-muted-foreground shrink-0">
                          自由文本
                        </span>
                      </div>
                    );
                  }

                  const mainText = item.displayName ?? item.primaryLabel;
                  const pathSub = item.parentPath ?? '';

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
                      onMouseEnter={() => {
                        setActiveIndex(idx);
                        setUserMovedHighlight(true);
                      }}
                      onClick={() =>
                        selectSuggestion(item, { keepOpenIfRefinable: false })
                      }
                      className={cn(
                        'px-2.5 py-2 rounded-md flex items-center gap-2 cursor-pointer transition-colors text-[13px]',
                        selected
                          ? 'bg-[var(--surface-active)] text-foreground'
                          : 'hover:bg-[var(--surface-hover)] text-foreground'
                      )}
                    >
                      <span className="font-medium whitespace-nowrap shrink-0">
                        {renderHighlightedText(mainText, draftText)}
                      </span>
                      <span className="text-[12px] text-muted-foreground flex-1 min-w-0 truncate">
                        {pathSub || (item.kind === 'clan' ? item.metaLabel : '—')}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.kind === 'clan' && (
                          <span className="px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-primary/10 text-primary">
                            本族常用
                          </span>
                        )}
                        {item.abolished && (
                          <span className="px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-amber-500/12 text-amber-700 dark:text-amber-400">
                            已撤销
                          </span>
                        )}
                        {item.level && (
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded text-[10.5px] font-medium',
                              LEVEL_BADGE_CLASS[item.level]
                            )}
                          >
                            {LEVEL_BADGE_LABELS[item.level]}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>,
          document.body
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
          maxLength={MAX_PLACE_TEXT_LENGTH}
          data-1p-ignore=""
          data-lpignore=""
          data-bwignore=""
          value={shownText}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={Boolean(error) || undefined}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            isComposingRef.current = false;
            if (!canEdit) return;
            setDraftText(e.currentTarget.value);
            setIsDirty(true);
            setIsOpen(true);
            setUserMovedHighlight(false);
            setActiveIndex(0);
          }}
          onFocus={() => {
            if (!canEdit) return;
            setDraftText(displayText);
            setIsDirty(false);
            setIsOpen(true);
            setUserMovedHighlight(false);
          }}
          onChange={(e) => {
            if (!canEdit) return;
            setDraftText(e.target.value);
            if (isComposingRef.current) return;
            setIsDirty(true);
            setIsOpen(true);
            setUserMovedHighlight(false);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (!canEdit || isComposingRef.current) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!isOpen) {
                setIsOpen(true);
                return;
              }
              if (!showRefinePanel && suggestions.length > 0) {
                setUserMovedHighlight(true);
                setActiveIndex((prev) => (prev + 1) % suggestions.length);
              }
              return;
            }
            if (e.key === 'ArrowUp') {
              if (showDropdown && !showRefinePanel && suggestions.length > 0) {
                e.preventDefault();
                setUserMovedHighlight(true);
                setActiveIndex(
                  (prev) => (prev - 1 + suggestions.length) % suggestions.length
                );
              }
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (showDropdown && !showRefinePanel && suggestions[activeIndex]) {
                selectSuggestion(suggestions[activeIndex]);
              } else {
                commitInlineText();
                setIsOpen(false);
              }
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.nativeEvent.stopPropagation();
              if (isOpen) {
                setIsOpen(false);
                return;
              }
              setDraftText(displayText);
              setIsDirty(false);
              setUserMovedHighlight(false);
              inputRef.current?.blur();
            }
          }}
          onBlur={() => {
            if (!canEdit) return;
            setTimeout(() => {
              if (
                dropdownRef.current &&
                dropdownRef.current.contains(document.activeElement)
              ) {
                return;
              }
              commitInlineText();
              setIsOpen(false);
            }, 140);
          }}
          className={cn(
            'flex w-full rounded-md border border-input bg-card pl-3 py-1 text-foreground shadow-[var(--shadow-control)] transition-[color,border-color,box-shadow] duration-150 outline-none placeholder:text-placeholder placeholder:font-normal hover:border-[var(--border-strong)] focus-visible:border-primary focus-visible:shadow-[var(--shadow-field-focus)] disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground disabled:border-border/60 disabled:shadow-none disabled:hover:border-border/60 disabled:opacity-100',
            size === 'sm' ? 'h-8 text-[13px]' : 'h-9 text-[14px]',
            hasVisibleText && canEdit ? 'pr-15' : 'pr-9',
            error
              ? 'border-destructive hover:border-destructive focus-visible:border-destructive focus-visible:shadow-[var(--shadow-field-focus-error)]'
              : '',
            className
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
              setUserMovedHighlight(false);
              onChange(null);
              setIsOpen(true);
              inputRef.current?.focus();
            }}
            aria-label={`清空${label}`}
            title="清空地点"
            className="absolute right-8 top-1/2 -translate-y-1/2 h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <X size={13} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          disabled={!canEdit}
          aria-label={`展开${label}候选或细化下级`}
          aria-expanded={isOpen}
          title={
            refineChildren.length > 0
              ? '细化到下一级地区'
              : '展开常用与热门地区'
          }
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (!canEdit) return;
            setIsOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-[var(--surface-active)] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <MapPin size={14} aria-hidden="true" />
        </button>
      </div>

      {error && (
        <p className="mt-1 text-[12px] text-destructive leading-snug">{error}</p>
      )}

      {listboxPortal}
    </div>
  );
};
