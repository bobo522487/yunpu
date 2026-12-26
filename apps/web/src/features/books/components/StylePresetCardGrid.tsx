import React from 'react';
import { BadgeCheck, GitFork, LayoutGrid, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BookStylePreset } from '../domain/bookLayoutPresets';

export interface StylePresetCardGridProps {
  presets: readonly BookStylePreset[];
  selectedId: string;
  onSelect: (preset: BookStylePreset) => void;
  disabled?: boolean;
  /** 仅在「家族管理」场景传入：当前选中卡片显示「高级参数设置」入口 */
  onOpenAdvanced?: (preset: BookStylePreset) => void;
  /** 卡片 testid 前缀，方便向导与设置页区分 */
  testIdPrefix?: string;
}

const PRESET_ICON: Record<string, React.ReactNode> = {
  euler: <BadgeCheck className="h-4 w-4 shrink-0" />,
  euler_vertical: <BadgeCheck className="h-4 w-4 shrink-0" />,
  euler_horizontal: <BadgeCheck className="h-4 w-4 shrink-0" />,
  su: <GitFork className="h-4 w-4 shrink-0" />,
  su_vertical: <GitFork className="h-4 w-4 shrink-0" />,
  su_horizontal: <GitFork className="h-4 w-4 shrink-0" />,
  modern_double: <LayoutGrid className="h-4 w-4 shrink-0" />,
  modern_horizontal: <LayoutGrid className="h-4 w-4 shrink-0" />,
};

export const PRESET_MINI_THUMBNAIL: Record<string, React.ReactNode> = {
  euler: (
    <svg viewBox="0 0 180 92" className="h-full w-full" aria-hidden="true">
      <rect x="6" y="6" width="168" height="80" rx="2" fill="#fffdf8" stroke="#3b332c" strokeWidth="1.4" />
      <rect x="10" y="10" width="160" height="72" fill="none" stroke="#3b332c" strokeWidth="0.6" />
      {/* 中缝版心 */}
      <rect x="82" y="10" width="16" height="72" fill="#f5f0e6" stroke="#3b332c" strokeWidth="0.6" />
      <polygon points="82,22 98,22 90,28" fill="#1f1b18" />
      <polygon points="82,70 98,70 90,64" fill="#1f1b18" />
      {/* 左右五世竖列 */}
      {[24, 42, 60, 114, 132, 150].map((x) => (
        <line key={x} x1={x} y1="10" x2={x} y2="82" stroke="#3b332c" strokeWidth="0.5" strokeOpacity="0.45" />
      ))}
      <line x1="10" y1="30" x2="82" y2="30" stroke="#8b1e1e" strokeWidth="0.7" strokeOpacity="0.65" />
      <line x1="98" y1="30" x2="170" y2="30" stroke="#8b1e1e" strokeWidth="0.7" strokeOpacity="0.65" />
      <rect x="66" y="18" width="8" height="22" rx="1" fill="#8b1e1e" fillOpacity="0.16" />
      <rect x="106" y="18" width="8" height="22" rx="1" fill="#8b1e1e" fillOpacity="0.16" />
    </svg>
  ),
  su: (
    <svg viewBox="0 0 180 92" className="h-full w-full" aria-hidden="true">
      <rect x="6" y="6" width="168" height="80" rx="2" fill="#fffdf8" stroke="#3b332c" strokeWidth="1.4" />
      <rect x="10" y="10" width="160" height="72" fill="none" stroke="#3b332c" strokeWidth="0.6" />
      {/* 中缝版心 */}
      <rect x="82" y="10" width="16" height="72" fill="#f5f0e6" stroke="#3b332c" strokeWidth="0.6" />
      <polygon points="82,22 98,22 90,28" fill="#1f1b18" />
      <polygon points="82,70 98,70 90,64" fill="#1f1b18" />
      {/* 左页垂丝连线 */}
      <line x1="28" y1="22" x2="66" y2="22" stroke="#3b332c" strokeWidth="0.9" />
      <line x1="47" y1="22" x2="47" y2="42" stroke="#3b332c" strokeWidth="0.9" />
      <line x1="28" y1="42" x2="66" y2="42" stroke="#3b332c" strokeWidth="0.9" />
      {[28, 47, 66].map((x) => (
        <React.Fragment key={x}>
          <line x1={x} y1="42" x2={x} y2="62" stroke="#3b332c" strokeWidth="0.8" />
          <rect x={x - 5} y="62" width="10" height="12" rx="1" fill="#e8e2d5" stroke="#3b332c" strokeWidth="0.6" />
        </React.Fragment>
      ))}
      <rect x="42" y="14" width="10" height="8" rx="1" fill="#8b1e1e" fillOpacity="0.18" />
      {/* 右页竖排传记 */}
      {[116, 130, 144, 158].map((x) => (
        <line key={x} x1={x} y1="18" x2={x} y2="72" stroke="#3b332c" strokeWidth="0.7" strokeOpacity="0.45" />
      ))}
    </svg>
  ),
  modern_double: (
    <svg viewBox="0 0 180 92" className="h-full w-full" aria-hidden="true">
      <rect x="6" y="6" width="168" height="80" rx="3" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
      {/* 中缝 */}
      <line x1="90" y1="10" x2="90" y2="82" stroke="#e2e8f0" strokeWidth="1" />
      {/* 左页横排表头与三列 */}
      {[18, 34, 50, 66].map((y, idx) => (
        <React.Fragment key={y}>
          <rect
            x="14"
            y={y}
            width="68"
            height={idx === 0 ? 10 : 12}
            rx="1.5"
            fill={idx === 0 ? '#f1f5f9' : '#f8fafc'}
            stroke="#cbd5e1"
            strokeWidth="0.7"
          />
          <line x1="36" y1={y} x2="36" y2={y + (idx === 0 ? 10 : 12)} stroke="#cbd5e1" strokeWidth="0.6" />
          <line x1="58" y1={y} x2="58" y2={y + (idx === 0 ? 10 : 12)} stroke="#cbd5e1" strokeWidth="0.6" />
        </React.Fragment>
      ))}
      {/* 右页横排分段 */}
      {[18, 38, 58].map((y) => (
        <React.Fragment key={y}>
          <rect x="98" y={y} width="68" height="14" rx="1.5" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.7" />
          <rect x="102" y={y + 4} width="16" height="6" rx="1" fill="#8b1e1e" fillOpacity="0.16" />
          <line x1="122" y1={y + 7} x2="160" y2={y + 7} stroke="#94a3b8" strokeWidth="1" strokeLinecap="round" />
        </React.Fragment>
      ))}
    </svg>
  ),
};

