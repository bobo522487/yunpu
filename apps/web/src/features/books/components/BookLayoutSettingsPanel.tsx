import React, { useState } from 'react';
import {
  BookText,
  GitFork,
  PanelTop,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BookLineageTreeVariant,
  BookPhotoDisplayMode,
  BookWritingDirection,
} from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import { countEnabledTemplateItems } from '../../lineage/domain/biographyTemplate';
import {
  getLineageTreeVariantSpec,
  LINEAGE_TREE_VARIANT_MATRIX,
  PAGE_NUMBER_OPTIONS,
  PHOTO_DISPLAY_OPTIONS,
  resolveBookLayoutOptions,
  resolveGenerationsForTreeStyle,
} from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BiographyTemplateModal } from './BiographyTemplateModal';

export type LayoutSettingsTab = 'header' | 'lineage' | 'biography';

export interface BookLayoutSettingsPanelProps {
  book: BookRecord;
  activeTab: LayoutSettingsTab;
  onTabChange: (tab: LayoutSettingsTab) => void;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
}

const SegmentedChoice: React.FC<{
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (next: string) => void;
  ariaLabel: string;
  testId?: string;
}> = ({ value, options, onChange, ariaLabel, testId }) => (
  <div
    role="radiogroup"
    aria-label={ariaLabel}
    data-testid={testId}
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
  stacked?: boolean;
  children: React.ReactNode;
}> = ({ label, hint, stacked = false, children }) => (
  <div className="flex flex-col gap-1.5 py-3 border-b border-border/50 last:border-b-0">
    {stacked ? (
      <>
        <div className="text-[13px] font-medium text-foreground">{label}</div>
        <div>{children}</div>
      </>
    ) : (
      <div className="flex items-center justify-between gap-2">
        <div className="text-[13px] font-medium text-foreground">{label}</div>
        <div className="shrink-0">{children}</div>
      </div>
    )}
    {hint && (
      <div className="text-[12px] text-muted-foreground leading-relaxed">
        {hint}
      </div>
    )}
  </div>
);

const GEN_NUM_LABELS: Record<number, string> = {
  5: '五世',
  6: '六世',
  7: '七世',
  8: '八世',
};

const HEADER_STYLE_CARDS = [
  {
    value: 'style_1',
    label: '古典一',
    desc: '双边黑鱼尾版心',
  },
  {
    value: 'style_2',
    label: '古典二',
    desc: '双边白鱼尾版心',
  },
  {
    value: 'style_3',
    label: '现代单线',
    desc: '顶栏单线页眉',
  },
  {
    value: 'none',
    label: '无边框',
    desc: '极简无框留白',
  },
] as const;

const DETAIL_TABS: ReadonlyArray<{
  id: LayoutSettingsTab;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
}> = [
  { id: 'header', label: '谱眉', icon: PanelTop },
  { id: 'lineage', label: '谱系', icon: GitFork },
  { id: 'biography', label: '行传', icon: BookText },
];

/**
 * 第二步「版式设置」中栏详细设置面板（ADR-0124）：
 * 按「谱眉 / 谱系 / 行传」三段 Tab 组织，控件变更 0ms 驱动右侧实时效果预览。
 */
export const BookLayoutSettingsPanel: React.FC<
  BookLayoutSettingsPanelProps
