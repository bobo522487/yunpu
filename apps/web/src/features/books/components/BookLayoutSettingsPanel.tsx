import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import type {
  BookBorderStyle,
  BookGenerationTitleBorderStyle,
  BookLineageTreeVariant,
  BookChildrenOrderPolicy,
  BookLineageEntryOrder,
  BookPhotoDisplayMode,
  BookScriptConversion,
  BookWritingDirection,
} from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import { countEnabledTemplateItems } from '../../lineage/domain/biographyTemplate';
import {
  GENERATION_TITLE_BORDER_STYLE_OPTIONS,
  getLineageTreeVariantSpec,
  INDEX_COLUMN_OPTIONS,
  LINEAGE_TREE_VARIANT_MATRIX,
  PAGE_BORDER_STYLE_OPTIONS,
  PAGE_NUMBER_OPTIONS,
  CHILDREN_ORDER_POLICY_OPTIONS,
  LINEAGE_ENTRY_ORDER_OPTIONS,
  PHOTO_DISPLAY_OPTIONS,
  resolveBookLayoutOptions,
  resolveGenerationsForTreeStyle,
  SCRIPT_CONVERSION_OPTIONS,
} from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BiographyTemplateModal } from './BiographyTemplateModal';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';

export type LayoutSettingsTab =
  | 'general'
  | 'header'
  | 'index'
  | 'lineage'
  | 'biography';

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
  disabled?: boolean;
}> = ({ value, options, onChange, ariaLabel, testId, disabled = false }) => (
  <div
    role="radiogroup"
    aria-label={ariaLabel}
    data-testid={testId}
    className={`inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg border border-border bg-[var(--surface-subtle)] ${
      disabled ? 'opacity-50 pointer-events-none' : ''
    }`}
  >
    {options.map((opt) => {
      const active = opt.value === value;
      return (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={active}
          disabled={disabled}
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

/**
 * 世数标题边框样式可视化下拉选择器（ADR-0125）：
 * 下拉面板直接渲染「样式一 ~ 样式八 + 无边框」9 套真实纹样边框预览条。
 */
const GenerationBorderStylePicker: React.FC<{
  value: BookGenerationTitleBorderStyle;
  onChange: (next: BookGenerationTitleBorderStyle) => void;
}> = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const currentOpt =
    GENERATION_TITLE_BORDER_STYLE_OPTIONS.find((o) => o.value === value) ??
    GENERATION_TITLE_BORDER_STYLE_OPTIONS[0]!;

  return (
    <div
      ref={rootRef}
      className="relative w-full"
      data-testid="generation-title-border-picker"
    >
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="世数标题边框样式"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-card hover:border-primary/45 transition-colors flex items-center justify-between gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex-1 min-w-0 max-w-[200px]">
          <GenerationTitlePlaque
            styleId={currentOpt.value}
            label={currentOpt.label}
            orientation="horizontal"
            size="picker"
          />
        </div>
        <ChevronDown
          size={15}
          className={`shrink-0 text-muted-foreground transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="选择世数标题边框样式"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[320px] overflow-y-auto rounded-xl border border-border bg-card shadow-lg p-1.5 space-y-1"
        >
          {GENERATION_TITLE_BORDER_STYLE_OPTIONS.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                data-testid={`gen-border-opt-${opt.value}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-2 py-1 rounded-lg transition-colors cursor-pointer flex items-center justify-center ${
                  active
                    ? 'bg-primary/[0.08] ring-1 ring-primary/35'
                    : 'hover:bg-accent/60'
                }`}
              >
                <GenerationTitlePlaque
                  styleId={opt.value}
                  label={opt.label}
                  orientation="horizontal"
                  size="picker"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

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
    desc: '黑鱼尾竖排版心',
  },
  {
    value: 'style_2',
    label: '古典二',
    desc: '上下双黑鱼尾版心',
  },
  {
    value: 'classical_3',
    label: '古典三',
    desc: '方框书名堂号斜切版心',
  },
  {
    value: 'tongzi',
    label: '筒子页',
    desc: '外书口对折半版心',
  },
  {
    value: 'tongzi_center',
    label: '筒子页-居中',
    desc: '双页中缝合页版心',
  },
  {
    value: 'style_3',
    label: '现代单线',
    desc: '顶栏单线页眉',
  },
  {
    value: 'none',
    label: '无样式',
    desc: '无页眉页码版心',
  },
] as const;

const DETAIL_TABS: ReadonlyArray<{
  id: LayoutSettingsTab;
  label: string;
}> = [
  { id: 'general', label: '通用' },
  { id: 'header', label: '页眉' },
  { id: 'index', label: '检索表' },
  { id: 'lineage', label: '吊线图' },
  { id: 'biography', label: '谱系表' },
];

/**
 * 第二步「版式设置」中栏详细设置面板（ADR-0124 / ADR-0125 / ADR-0126）：
 * 按「通用 / 页眉 / 检索表 / 吊线图 / 谱系表」5 段 Tab 组织，
 * 控件变更 0ms 驱动右侧双页谱书实时预览。
 */
export const BookLayoutSettingsPanel: React.FC<
  BookLayoutSettingsPanelProps
> = ({ book, activeTab, onTabChange, onLayoutPatch }) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const [bioModalOpen, setBioModalOpen] = useState(false);

  const currentHeaderChoice: (typeof HEADER_STYLE_CARDS)[number]['value'] =
    resolved.headerStyle === 'style_2' ||
    resolved.headerStyle === 'classical_3' ||
    resolved.headerStyle === 'tongzi' ||
    resolved.headerStyle === 'tongzi_center' ||
    resolved.headerStyle === 'style_3' ||
    resolved.headerStyle === 'none'
      ? resolved.headerStyle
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
  const currentGenBorderStyle: BookGenerationTitleBorderStyle =
    resolved.generationTitleBorderStyle ??
    (currentDirection === 'horizontal' && currentVariant === 'style_1'
      ? 'style_7'
      : 'style_1');

  const currentIndexCols =
    resolved.indexTableColumns === 3 ||
    resolved.indexTableColumns === 4 ||
    resolved.indexTableColumns === 5
      ? resolved.indexTableColumns
      : 4;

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
        headerStyle: 'none',
        fishtailStyle: 'none',
        borderStyle: 'none',
      });
    } else if (v === 'style_3') {
      onLayoutPatch({
        headerStyle: 'style_3',
        fishtailStyle: 'none',
      });
    } else {
      onLayoutPatch({
        headerStyle: v,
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
          <span className="text-[12px] text-muted-foreground">
            实时同步右侧双页
          </span>
        </div>

        {/* 顶部 5 段 Tab：通用 | 页眉 | 检索表 | 谱系 | 行传 */}
        <div
          role="tablist"
          aria-label="版式详细设置分类"
          className="mt-2.5 grid grid-cols-5 gap-1 p-1 rounded-xl border border-border/80 bg-[var(--surface-subtle)]"
        >
          {DETAIL_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`layout-detail-tab-${tab.id}`}
                onClick={() => onTabChange(tab.id)}
                className={`yp-touch-target h-8 px-1 rounded-lg text-[12px] font-medium transition-all cursor-pointer inline-flex items-center justify-center whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? 'bg-card text-primary shadow-xs border border-primary/25'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
        {/* 1. 通用 */}
        {activeTab === 'general' && (
          <section
            role="tabpanel"
            aria-label="通用设置"
            data-testid="layout-panel-general"
            className="rounded-xl border border-border/80 bg-background px-3.5 py-1"
          >
            <SettingRow
              label="简繁转换"
              hint="仅作用于成书预览、电子谱阅读与 PDF 导出，不修改原始族人数据"
            >
              <SegmentedChoice
                ariaLabel="简繁转换"
                testId="script-conversion-group"
                value={resolved.scriptConversion}
                options={SCRIPT_CONVERSION_OPTIONS}
                onChange={(v) =>
                  onLayoutPatch({
                    scriptConversion: v as BookScriptConversion,
                  })
                }
              />
            </SettingRow>

            <SettingRow
              label="世数标题样式 · 边框样式"
              stacked
              hint="统一控制吊线图世标与谱系行传世次标题的边框纹样"
            >
              <GenerationBorderStylePicker
                value={currentGenBorderStyle}
                onChange={(nextStyle) =>
                  onLayoutPatch({ generationTitleBorderStyle: nextStyle })
                }
              />
            </SettingRow>

            <SettingRow label="页面边框样式" stacked>
              <div
                role="radiogroup"
                aria-label="页面边框样式"
                data-testid="page-border-style-group"
                className="grid grid-cols-2 gap-2 pt-0.5"
              >
                {PAGE_BORDER_STYLE_OPTIONS.map((opt) => {
                  const active = layout.borderStyle === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        onLayoutPatch({
                          borderStyle: opt.value as BookBorderStyle,
                        })
                      }
                      className={`yp-touch-target text-left px-2.5 py-2 rounded-lg border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active
                          ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/15'
                          : 'border-border/80 bg-card hover:border-primary/40'
                      }`}
                    >
                      <div className="text-[12.5px] font-semibold text-foreground">
                        {opt.label}
                      </div>
                      <div className="text-[12px] text-muted-foreground mt-0.5">
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </SettingRow>

            <SettingRow label="目录样式">
              <SegmentedChoice
                ariaLabel="目录样式"
                testId="toc-style-group"
                value={resolved.tocStyle}
                options={[
                  { value: 'horizontal', label: '横排' },
                  { value: 'vertical', label: '竖排' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({ tocStyle: v as BookWritingDirection })
                }
              />
            </SettingRow>

            <SettingRow label="页码样式">
              <SegmentedChoice
                ariaLabel="页码样式"
                testId="page-number-style-group"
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
          </section>
        )}

        {/* 2. 页眉 */}
        {activeTab === 'header' && (
          <section
            role="tabpanel"
            aria-label="页眉设置"
            data-testid="layout-panel-header"
            className="rounded-xl border border-border/80 bg-background px-3.5 py-1"
          >
            <SettingRow label="页眉样式" stacked>
              <div
                role="radiogroup"
                aria-label="页眉样式"
                data-testid="header-style-group"
                className="grid grid-cols-1 gap-2 pt-0.5"
              >
                {HEADER_STYLE_CARDS.map((card) => {
                  const active = currentHeaderChoice === card.value;
                  return (
                    <button
                      key={card.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`header-style-opt-${card.value}`}
                      onClick={() => handleHeaderChoice(card.value)}
                      className={`yp-touch-target text-left px-3 py-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active
                          ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/15'
                          : 'border-border/80 bg-card hover:border-primary/40'
                      }`}
                    >
                      <span className="text-[13px] font-semibold text-foreground">
                        {card.label}
                      </span>
                      <span className="text-[12px] text-muted-foreground">
                        {card.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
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

        {/* 3. 吊线图 */}
        {activeTab === 'lineage' && (
          <section
            role="tabpanel"
            aria-label="吊线图设置"
            data-testid="layout-panel-lineage"
            className="rounded-xl border border-border/80 bg-background px-3.5 py-1"
          >
            <SettingRow
              label="显示吊线图"
              hint="控制谱系预览与成书输出是否包含谱系吊线图"
            >
              <SegmentedChoice
                ariaLabel="显示吊线图"
                testId="show-diaoxian-group"
                value={resolved.showDiaoxian ? 'show' : 'hide'}
                options={[
                  { value: 'show', label: '显示' },
                  { value: 'hide', label: '不显示' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({ showDiaoxian: v === 'show' })
                }
              />
            </SettingRow>

            <SettingRow
              label="吊线图样式"
              stacked
              hint={currentVariantSpec.desc}
            >
              <div className="flex items-center gap-2 pt-0.5">
                <SegmentedChoice
                  ariaLabel="吊线图方向"
                  testId="lineage-tree-direction-group"
                  disabled={!resolved.showDiaoxian}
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
                    disabled={!resolved.showDiaoxian}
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
              label="吊线图世数"
              hint={`当前「${currentDirection === 'vertical' ? '竖排' : '横排'} · ${currentVariantSpec.shortLabel}」支持 ${currentVariantSpec.allowedGenerations.map((g) => GEN_NUM_LABELS[g] ?? `${g}世`).join(' / ')}`}
            >
              <SegmentedChoice
                ariaLabel="吊线图世数"
                testId="lineage-tree-generations-group"
                disabled={!resolved.showDiaoxian}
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
                disabled={!resolved.showDiaoxian}
                value={resolved.showTreeSpouse ? 'show' : 'hide'}
                options={[
                  { value: 'show', label: '显示' },
                  { value: 'hide', label: '不显示' },
                ]}
                onChange={(v) => onLayoutPatch({ showTreeSpouse: v === 'show' })}
              />
            </SettingRow>
          </section>
        )}

        {/* 4. 谱系表 */}
        {activeTab === 'biography' && (
          <section
            role="tabpanel"
            aria-label="谱系表设置"
            data-testid="layout-panel-biography"
            className="rounded-xl border border-border/80 bg-background px-3.5 py-1"
          >
            <SettingRow
              label="显示谱系表"
              hint="控制谱系预览与成书输出是否包含世次行传谱系表"
            >
              <SegmentedChoice
                ariaLabel="显示谱系表"
                testId="show-shixi-group"
                value={resolved.showShixi ? 'show' : 'hide'}
                options={[
                  { value: 'show', label: '显示' },
                  { value: 'hide', label: '不显示' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({ showShixi: v === 'show' })
                }
              />
            </SettingRow>
            {(resolved.showShixi ||
              resolved.showIndexTable ||
              resolved.showDiaoxian) && (
              <>
                <SettingRow label="行传排序">
                  <SegmentedChoice
                    ariaLabel="行传排序"
                    testId="lineage-entry-order-group"
                    value={resolved.lineageEntryOrder}
                    options={LINEAGE_ENTRY_ORDER_OPTIONS}
                    onChange={(v) =>
                      onLayoutPatch({
                        lineageEntryOrder: v as BookLineageEntryOrder,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow label="同父排行">
                  <SegmentedChoice
                    ariaLabel="同父排行"
                    testId="children-order-policy-group"
                    value={resolved.childrenOrderPolicy}
                    options={CHILDREN_ORDER_POLICY_OPTIONS}
                    onChange={(v) =>
                      onLayoutPatch({
                        childrenOrderPolicy: v as BookChildrenOrderPolicy,
                      })
                    }
                  />
                </SettingRow>
              </>
            )}
            {resolved.showShixi && (
              <>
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

        {/* 5. 检索表 */}
        {activeTab === 'index' && (
          <section
            role="tabpanel"
            aria-label="检索表设置"
            data-testid="layout-panel-index"
            className="rounded-xl border border-border/80 bg-background px-3.5 py-1"
          >
            <SettingRow
              label="显示检索表"
              hint="在谱系前生成按笔画/拼音或世次排列的族丁快速检索页"
            >
              <SegmentedChoice
                ariaLabel="显示检索表"
                testId="show-index-table-group"
                value={resolved.showIndexTable ? 'show' : 'hide'}
                options={[
                  { value: 'show', label: '显示' },
                  { value: 'hide', label: '不显示' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({ showIndexTable: v === 'show' })
                }
              />
            </SettingRow>

            <SettingRow label="检索表样式">
              <SegmentedChoice
                ariaLabel="检索表样式"
                testId="index-table-style-group"
                disabled={!resolved.showIndexTable}
                value={resolved.indexTableStyle}
                options={[
                  { value: 'vertical', label: '竖排' },
                  { value: 'horizontal', label: '横排' },
                ]}
                onChange={(v) =>
                  onLayoutPatch({
                    indexTableStyle: v as BookWritingDirection,
                  })
                }
              />
            </SettingRow>

            <SettingRow label="显示列数">
              <SegmentedChoice
                ariaLabel="检索表显示列数"
                testId="index-table-columns-group"
                disabled={!resolved.showIndexTable}
                value={String(currentIndexCols)}
                options={INDEX_COLUMN_OPTIONS.map((o) => ({
                  value: String(o.value),
                  label: o.label,
                }))}
                onChange={(v) =>
                  onLayoutPatch({
                    indexTableColumns: Number(v) as 3 | 4 | 5,
                  })
                }
              />
            </SettingRow>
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
