import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  GripVertical,
} from 'lucide-react';
import type {
  BookBiographyItemConfig,
  BookBiographyItemFormat,
} from '@yunpu/shared';
import { BIOGRAPHY_ITEM_META } from '../../lineage/domain/biographyTemplate';
import {
  AGE_CONVENTION_OPTIONS,
  CHILDREN_PUNCTUATION_OPTIONS,
  DATE_STYLE_OPTIONS,
  getEffectiveFormat,
  getFormatSummaryBadge,
  hasTypeFormat,
  isFormatCustomized,
  MISSING_POLICY_OPTIONS,
  PLACE_GRANULARITY_OPTIONS,
  QUICK_AFFIX_PRESETS,
  resolveItemSeparator,
  SEPARATOR_OPTIONS,
} from './biographyTemplateConfig';

const CompactToggle: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground cursor-pointer select-none shrink-0"
  >
    <span>{label}：</span>
    <span
      className={`relative inline-flex h-[18px] w-[34px] items-center rounded-full transition-colors ${
        checked ? 'bg-primary' : 'bg-muted-foreground/30'
      }`}
    >
      <span
        className={`text-[9.5px] font-medium leading-none select-none ${
          checked
            ? 'ml-1.5 text-primary-foreground'
            : 'ml-auto mr-1.5 text-white'
        }`}
      >
        {checked ? '是' : '否'}
      </span>
      <span
        className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-2xs transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </span>
  </button>
);

