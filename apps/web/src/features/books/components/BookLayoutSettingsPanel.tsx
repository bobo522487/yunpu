import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type {
  BookBirthDateFormat,
  BookDeathDateFormat,
  BookPhotoDisplayMode,
  BookPunctuationStyle,
} from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import { countEnabledTemplateItems } from '../../lineage/domain/biographyTemplate';
import {
  BIRTH_DATE_FORMAT_OPTIONS,
  DEATH_DATE_FORMAT_OPTIONS,
  PAGE_NUMBER_OPTIONS,
  PHOTO_DISPLAY_OPTIONS,
  PUNCTUATION_OPTIONS,
  resolveBookLayoutOptions,
} from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BiographyTemplateModal } from './BiographyTemplateModal';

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

const HORIZONTAL_GENERATION_OPTIONS = [
  { value: '7', label: '横七世' },
  { value: '9', label: '横九世' },
  { value: '10', label: '横十世' },
] as const;

const HEADER_STYLE_CHOICES = [
  { value: 'none', label: '无边框' },
  { value: 'style_1', label: '古典一' },
] as const;

/**
 * 第二步「设置版式」右侧核心参数面板（ADR-0109 / ADR-0114 / ADR-0115）：
 * 支持按选中版式自定义谱眉样式、世系图世系数、页码、堂号、检索表、照片与传记模板（行传内容与顺序）。
 */
export const BookLayoutSettingsPanel: React.FC<
  BookLayoutSettingsPanelProps
