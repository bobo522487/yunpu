import React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { matchRegionFromText } from '../place-core';
import type {
  ClanPlaceStat,
  GenealogyPlace,
  PlaceSuggestionItem,
} from '../place.types';

export type PlaceBrowseLevel = 'province' | 'city' | 'district';

const BROWSE_LEVEL_LABELS: Record<PlaceBrowseLevel, string> = {
  province: '省',
  city: '市',
  district: '地区',
};

interface PlaceBrowsePanelProps {
  browseLevel: PlaceBrowseLevel;
  selectedProvince: string;
  selectedCity: string;
  selectedDistrict: string;
  hasCityLevel: boolean;
  districtCount: number;
  clanPlaces: ClanPlaceStat[];
  activeBrowseOptions: PlaceSuggestionItem[];
  maxHeight: number;
  onChangeBrowseLevel: (level: PlaceBrowseLevel) => void;
  onApplyPlace: (nextValue: GenealogyPlace, labelText: string) => void;
  onSelectBrowseItem: (item: PlaceSuggestionItem) => void;
}

export const PlaceBrowsePanel: React.FC<PlaceBrowsePanelProps> = ({
  browseLevel,
  selectedProvince,
  selectedCity,
  selectedDistrict,
  hasCityLevel,
  districtCount,
  clanPlaces,
  activeBrowseOptions,
  maxHeight,
  onChangeBrowseLevel,
  onApplyPlace,
  onSelectBrowseItem,
}) => (
  <div className="p-2.5 space-y-2">
    {/* 可点击回退的层级条 */}
    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/60">
      <div className="flex items-center flex-wrap gap-1 text-[12.5px] min-w-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChangeBrowseLevel('province')}
          className={cn(
            'px-2 py-0.5 rounded-md transition-colors cursor-pointer',
            browseLevel === 'province'
              ? 'bg-primary text-primary-foreground font-medium'
              : 'text-foreground hover:bg-[var(--surface-hover)] font-medium'
          )}
        >
          {selectedProvince || '省'}
        </button>

        {selectedProvince && hasCityLevel && (
          <>
            <ChevronRight
              size={12}
              className="text-muted-foreground shrink-0"
              aria-hidden="true"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChangeBrowseLevel('city')}
              className={cn(
                'px-2 py-0.5 rounded-md transition-colors cursor-pointer',
                browseLevel === 'city'
                  ? 'bg-primary text-primary-foreground font-medium'
                  : selectedCity
                    ? 'text-foreground hover:bg-[var(--surface-hover)] font-medium'
                    : 'text-muted-foreground hover:bg-[var(--surface-hover)]'
              )}
            >
              {selectedCity || '市'}
            </button>
          </>
        )}

        {selectedProvince &&
          (!hasCityLevel || Boolean(selectedCity)) &&
          districtCount > 0 && (
            <>
              <ChevronRight
                size={12}
                className="text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onChangeBrowseLevel('district')}
                className={cn(
                  'px-2 py-0.5 rounded-md transition-colors cursor-pointer',
                  browseLevel === 'district'
                    ? 'bg-primary text-primary-foreground font-medium'
                    : selectedDistrict
                      ? 'text-foreground hover:bg-[var(--surface-hover)] font-medium'
                      : 'text-muted-foreground hover:bg-[var(--surface-hover)]'
                )}
              >
                {selectedDistrict || '地区'}
              </button>
            </>
          )}
      </div>

      <span className="text-[11.5px] text-muted-foreground shrink-0">
        {BROWSE_LEVEL_LABELS[browseLevel]}
      </span>
    </div>

    {/* 本族常用快捷项（仅省级首屏且存在记录时轻量展示） */}
    {browseLevel === 'province' && clanPlaces.length > 0 && (
      <div className="flex flex-wrap gap-1 pb-1.5 border-b border-border/50">
        {clanPlaces.slice(0, 4).map((cp, idx) => {
          const cpVal: GenealogyPlace = cp.structuredPlace
            ? { ...cp.structuredPlace }
            : matchRegionFromText(cp.label) ?? {
                schemaVersion: 1,
                kind: 'phrase',
                originalText: cp.label,
              };
          return (
            <button
              key={`clan-${idx}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onApplyPlace(cpVal, cp.label)}
              className="px-2 py-0.5 rounded-md bg-primary/8 text-primary hover:bg-primary/15 text-[12px] font-medium transition-colors cursor-pointer truncate max-w-[170px]"
              title={cp.label}
            >
              {cp.label}
            </button>
          );
        })}
      </div>
    )}

    {/* 当前级平铺候选网格 */}
    <div
      style={{ maxHeight: Math.max(140, maxHeight - 64) }}
      className="grid grid-cols-3 sm:grid-cols-4 gap-1 overflow-y-auto pr-0.5"
    >
      {activeBrowseOptions.map((opt) => {
        const name = opt.displayName ?? opt.primaryLabel;
        const isSelected =
          (browseLevel === 'province' && name === selectedProvince) ||
          (browseLevel === 'city' && name === selectedCity) ||
          (browseLevel === 'district' && name === selectedDistrict);

        return (
          <button
            key={opt.id}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSelectBrowseItem(opt)}
            className={cn(
              'flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[12.5px] transition-colors cursor-pointer truncate',
              isSelected
                ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                : opt.abolished
                  ? 'bg-amber-500/8 text-foreground hover:bg-amber-500/15'
                  : 'text-foreground hover:bg-[var(--surface-hover)]'
            )}
            title={opt.abolished ? `${name}（已撤销）` : name}
          >
            <span className="truncate">{name}</span>
            {opt.abolished && (
              <span
                className={cn(
                  'text-[10px] shrink-0',
                  isSelected
                    ? 'text-primary-foreground/85'
                    : 'text-amber-600 dark:text-amber-400'
                )}
              >
                旧
              </span>
            )}
          </button>
        );
      })}
    </div>
  </div>
);