function SegmentedPills<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  size?: 'xs' | 'sm';
}) {
  const heightCls = size === 'xs' ? 'h-[22px] px-2 text-[11px]' : 'h-7 px-2.5 text-[11.5px]';
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-md border border-border/80 bg-[var(--surface-subtle)]/70 p-[2px] shrink-0"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`${heightCls} rounded-[4px] font-medium transition-colors cursor-pointer ${
              active
                ? 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export interface BiographyTemplateItemRowProps {
  item: BookBiographyItemConfig;
  idx: number;
  totalCount: number;
  isDragging: boolean;
  isDragOver: boolean;
  isExpanded: boolean;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onMove: (fromIdx: number, toIdx: number) => void;
  onPatchItem: (idx: number, patch: Partial<BookBiographyItemConfig>) => void;
  onPatchFormat: (idx: number, patch: Partial<BookBiographyItemFormat>) => void;
  onToggleExpand: () => void;
}

export const BiographyTemplateItemRow: React.FC<BiographyTemplateItemRowProps> = ({
  item,
  idx,
  totalCount,
  isDragging,
  isDragOver,
  isExpanded,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onMove,
  onPatchItem,
  onPatchFormat,
  onToggleExpand,
}) => {
  const meta = BIOGRAPHY_ITEM_META[item.key];
  const isHidden = !item.enabled;
  const hasPrefix = Boolean(item.prefix?.trim());
  const hasSuffix = Boolean(item.suffix?.trim());
  const itemHasFormat = hasTypeFormat(item.key);
  const formatBadge = getFormatSummaryBadge(item);
  const formatCustomized = isFormatCustomized(item);
  const separator = resolveItemSeparator(item);
  const effFormat = getEffectiveFormat(item);

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`rounded-lg border transition-colors ${
        isDragOver
          ? 'border-primary bg-primary/[0.06]'
          : isHidden
            ? 'border-border/50 bg-muted/30 opacity-65'
            : 'border-border/75 bg-card'
      } ${isDragging ? 'opacity-40' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        {/* 拖拽手柄 + 上下箭头 */}
        <div className="flex items-center gap-0.5 shrink-0">
          <GripVertical
            size={14}
            className="text-muted-foreground/50 cursor-grab shrink-0 mr-0.5"
          />
          <button
            type="button"
            disabled={idx === 0}
            aria-label={`上移${meta.label}`}
            onClick={() => onMove(idx, idx - 1)}
            className="p-1 rounded text-primary/80 hover:text-primary hover:bg-primary/10 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            disabled={idx === totalCount - 1}
            aria-label={`下移${meta.label}`}
            onClick={() => onMove(idx, idx + 1)}
            className="p-1 rounded text-primary/80 hover:text-primary hover:bg-primary/10 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
          >
            <ArrowDown size={13} />
          </button>
        </div>

        {/* 字段名 + 行内前后拼接词实时预览 + 格式摘要 */}
        <div
          className="min-w-[150px] flex-1 flex items-center gap-1.5 text-[13px] truncate"
          title={meta.description}
        >
          <div className="flex items-center gap-1 truncate">
            {hasPrefix && (
              <span className="text-muted-foreground/80 font-normal shrink-0">
                {item.prefix} +
              </span>
            )}
            <span
              className={`truncate ${
                item.bold
                  ? 'font-bold text-foreground'
                  : 'font-semibold text-foreground'
              }`}
            >
              {meta.label}
            </span>
            {hasSuffix && (
              <span className="text-muted-foreground/80 font-normal shrink-0">
                + {item.suffix}
              </span>
            )}
          </div>
          {formatBadge && (
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] leading-none ${
                formatCustomized
                  ? 'bg-primary/12 text-primary font-medium'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {formatBadge}
            </span>
          )}
        </div>

        {/* 高频行内控制：后接分隔 + 加粗 + 隐藏 */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <span className="text-[11.5px] text-muted-foreground select-none">
              后接：
            </span>
            <SegmentedPills
              options={SEPARATOR_OPTIONS}
              value={separator}
              ariaLabel={`${meta.label}后接分隔`}
              size="xs"
              onChange={(nextSep) =>
                onPatchItem(idx, {
                  separator: nextSep,
                  newline: false,
                  space: false,
                })
              }
            />
          </div>
          <CompactToggle
            label="加粗"
            checked={Boolean(item.bold)}
            onChange={(next) => onPatchItem(idx, { bold: next })}
          />
          <CompactToggle
            label="隐藏"
            checked={isHidden}
            onChange={(hide) => onPatchItem(idx, { enabled: !hide })}
          />
        </div>

        {/* 展开按钮：格式与拼接 */}
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={onToggleExpand}
          className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer shrink-0 ${
            isExpanded
              ? 'bg-primary text-primary-foreground ring-2 ring-primary/25'
              : hasPrefix || hasSuffix || formatCustomized
                ? 'bg-primary/15 text-primary hover:bg-primary/22'
                : 'border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
          }`}
        >
          <span>{itemHasFormat ? '格式与拼接' : '拼接词'}</span>
          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {/* 展开区：专属格式 + 前/后拼接词 */}
      {isExpanded && (
        <div className="px-3.5 py-3 border-t border-border/60 bg-[var(--surface-subtle)]/75 rounded-b-lg space-y-3">
          {itemHasFormat && (
            <div className="space-y-2 pb-2.5 border-b border-border/50">
              <div className="text-[11px] font-semibold text-muted-foreground">
                数据格式（仅作用于「{meta.label}」）
              </div>

              {(item.key === 'birth_date' || item.key === 'death_date') && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[11.5px] text-muted-foreground">
                      纪年口径：
                    </span>
                    <SegmentedPills
                      options={DATE_STYLE_OPTIONS}
                      value={effFormat.dateStyle ?? 'three_era'}
                      ariaLabel={`${meta.label}纪年口径`}
                      onChange={(dateStyle) =>
                        onPatchFormat(idx, { dateStyle })
                      }
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11.5px] text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={effFormat.includeTime !== false}
                      onChange={(e) =>
                        onPatchFormat(idx, {
                          includeTime: e.target.checked,
                        })
                      }
                      className="rounded border-border accent-primary cursor-pointer"
                    />
                    <span>包含时辰</span>
                  </label>
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[11.5px] text-muted-foreground">
                      缺项时：
                    </span>
                    <SegmentedPills
                      options={MISSING_POLICY_OPTIONS}
                      value={effFormat.missingPolicy ?? 'mark'}
                      ariaLabel={`${meta.label}缺项策略`}
                      onChange={(missingPolicy) =>
                        onPatchFormat(idx, { missingPolicy })
                      }
                    />
                  </div>
                </div>
              )}

              {item.key === 'age' && (
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-[11.5px] text-muted-foreground">
                    寿数口径：
                  </span>
                  <SegmentedPills
                    options={AGE_CONVENTION_OPTIONS}
                    value={effFormat.ageConvention ?? 'virtual'}
                    ariaLabel="享年寿数口径"
                    onChange={(ageConvention) =>
                      onPatchFormat(idx, { ageConvention })
                    }
                  />
                </div>
              )}

              {(item.key === 'birth_place' || item.key === 'burial_place') && (
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-[11.5px] text-muted-foreground">
                    地点粒度：
                  </span>
                  <SegmentedPills
                    options={PLACE_GRANULARITY_OPTIONS}
                    value={
                      effFormat.placeGranularity ??
                      (item.key === 'burial_place' ? 'detail_only' : 'full')
                    }
                    ariaLabel={`${meta.label}地点粒度`}
                    onChange={(placeGranularity) =>
                      onPatchFormat(idx, { placeGranularity })
                    }
                  />
                </div>
              )}

              {item.key === 'children' && (
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-[11.5px] text-muted-foreground">
                    子女分隔：
                  </span>
                  <SegmentedPills
                    options={CHILDREN_PUNCTUATION_OPTIONS}
                    value={effFormat.childrenPunctuation ?? 'punctuation'}
                    ariaLabel="子女列表分隔样式"
                    onChange={(nextPunc) =>
                      onPatchFormat(idx, {
                        childrenPunctuation: nextPunc,
                      })
                    }
                  />
                </div>
              )}
            </div>
          )}

          {/* 语义前/后拼接词 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(['prefix', 'suffix'] as const).map((side) => (
              <div key={side} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11.5px] font-medium text-foreground shrink-0">
                    {side === 'prefix' ? '前拼接词：' : '后拼接词：'}
                  </span>
                  <input
                    type="text"
                    maxLength={12}
                    value={item[side] ?? ''}
                    onChange={(e) =>
                      onPatchItem(idx, {
                        [side]: e.target.value.slice(0, 12),
                      })
                    }
                    placeholder={
                      side === 'prefix'
                        ? '如：字、出生地、生于、享年'
                        : '如：生、殁、岁、，、。'
                    }
                    className="h-7 flex-1 min-w-0 px-2 rounded-md border border-border bg-card text-[12px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <button
                    type="button"
                    onClick={() => onPatchItem(idx, { [side]: '' })}
                    className="h-7 px-2 rounded text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer shrink-0"
                  >
                    清空
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {QUICK_AFFIX_PRESETS[side].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => onPatchItem(idx, { [side]: chip })}
                      className="h-5 px-1.5 rounded border border-border/80 bg-card hover:bg-primary/10 hover:border-primary/40 text-[10.5px] text-foreground cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
