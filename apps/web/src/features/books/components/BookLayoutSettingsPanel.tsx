import React from 'react';
import type { BookPhotoDisplayMode } from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import {
  PAGE_NUMBER_OPTIONS,
  PHOTO_DISPLAY_OPTIONS,
  resolveBookLayoutOptions,
} from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';

export interface BookLayoutSettingsPanelProps {
  book: BookRecord;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
}

const SegmentedChoice: React.FC<{
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (next: string) => void;
  ariaLabel: string;
}> = ({ value, options, onChange, ariaLabel }) => (
  <div
    role="radiogroup"
    aria-label={ariaLabel}
    className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg border border-border bg-[var(--surface-subtle)]"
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
          className={`yp-touch-target h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            active
              ? 'bg-card text-primary shadow-2xs border border-primary/30'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
);

const SettingRow: React.FC<{
  label: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ label, hint, children }) => (
  <div className="flex flex-col gap-1.5 py-2.5 border-b border-border/50 last:border-b-0">
    <div className="flex items-center justify-between gap-2">
      <div className="text-[13px] font-medium text-foreground">{label}</div>
      <div className="shrink-0">{children}</div>
    </div>
    {hint && (
      <div className="text-[12px] text-muted-foreground">{hint}</div>
    )}
  </div>
);

const GENERATION_OPTIONS = [5, 6, 7, 8, 9, 10].map((n) => ({
  value: String(n),
  label: `${['五', '六', '七', '八', '九', '十'][n - 5]}世`,
}));

/**
 * 第二步「设置版式」右侧极简核心参数面板（第一性原理精简版）：
 * 仅保留 5 项内容与版式开关；装订方式、开本方向与装订尺寸已收口至「谱书设置」弹窗，其余细节由左侧版式预设统一接管。
 */
export const BookLayoutSettingsPanel: React.FC<
  BookLayoutSettingsPanelProps
> = ({ book, onLayoutPatch }) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);

  return (
    <div
      data-testid="book-layout-minimal-settings"
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-card"
    >
      <div className="px-4 py-2.5 border-b border-border/70 shrink-0">
        <h3 className="text-[13px] font-semibold text-foreground">版式核心设置</h3>
        <p className="text-[12px] text-muted-foreground mt-0.5">
          装订方式、开本与尺寸请在「谱书设置」中调整；字体与鱼尾等随左侧预设自动配置
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5">
        {/* 2. 页码与堂号 */}
        <section className="rounded-xl border border-border/80 bg-background px-3.5 py-2">
          <div className="text-[12px] font-semibold text-muted-foreground pb-1.5 border-b border-border/50">
            页码与堂号
          </div>
          <SettingRow label="页码样式">
            <SegmentedChoice
              ariaLabel="页码样式"
              value={layout.pageNumberStyle}
              options={PAGE_NUMBER_OPTIONS.map((o) => ({
                value: o.value,
                label: o.label,
              }))}
              onChange={(v) =>
                onLayoutPatch({
                  pageNumberStyle: v as BookLayoutConfig['pageNumberStyle'],
                })
              }
            />
          </SettingRow>
          <SettingRow label="显示堂号">
            <SegmentedChoice
              ariaLabel="显示堂号"
              value={layout.showHallName ? 'show' : 'hide'}
              options={[
                { value: 'show', label: '显示' },
                { value: 'hide', label: '不显示' },
              ]}
              onChange={(v) => onLayoutPatch({ showHallName: v === 'show' })}
            />
          </SettingRow>
        </section>

        {/* 3. 谱系结构 */}
        <section className="rounded-xl border border-border/80 bg-background px-3.5 py-2">
          <div className="text-[12px] font-semibold text-muted-foreground pb-1.5 border-b border-border/50">
            谱系结构
          </div>
          <SettingRow label="谱系图每页世数">
            <FormSelect
              size="sm"
              value={String(resolved.lineageTreeGenerations)}
              onValueChange={(v) =>
                onLayoutPatch({ lineageTreeGenerations: Number(v) })
              }
              className="w-[112px] bg-card"
              options={GENERATION_OPTIONS}
            />
          </SettingRow>
          <SettingRow label="显示检索表">
            <SegmentedChoice
              ariaLabel="显示检索表"
              value={resolved.showIndexTable ? 'show' : 'hide'}
              options={[
                { value: 'show', label: '显示' },
                { value: 'hide', label: '不显示' },
              ]}
              onChange={(v) => onLayoutPatch({ showIndexTable: v === 'show' })}
            />
          </SettingRow>
          <SettingRow label="显示照片">
            <FormSelect
              size="sm"
              value={resolved.photoDisplayMode}
              onValueChange={(v) =>
                onLayoutPatch({
                  photoDisplayMode: v as BookPhotoDisplayMode,
                })
              }
              className="w-[176px] bg-card"
              options={[...PHOTO_DISPLAY_OPTIONS]}
            />
          </SettingRow>
        </section>
      </div>
    </div>
  );
};