> = ({ book, activeTab, onTabChange, onLayoutPatch }) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const [bioModalOpen, setBioModalOpen] = useState(false);

  const currentHeaderChoice =
    layout.borderStyle === 'none'
      ? 'none'
      : resolved.headerStyle === 'style_2'
        ? 'style_2'
        : resolved.headerStyle === 'style_3'
          ? 'style_3'
          : 'style_1';

  const currentDirection: BookWritingDirection = resolved.lineageTreeStyle;
  const currentVariant: BookLineageTreeVariant = resolved.lineageTreeVariant;
  const variantList = LINEAGE_TREE_VARIANT_MATRIX[currentDirection];
  const currentVariantSpec = getLineageTreeVariantSpec(
    currentDirection,
    currentVariant,
  );
  const effectiveGenerations = resolveGenerationsForTreeStyle(
    currentDirection,
    currentVariant,
    resolved.lineageTreeGenerations,
  );

  const enabledMemberCount = countEnabledTemplateItems(
    resolved.biographyTemplate.member,
  );
  const totalMemberCount = resolved.biographyTemplate.member.length;

  const handleDirectionChange = (nextDir: BookWritingDirection) => {
    const nextGenerations = resolveGenerationsForTreeStyle(
      nextDir,
      currentVariant,
      resolved.lineageTreeGenerations,
    );
    onLayoutPatch({
      lineageTreeStyle: nextDir,
      lineageTreeVariant: currentVariant,
      lineageTreeGenerations: nextGenerations,
    });
  };

  const handleVariantChange = (nextVariant: BookLineageTreeVariant) => {
    const nextGenerations = resolveGenerationsForTreeStyle(
      currentDirection,
      nextVariant,
      resolved.lineageTreeGenerations,
    );
    onLayoutPatch({
      lineageTreeVariant: nextVariant,
      lineageTreeGenerations: nextGenerations,
    });
  };

  const handleHeaderChoice = (
    v: (typeof HEADER_STYLE_CARDS)[number]['value'],
  ) => {
    if (v === 'none') {
      onLayoutPatch({
        headerStyle: 'style_3',
        borderStyle: 'none',
        fishtailStyle: 'none',
      });
    } else if (v === 'style_2') {
      onLayoutPatch({
        headerStyle: 'style_2',
        borderStyle: 'double',
        fishtailStyle: 'white',
      });
    } else if (v === 'style_3') {
      onLayoutPatch({
        headerStyle: 'style_3',
        borderStyle: 'single',
        fishtailStyle: 'none',
      });
    } else {
      onLayoutPatch({
        headerStyle: 'style_1',
        borderStyle: 'double',
        fishtailStyle: 'black',
      });
    }
  };

  return (
    <div
      data-testid="book-layout-minimal-settings"
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-card"
    >
      <div className="px-4 pt-3 pb-2.5 border-b border-border/70 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-foreground">
            版式详细设置
          </h3>
          <span className="text-[11px] text-muted-foreground">
            修改即刻同步右侧预览
          </span>
        </div>

        {/* 顶部三段 Tab：谱眉 | 谱系 | 行传 */}
        <div
          role="tablist"
          aria-label="版式详细设置分类"
          className="mt-2.5 grid grid-cols-3 gap-1 p-1 rounded-xl border border-border/80 bg-[var(--surface-subtle)]"
        >
          {DETAIL_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`layout-detail-tab-${tab.id}`}
                onClick={() => onTabChange(tab.id)}
                className={`yp-touch-target h-8 px-2 rounded-lg text-[12.5px] font-medium transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? 'bg-card text-primary shadow-xs border border-primary/25'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon size={13} className="shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
        {/* 1. 谱眉 */}
        {activeTab === 'header' && (
          <section
            role="tabpanel"
            aria-label="谱眉设置"
            data-testid="layout-panel-header"
            className="rounded-xl border border-border/80 bg-background px-3.5 py-1"
          >
            <SettingRow label="谱眉样式" stacked>
              <div
                role="radiogroup"
                aria-label="谱眉样式"
                className="grid grid-cols-2 gap-2 pt-0.5"
              >
                {HEADER_STYLE_CARDS.map((card) => {
                  const active = currentHeaderChoice === card.value;
                  return (
                    <button
                      key={card.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleHeaderChoice(card.value)}
                      className={`yp-touch-target text-left px-2.5 py-2 rounded-lg border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active
                          ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/15'
                          : 'border-border/80 bg-card hover:border-primary/40'
                      }`}
                    >
                      <div className="text-[12.5px] font-semibold text-foreground">
                        {card.label}
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        {card.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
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
        )}

        {/* 2. 谱系 */}
        {activeTab === 'lineage' && (
          <section
            role="tabpanel"
            aria-label="谱系设置"
            data-testid="layout-panel-lineage"
            className="rounded-xl border border-border/80 bg-background px-3.5 py-1"
          >
            <SettingRow
              label="谱系图样式"
              stacked
              hint={currentVariantSpec.desc}
            >
              <div className="flex items-center gap-2 pt-0.5">
                <SegmentedChoice
                  ariaLabel="谱系图方向"
                  testId="lineage-tree-direction-group"
                  value={currentDirection}
                  options={[
                    { value: 'vertical', label: '竖排' },
                    { value: 'horizontal', label: '横排' },
                  ]}
                  onChange={(v) =>
                    handleDirectionChange(v as BookWritingDirection)
                  }
                />
                <div
                  className="flex-1 min-w-0"
                  data-testid="lineage-tree-variant-select"
                >
                  <FormSelect
                    size="sm"
                    value={currentVariant}
                    onValueChange={(v) =>
                      handleVariantChange(v as BookLineageTreeVariant)
                    }
                    className="w-full bg-card"
                    options={variantList.map((item) => ({
                      value: item.value,
                      label: item.label,
                    }))}
                  />
                </div>
              </div>
            </SettingRow>

            <SettingRow
              label="谱系图世数"
              hint={`当前「${currentDirection === 'vertical' ? '竖排' : '横排'} · ${currentVariantSpec.shortLabel}」支持 ${currentVariantSpec.allowedGenerations.map((g) => GEN_NUM_LABELS[g] ?? `${g}世`).join(' / ')}`}
            >
              <SegmentedChoice
                ariaLabel="谱系图世数"
                testId="lineage-tree-generations-group"
                value={String(effectiveGenerations)}
                options={currentVariantSpec.allowedGenerations.map((g) => ({
                  value: String(g),
                  label: GEN_NUM_LABELS[g] ?? `${g}世`,
                }))}
                onChange={(v) =>
                  onLayoutPatch({
                    lineageTreeGenerations: Number(v),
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
        )}

        {/* 3. 行传 */}
        {activeTab === 'biography' && (
          <section
            role="tabpanel"
            aria-label="行传设置"
            data-testid="layout-panel-biography"
            className="rounded-xl border border-border/80 bg-background px-3.5 py-1"
          >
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
                <div className="py-3">
                  <button
                    type="button"
                    data-testid="open-biography-template-modal"
                    onClick={() => setBioModalOpen(true)}
                    className="w-full h-10 px-3 rounded-lg border border-primary/35 bg-primary/[0.05] hover:bg-primary/[0.1] text-primary text-[12.5px] font-medium transition-colors cursor-pointer flex items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal size={13} />
                      <span>行传设置（顺序、前后缀与排版）…</span>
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
        )}
      </div>

      {bioModalOpen && (
        <BiographyTemplateModal
          open={bioModalOpen}
          onClose={() => setBioModalOpen(false)}
          lineageStyle={layout.lineageStyle}
          initialTemplate={resolved.biographyTemplate}
          childrenPunctuation={resolved.childrenPunctuation}
          onSave={(nextTemplate) =>
            onLayoutPatch({ biographyTemplate: nextTemplate })
          }
        />
      )}
    </div>
  );
};