export const StylePresetCardGrid: React.FC<StylePresetCardGridProps> = ({
  presets,
  selectedId,
  onSelect,
  disabled = false,
  onOpenAdvanced,
  testIdPrefix = 'style-preset',
}) => {
  return (
    <div className="@container w-full">
      <div
        role="radiogroup"
        aria-label="体例模板"
        className="grid grid-cols-1 @[420px]:grid-cols-2 @[640px]:grid-cols-3 gap-3"
      >
      {presets.map((preset) => {
        const selected = selectedId === preset.id;
        const badgeLabel = selected
          ? '当前使用'
          : preset.id === 'euler_vertical'
            ? '经典'
            : null;
        const thumbKey =
          preset.id === 'euler_vertical'
            ? 'euler'
            : preset.id === 'euler_horizontal'
              ? 'modern_double'
              : preset.id === 'su_vertical'
                ? 'su'
                : preset.id === 'su_horizontal'
                  ? 'modern_double'
                  : preset.id === 'modern_horizontal'
                    ? 'modern_double'
                    : preset.id;
        return (
          <div
            key={preset.id}
            role="radio"
            aria-checked={selected}
            tabIndex={disabled ? -1 : 0}
            data-testid={`${testIdPrefix}-${preset.id}`}
            onClick={() => {
              if (!disabled) onSelect(preset);
            }}
            onKeyDown={(e) => {
              if (disabled) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(preset);
              }
            }}
            className={`group flex flex-col rounded-xl border p-3.5 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              disabled
                ? 'cursor-not-allowed opacity-60'
                : 'cursor-pointer'
            } ${
              selected
                ? 'border-primary bg-primary/[0.04] shadow-sm'
                : 'border-border/75 bg-card hover:border-primary/45'
            }`}
          >
            {/* 头部：图标 + 标题 + 状态角标 */}
            <div className="flex items-center justify-between gap-2">
              <div
                className={`inline-flex items-center gap-1.5 min-w-0 ${
                  selected ? 'text-primary' : 'text-foreground'
                }`}
              >
                {PRESET_ICON[preset.id] ?? PRESET_ICON.modern_double}
                <span className="text-[15px] font-semibold truncate">
                  {preset.name}
                </span>
              </div>
              {badgeLabel && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium leading-tight ${
                    selected
                      ? 'bg-emerald-600 text-white'
                      : 'bg-primary text-primary-foreground'
                  }`}
                >
                  {badgeLabel}
                </span>
              )}
            </div>

            {/* 版式缩略预览图 */}
            <div className="mt-2.5 h-[84px] w-full overflow-hidden rounded-lg border border-border/60 bg-[var(--surface-subtle)] p-1.5">
              {PRESET_MINI_THUMBNAIL[thumbKey] ?? PRESET_MINI_THUMBNAIL.modern_double}
            </div>

            {/* 短标签与一行简介 */}
            <div className="mt-2.5 text-[13px] font-medium text-foreground">
              {preset.subtitle}
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground line-clamp-2 flex-1">
              {preset.description}
            </p>

            {/* 家族管理场景：仅当前选中卡提供「高级参数设置」入口 */}
            {onOpenAdvanced && selected && (
              <div className="mt-3 pt-2 border-t border-border/50">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  data-testid={`${testIdPrefix}-advanced-${preset.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAdvanced(preset);
                  }}
                  className="h-8 w-full gap-1.5 text-[12px] border-primary/35 text-primary hover:bg-primary/5"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>高级参数设置</span>
                </Button>
              </div>
            )}
          </div>
        );
      })}
      </div>
    </div>
  );
};
