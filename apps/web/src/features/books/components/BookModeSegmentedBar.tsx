import React from 'react';
import { BookImage, Eye, ListChecks, SlidersHorizontal } from 'lucide-react';

export interface BookModeOption<T extends string = string> {
  id: T;
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{
    size?: number;
    className?: string;
    'aria-hidden'?: boolean;
  }>;
}

export const BOOK_WORKSPACE_MODE_OPTIONS = [
  { id: 'cover', label: '选择封面', mobileLabel: '封面', icon: BookImage },
  { id: 'content', label: '编辑内容', mobileLabel: '内容', icon: ListChecks },
  {
    id: 'layout',
    label: '设置版式',
    mobileLabel: '版式',
    icon: SlidersHorizontal,
  },
] as const;

export const FAMILY_SETTINGS_MODE_OPTIONS = [
  { id: 'cover', label: '选择封面', mobileLabel: '封面', icon: BookImage },
  {
    id: 'layout',
    label: '设置版式',
    mobileLabel: '版式',
    icon: SlidersHorizontal,
  },
] as const;

export interface BookModeSegmentedBarProps<T extends string> {
  options: readonly BookModeOption<T>[];
  activeId: T;
  onChange: (id: T) => void;
  navAriaLabel?: string;
  tablistAriaLabel?: string;
  testId?: string;
  itemTestIdPrefix?: string;
}

/**
 * 谱书工作台与家族设置共用的顶部居中 Segmented 模式切换条。
 */
export function BookModeSegmentedBar<T extends string>({
  options,
  activeId,
  onChange,
  navAriaLabel = '模式切换',
  tablistAriaLabel = '编辑模式',
  testId = 'book-workspace-mode-switcher',
  itemTestIdPrefix = 'book-workspace-panel-',
}: BookModeSegmentedBarProps<T>) {
  return (
    <nav
      aria-label={navAriaLabel}
      className="hidden lg:flex items-center justify-center"
    >
      <div
        role="tablist"
        aria-label={tablistAriaLabel}
        data-testid={testId}
        className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-border/70"
      >
        {options.map((option) => {
          const Icon = option.icon;
          const active = activeId === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`${itemTestIdPrefix}${option.id}`}
              onClick={() => onChange(option.id)}
              className={`yp-touch-target h-7 px-3 rounded-md text-[12px] font-medium transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                active
                  ? 'bg-card text-primary shadow-2xs border border-primary/25 font-semibold'
                  : 'text-muted-foreground hover:text-foreground border border-transparent'
              }`}
            >
              <Icon size={13} aria-hidden />
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export interface BookModeMobileBarProps<T extends string> {
  options: readonly BookModeOption<T>[];
  activeId: T;
  isPreviewActive: boolean;
  previewCountLabel?: string;
  onSelectMode: (id: T) => void;
  onSelectPreview: () => void;
}

/**
 * 移动端谱书工作台与家族设置共用的顶部切换栏（模式 Tabs + 预览）。
 */
export function BookModeMobileBar<T extends string>({
  options,
  activeId,
  isPreviewActive,
  previewCountLabel,
  onSelectMode,
  onSelectPreview,
}: BookModeMobileBarProps<T>) {
  return (
    <div className="lg:hidden flex items-center gap-1 px-2.5 py-1.5 border-b border-border/70 bg-[var(--surface-subtle)] shrink-0">
      {options.map((tab) => {
        const Icon = tab.icon;
        const active = !isPreviewActive && activeId === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectMode(tab.id)}
            className={`yp-touch-target flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
              active
                ? 'bg-card text-primary shadow-2xs border border-primary/25'
                : 'text-muted-foreground'
            }`}
          >
            <Icon size={13} aria-hidden />
            <span>{tab.mobileLabel ?? tab.label.slice(-2)}</span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={onSelectPreview}
        className={`yp-touch-target flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
          isPreviewActive
            ? 'bg-card text-primary shadow-2xs border border-primary/25'
            : 'text-muted-foreground'
        }`}
      >
        <Eye size={13} aria-hidden />
        <span>{previewCountLabel ? `预览(${previewCountLabel})` : '预览'}</span>
      </button>
    </div>
  );
}
