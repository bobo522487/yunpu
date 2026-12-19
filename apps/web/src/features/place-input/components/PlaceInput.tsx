import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { MapPin, X } from 'lucide-react';
import { isImeComposingEvent } from '../../../lib/ime';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../../lineage/api';
import {
  MAX_PLACE_TEXT_LENGTH,
  extractClanPlaceStats,
  formatGenealogyPlace,
  generatePlaceSuggestions,
  getChinaCityBrowseOptions,
  getChinaDistrictBrowseOptions,
  getChinaProvinceBrowseOptions,
  isLosslessPlaceCarry,
  matchRegionFromText,
} from '../place-core';
import type { GenealogyPlace, PlaceSuggestionItem } from '../place.types';
import { PlaceBrowsePanel, type PlaceBrowseLevel } from './PlaceBrowsePanel';
import { PlaceSearchPanel } from './PlaceSearchPanel';

export interface PlaceInputProps {
  id?: string;
  label?: string;
  value: GenealogyPlace | null;
  onChange: (value: GenealogyPlace | null) => void;
  clanPersons?: PersonDto[];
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

function deriveInitialBrowseLevel(
  value: GenealogyPlace | null | undefined
): PlaceBrowseLevel {
  if (!value || value.kind !== 'structured' || !value.province) {
    return 'province';
  }
  const cities = getChinaCityBrowseOptions(value.provinceCode ?? value.province);
  if (cities.length === 0) {
    return 'district';
  }
  if (!value.city) {
    return 'city';
  }
  return 'district';
}

export const PlaceInput: React.FC<PlaceInputProps> = ({
  id,
  label = '地点',
  value,
  onChange,
  clanPersons = [],
  placeholder = '',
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
  const [isTyping, setIsTyping] = useState(false);
  const [browseLevel, setBrowseLevel] = useState<PlaceBrowseLevel>('province');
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
    setIsTyping(false);
    setUserMovedHighlight(false);
    setDraftText(displayText);
    setActiveIndex(0);
  }, [value, displayText]);

  const canEdit = !disabled && !readOnly;
  const shownText = isOpen || isTyping ? draftText : displayText;
  const hasVisibleText = Boolean(shownText.trim());

  // 当前已选国内结构化省/市/区
  const selectedProvince =
    value?.kind === 'structured' ? (value.province ?? '') : '';
  const selectedProvinceKey =
    value?.kind === 'structured'
      ? (value.provinceCode ?? value.province ?? '')
      : '';
  const selectedCity = value?.kind === 'structured' ? (value.city ?? '') : '';
  const selectedCityKey =
    value?.kind === 'structured' ? (value.cityCode ?? value.city ?? '') : '';
  const selectedDistrict =
    value?.kind === 'structured' ? (value.district ?? '') : '';

  const provinceOptions = useMemo(() => getChinaProvinceBrowseOptions(), []);

  const cityOptions = useMemo(
    () => getChinaCityBrowseOptions(selectedProvinceKey),
    [selectedProvinceKey]
  );
  const hasCityLevel = cityOptions.length > 0;

  const districtOptions = useMemo(
    () =>
      getChinaDistrictBrowseOptions(
        selectedProvinceKey,
        hasCityLevel ? selectedCityKey : undefined
      ),
    [selectedProvinceKey, hasCityLevel, selectedCityKey]
  );

  const isSearchView = isTyping && Boolean(draftText.trim());

  const searchSuggestions = useMemo(() => {
    if (!canEdit || !isOpen || !isSearchView) return [];
    return generatePlaceSuggestions(draftText.trim(), {
      clanPlaces,
      maxResults: 12,
    });
  }, [canEdit, isOpen, isSearchView, draftText, clanPlaces]);

  const activeBrowseOptions = useMemo(() => {
    if (browseLevel === 'province') return provinceOptions;
    if (browseLevel === 'city') return cityOptions;
    return districtOptions;
  }, [browseLevel, provinceOptions, cityOptions, districtOptions]);

  const showDropdown =
    canEdit && isOpen && (isSearchView ? searchSuggestions.length > 0 : true);

  useEffect(() => {
    setActiveIndex(0);
    setUserMovedHighlight(false);
  }, [draftText, searchSuggestions.length]);

