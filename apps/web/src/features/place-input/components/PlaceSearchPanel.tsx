import React, { type MutableRefObject } from 'react';
import { cn } from '../../../lib/utils';
import type { PlaceAdminLevel, PlaceSuggestionItem } from '../place.types';

const LEVEL_BADGE_LABELS: Record<PlaceAdminLevel, string> = {
  country: '国家',
  province: '省',
  city: '市',
  district: '地区',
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

interface PlaceSearchPanelProps {
  reactId: string;
  draftText: string;
  searchSuggestions: PlaceSuggestionItem[];
  activeIndex: number;
  maxHeight: number;
  optionRefs: MutableRefObject<Array<HTMLDivElement | null>>;
  onHighlightIndex: (idx: number) => void;
  onSelectSearchItem: (item: PlaceSuggestionItem) => void;
}

export const PlaceSearchPanel: React.FC<PlaceSearchPanelProps> = ({
  reactId,
  draftText,
  searchSuggestions,
  activeIndex,
  maxHeight,
  optionRefs,
  onHighlightIndex,
  onSelectSearchItem,
}) => (
  <div style={{ maxHeight }} className="overflow-y-auto p-1.5 space-y-0.5">
    {searchSuggestions.map((item, idx) => {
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
            onMouseEnter={() => onHighlightIndex(idx)}
            onClick={() => onSelectSearchItem(item)}
            className={cn(
              'mt-1 pt-2 px-2.5 py-2 border-t border-border/60 rounded-md flex items-center justify-between gap-2 cursor-pointer transition-colors text-[13px]',
              selected
                ? 'bg-primary/10 text-primary font-medium'
                : 'text-primary hover:bg-[var(--surface-hover)] font-medium'
            )}
          >
            <span className="truncate">使用原文「{item.primaryLabel}」</span>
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
          onMouseEnter={() => onHighlightIndex(idx)}
          onClick={() => onSelectSearchItem(item)}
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
);