> = ({ book, onLayoutPatch }) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const [bioModalOpen, setBioModalOpen] = useState(false);

  const currentHeaderChoice =
    resolved.headerStyle === 'style_3' || layout.borderStyle === 'none'
      ? 'none'
      : 'style_1';

  const enabledMemberCount = countEnabledTemplateItems(
    resolved.biographyTemplate.member,
  );
  const totalMemberCount = resolved.biographyTemplate.member.length;

  return (
    <div
      data-testid="book-layout-minimal-settings"
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-card"
    >
      <div className="px-4 py-2.5 border-b border-border/70 shrink-0">
        <h3 className="text-[13px] font-semibold text-foreground">版式核心设置</h3>
        <p className="text-[12px] text-muted-foreground mt-0.5">
          装订方式、开本与尺寸请在「谱书设置」中调整；选中左侧版式后可按需微调谱眉、谱系图与传记格式
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5">
        {/* 1. 谱眉与页码 */}
        <section className="rounded-xl border border-border/80 bg-background px-3.5 py-2">
          <div className="text-[12px] font-semibold text-muted-foreground pb-1.5 border-b border-border/50">
            谱眉与页码
          </div>
          <SettingRow label="谱眉样式">
            <SegmentedChoice
              ariaLabel="谱眉样式"
              value={currentHeaderChoice}
              options={HEADER_STYLE_CHOICES}
              onChange={(v) => {
                if (v === 'none') {
                  onLayoutPatch({
                    headerStyle: 'style_3',
                    borderStyle: 'none',
                    fishtailStyle: 'none',
                  });
                } else {
                  onLayoutPatch({
                    headerStyle: 'style_1',
                    borderStyle: 'double',
                    fishtailStyle: 'black',
                  });
                }
              }}
            />
          </SettingRow>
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

        {/* 2. 谱系结构 */}
        <section className="rounded-xl border border-border/80 bg-background px-3.5 py-2">
          <div className="text-[12px] font-semibold text-muted-foreground pb-1.5 border-b border-border/50">
            谱系结构
          </div>
          <SettingRow label="谱系图世次数">
            <SegmentedChoice
              ariaLabel="谱系图世次数"
              value={String(resolved.lineageTreeGenerations)}
              options={HORIZONTAL_GENERATION_OPTIONS}
              onChange={(v) =>
                onLayoutPatch({
                  lineageTreeGenerations: Number(v),
                  lineageTreeStyle: 'horizontal',
                })
              }
            />
          </SettingRow>
          <SettingRow label="吊线图显示配偶">
            <SegmentedChoice
              ariaLabel="吊线图显示配偶"
              value={resolved.showTreeSpouse ? 'show' : 'hide'}
              options={[
                { value: 'show', label: '显示' },
                { value: 'hide', label: '不显示' },
              ]}
              onChange={(v) => onLayoutPatch({ showTreeSpouse: v === 'show' })}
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

        {/* 3. 传记格式（行传内容与顺序） */}
        <section className="rounded-xl border border-border/80 bg-background px-3.5 py-2">
          <div className="text-[12px] font-semibold text-muted-foreground pb-1.5 border-b border-border/50">
            传记格式（行传内容与顺序）
          </div>
          <SettingRow label="显示传记">
            <SegmentedChoice
              ariaLabel="显示传记"
              value={resolved.showBiography ? 'show' : 'hide'}
              options={[
                { value: 'show', label: '显示' },
                { value: 'hide', label: '不显示' },
              ]}
              onChange={(v) => onLayoutPatch({ showBiography: v === 'show' })}
            />
          </SettingRow>
          {resolved.showBiography && (
            <>
              <SettingRow label="传记标点">
                <FormSelect
                  size="sm"
                  value={resolved.biographyPunctuation}
                  onValueChange={(v) =>
                    onLayoutPatch({
                      biographyPunctuation: v as BookPunctuationStyle,
                    })
                  }
                  className="w-[152px] bg-card"
                  options={[...PUNCTUATION_OPTIONS]}
                />
              </SettingRow>
              <SettingRow label="出生日期格式">
                <FormSelect
                  size="sm"
                  value={resolved.birthDateFormat}
                  onValueChange={(v) =>
                    onLayoutPatch({
                      birthDateFormat: v as BookBirthDateFormat,
                    })
                  }
                  className="w-[152px] bg-card"
                  options={BIRTH_DATE_FORMAT_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.label,
                  }))}
                />
              </SettingRow>
              <SettingRow label="去世日期格式">
                <FormSelect
                  size="sm"
                  value={resolved.deathDateFormat}
                  onValueChange={(v) =>
                    onLayoutPatch({
                      deathDateFormat: v as BookDeathDateFormat,
                    })
                  }
                  className="w-[152px] bg-card"
                  options={DEATH_DATE_FORMAT_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.label,
                  }))}
                />
              </SettingRow>
              <SettingRow
                label="手工传记策略"
                hint="默认保留族人档案里人工编辑过的传记；选「统一模板」时全书均按本模板生成"
              >
                <SegmentedChoice
                  ariaLabel="手工传记策略"
                  value={
                    resolved.biographyTemplate.overrideManualBiography
                      ? 'override'
                      : 'keep'
                  }
                  options={[
                    { value: 'keep', label: '保留手工' },
                    { value: 'override', label: '统一模板' },
                  ]}
                  onChange={(v) =>
                    onLayoutPatch({
                      biographyTemplate: {
                        ...resolved.biographyTemplate,
                        overrideManualBiography: v === 'override',
                      },
                    })
                  }
                />
              </SettingRow>
              <div className="pt-2.5 pb-1">
                <button
                  type="button"
                  data-testid="open-biography-template-modal"
                  onClick={() => setBioModalOpen(true)}
                  className="w-full h-9 px-3 rounded-lg border border-primary/35 bg-primary/[0.05] hover:bg-primary/[0.1] text-primary text-[12.5px] font-medium transition-colors cursor-pointer flex items-center justify-between gap-2"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <SlidersHorizontal size={13} />
                    <span>自定义内容与顺序…</span>
                  </span>
                  <span className="text-[12px] text-primary/80 tabular-nums">
                    已启用 {enabledMemberCount}/{totalMemberCount} 项
                    {resolved.biographyTemplate.customized ? ' · 已定制' : ''}
                  </span>
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {bioModalOpen && (
        <BiographyTemplateModal
          open={bioModalOpen}
          onClose={() => setBioModalOpen(false)}
          lineageStyle={layout.lineageStyle}
          initialTemplate={resolved.biographyTemplate}
          biographyPunctuation={resolved.biographyPunctuation}
          childrenPunctuation={resolved.childrenPunctuation}
          birthDateFormat={resolved.birthDateFormat}
          deathDateFormat={resolved.deathDateFormat}
          onSave={(nextTemplate) =>
            onLayoutPatch({ biographyTemplate: nextTemplate })
          }
        />
      )}
    </div>
  );
};