  useEffect(() => {
    if (!showDropdown || !isSearchView) return;
    const el = optionRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [showDropdown, isSearchView, activeIndex]);

  const updateDropdownPosition = useCallback(() => {
    if (!wrapperRef.current || typeof window === 'undefined') return;
    const rect = wrapperRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const desiredWidth = Math.min(
      Math.max(rect.width, 380),
      Math.max(280, viewportWidth - 24)
    );
    const left = Math.max(
      12,
      Math.min(rect.left, viewportWidth - desiredWidth - 12)
    );
    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;

    if (spaceBelow >= 240 || spaceBelow >= spaceAbove) {
      setDropdownLayout({
        left,
        width: desiredWidth,
        top: rect.bottom + 6,
        maxHeight: Math.min(320, Math.max(160, spaceBelow)),
      });
    } else {
      setDropdownLayout({
        left,
        width: desiredWidth,
        bottom: viewportHeight - rect.top + 6,
        maxHeight: Math.min(320, Math.max(160, spaceAbove)),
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
  }, [showDropdown, updateDropdownPosition, browseLevel, searchSuggestions.length]);

  const commitInlineText = useCallback((): void => {
    if (!isTyping) return;

    const trimmed = draftText.trim();
    if (!trimmed) {
      setIsTyping(false);
      setDraftText('');
      onChange(null);
      return;
    }

    const activeItem = searchSuggestions[activeIndex];
    if (
      activeItem &&
      (userMovedHighlight || isLosslessPlaceCarry(trimmed, activeItem))
    ) {
      setIsTyping(false);
      setDraftText(activeItem.primaryLabel);
      onChange(activeItem.value);
      return;
    }

    const firstLossless = searchSuggestions.find(
      (s) => s.kind !== 'phrase' && isLosslessPlaceCarry(trimmed, s)
    );
    if (firstLossless) {
      setIsTyping(false);
      setDraftText(firstLossless.primaryLabel);
      onChange(firstLossless.value);
      return;
    }

    const matched = matchRegionFromText(trimmed);
    const nextPlace: GenealogyPlace = matched ?? {
      schemaVersion: 1,
      kind: 'phrase',
      originalText: trimmed,
    };
    setIsTyping(false);
    setDraftText(formatGenealogyPlace(nextPlace));
    onChange(nextPlace);
  }, [isTyping, draftText, searchSuggestions, activeIndex, userMovedHighlight, onChange]);

  // 点击外部统一收起浮层并提交未提交的键入文本
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (wrapperRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      commitInlineText();
      setIsOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen, commitInlineText]);

  const openBrowsePopover = () => {
    if (!canEdit) return;
    setIsTyping(false);
    setDraftText(displayText);
    setBrowseLevel(deriveInitialBrowseLevel(value));
    setIsOpen(true);
  };

  const applyPlaceAndAdvance = (nextValue: GenealogyPlace, labelText: string) => {
    setIsTyping(false);
    setUserMovedHighlight(false);
    setDraftText(labelText);
    onChange(nextValue);

    // 只要选中的不是末级节点，自动推进到下一级平铺候选
    if (nextValue.kind === 'structured' && !nextValue.district) {
      const pKey = nextValue.provinceCode ?? nextValue.province ?? '';
      if (pKey) {
        if (!nextValue.city) {
          const nextCities = getChinaCityBrowseOptions(pKey);
          if (nextCities.length > 0) {
            setBrowseLevel('city');
            setIsOpen(true);
            return;
          }
          const nextDists = getChinaDistrictBrowseOptions(pKey);
          if (nextDists.length > 0) {
            setBrowseLevel('district');
            setIsOpen(true);
            return;
          }
        } else {
          const cKey = nextValue.cityCode ?? nextValue.city ?? '';
          const nextDists = getChinaDistrictBrowseOptions(pKey, cKey);
          if (nextDists.length > 0) {
            setBrowseLevel('district');
            setIsOpen(true);
            return;
          }
        }
      }
    }

    setIsOpen(false);
  };

  const handleSelectBrowseItem = (item: PlaceSuggestionItem) => {
    applyPlaceAndAdvance(item.value, item.primaryLabel);
  };

  const handleSelectSearchItem = (item: PlaceSuggestionItem) => {
    applyPlaceAndAdvance(item.value, item.primaryLabel);
  };

  const activeSuggestion =
    showDropdown && isSearchView ? searchSuggestions[activeIndex] : undefined;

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
            {/* 统一浮层视图 A：逐级平铺浏览（省 / 市 / 地区，支持点击回退） */}
            {!isSearchView && (
              <PlaceBrowsePanel
                browseLevel={browseLevel}
                selectedProvince={selectedProvince}
                selectedCity={selectedCity}
                selectedDistrict={selectedDistrict}
                hasCityLevel={hasCityLevel}
                districtCount={districtOptions.length}
                clanPlaces={clanPlaces}
                activeBrowseOptions={activeBrowseOptions}
                maxHeight={dropdownLayout.maxHeight}
                onChangeBrowseLevel={setBrowseLevel}
                onApplyPlace={applyPlaceAndAdvance}
                onSelectBrowseItem={handleSelectBrowseItem}
              />
            )}

            {/* 统一浮层视图 B：打字即时搜索（高亮 + 消歧路径 + 自由文本兜底） */}
            {isSearchView && (
              <PlaceSearchPanel
                reactId={reactId}
                draftText={draftText}
                searchSuggestions={searchSuggestions}
                activeIndex={activeIndex}
                maxHeight={dropdownLayout.maxHeight}
                optionRefs={optionRefs}
                onHighlightIndex={(idx) => {
                  setActiveIndex(idx);
                  setUserMovedHighlight(true);
                }}
                onSelectSearchItem={handleSelectSearchItem}
              />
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
            if (canEdit) setIsOpen(true);
          }}
          onCompositionEnd={(e) => {
            isComposingRef.current = false;
            if (!canEdit) return;
            const nextVal = e.currentTarget.value;
            setDraftText(nextVal);
            setIsTyping(Boolean(nextVal.trim()));
            if (!nextVal.trim()) setBrowseLevel('province');
            setIsOpen(true);
            setUserMovedHighlight(false);
            setActiveIndex(0);
          }}
          onFocus={() => {
            if (!canEdit) return;
            if (!isOpen) {
              openBrowsePopover();
            }
          }}
          onChange={(e) => {
            if (!canEdit) return;
            const nextVal = e.target.value;
            setDraftText(nextVal);
            if (isComposingRef.current) return;
            setIsTyping(Boolean(nextVal.trim()));
            if (!nextVal.trim()) {
              setBrowseLevel('province');
            }
            setIsOpen(true);
            setUserMovedHighlight(false);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (!canEdit || isImeComposingEvent(e, isComposingRef.current)) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!isOpen) {
                openBrowsePopover();
                return;
              }
              if (isSearchView && searchSuggestions.length > 0) {
                setUserMovedHighlight(true);
                setActiveIndex((prev) => (prev + 1) % searchSuggestions.length);
              }
              return;
            }
            if (e.key === 'ArrowUp') {
              if (showDropdown && isSearchView && searchSuggestions.length > 0) {
                e.preventDefault();
                setUserMovedHighlight(true);
                setActiveIndex(
                  (prev) =>
                    (prev - 1 + searchSuggestions.length) %
                    searchSuggestions.length
                );
              }
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (showDropdown && isSearchView && searchSuggestions[activeIndex]) {
                handleSelectSearchItem(searchSuggestions[activeIndex]);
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
                setIsTyping(false);
                setDraftText(displayText);
                return;
              }
              inputRef.current?.blur();
            }
          }}
          className={cn(
            'flex w-full rounded-md border border-input bg-card pl-3 py-1 text-foreground shadow-[var(--shadow-control)] transition-[color,border-color,box-shadow] duration-150 outline-none placeholder:text-placeholder placeholder:font-normal hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:shadow-[var(--shadow-field-focus)] disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground disabled:border-border/60 disabled:shadow-none disabled:hover:border-border/60 disabled:opacity-100',
            size === 'sm' ? 'h-8 text-[13px]' : 'h-9 text-[14px]',
            hasVisibleText && canEdit ? 'pr-15' : 'pr-9',
            isOpen && !error ? 'ring-2 ring-ring' : '',
            error
              ? 'border-destructive hover:border-destructive focus-visible:border-destructive focus-visible:ring-destructive focus-visible:shadow-[var(--shadow-field-focus-error)]'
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
              setIsTyping(false);
              setUserMovedHighlight(false);
              setBrowseLevel('province');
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
          aria-label={`选择${label}`}
          aria-expanded={isOpen}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (!canEdit) return;
            if (isOpen) {
              commitInlineText();
              setIsOpen(false);
            } else {
              openBrowsePopover();
              inputRef.current?.focus();
            }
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
