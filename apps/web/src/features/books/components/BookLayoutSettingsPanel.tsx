import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  resolveBookProseTypography,
  type BookBindingStyle,
  type BookBorderStyle,
  type BookFontFamily,
  type BookGenerationTitleBorderStyle,
  type BookLineageTreeVariant,
  type BookChildrenOrderPolicy,
  type BookLineageEntryOrder,
  type BookOpenDirection,
  type BookPaperSize,
  type BookPhotoDisplayMode,
  type BookProseTypography,
  type BookScriptConversion,
  type BookWritingDirection,
} from '@yunpu/shared';
import { FormSelect } from '@/components/ui/form-select';
import { Switch } from '@/components/ui/switch';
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

export type LayoutSettingsTab = 'general' | 'header' | 'lineage' | 'biography';

export interface BookLayoutSettingsPanelProps {
  book: BookRecord;
  activeTab: LayoutSettingsTab;
  onTabChange: (tab: LayoutSettingsTab) => void;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  /** 嵌入统一设置页时隐藏外层冗余标题条，由父卡片承载 */
  embedded?: boolean;
  /** 操作检索表子分组时通知外部将预览切换至「目录 · 检索」对页 */
  onIndexInteract?: () => void;
  disabled?: boolean;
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
    className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-border/80 bg-[var(--surface-subtle)] ${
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
          className={`yp-touch-target h-7 px-2 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            active
              ? 'bg-card text-primary shadow-2xs border border-primary/25'
              : 'text-muted-foreground hover:text-foreground border border-transparent'
          }`}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
);

/** 小程序式单行设置项：左标签 + 右控件，42px 紧凑行高 */
const CellRow: React.FC<{
  label: string;
  htmlFor?: string;
  disabled?: boolean;
  children: React.ReactNode;
}> = ({ label, htmlFor, disabled = false, children }) => (
  <div
    className={`min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3 ${
      disabled ? 'opacity-55' : ''
    }`}
  >
    {htmlFor ? (
      <label
        htmlFor={htmlFor}
        className="text-[13px] font-normal text-foreground shrink-0 cursor-pointer select-none"
      >
        {label}
      </label>
    ) : (
      <span className="text-[13px] font-normal text-foreground shrink-0 select-none">
        {label}
      </span>
    )}
    <div className="min-w-0 flex items-center justify-end">{children}</div>
  </div>
);

/**
 * 世数标题边框样式单行可视化下拉选择器（ADR-0125 / ADR-0157）：
 * 紧凑触发条右对齐嵌入单行表单，展开后展示 9 套真实纹样预览。
 */
const GenerationBorderStylePicker: React.FC<{
  value: BookGenerationTitleBorderStyle;
  onChange: (next: BookGenerationTitleBorderStyle) => void;
  disabled?: boolean;
}> = ({ value, onChange, disabled = false }) => {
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
      className="relative w-[196px]"
      data-testid="generation-title-border-picker"
    >
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="世数标题边框样式"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full h-8 px-2 rounded-md border border-border bg-background hover:border-primary/45 transition-colors flex items-center justify-between gap-1.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex-1 min-w-0 max-w-[152px]">
          <GenerationTitlePlaque
            styleId={currentOpt.value}
            label={currentOpt.label}
            orientation="horizontal"
            size="picker"
          />
        </div>
        <ChevronDown
          size={14}
          className={`shrink-0 text-muted-foreground transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="选择世数标题边框样式"
          className="absolute right-0 top-[calc(100%+4px)] z-30 w-[228px] max-h-[300px] overflow-y-auto rounded-xl border border-border bg-card shadow-lg p-1.5 space-y-1"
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

export const HEADER_STYLE_OPTIONS = [
  { value: 'style_1', label: '古典一 · 黑鱼尾版心' },
  { value: 'style_2', label: '古典二 · 双黑鱼尾版心' },
  { value: 'classical_3', label: '古典三 · 方框斜切版心' },
  { value: 'tongzi', label: '筒子页 · 外书口半版心' },
  { value: 'tongzi_center', label: '筒子页-居中 · 合页版心' },
  { value: 'style_3', label: '现代单线 · 顶栏页眉' },
  { value: 'none', label: '无样式 · 极简留白' },
] as const;

const BINDING_STYLE_OPTIONS: ReadonlyArray<{
  value: BookBindingStyle;
  label: string;
}> = [
  { value: 'thread', label: '线装' },
  { value: 'hardcover', label: '精装' },
];

const OPEN_DIRECTION_OPTIONS: ReadonlyArray<{
  value: BookOpenDirection;
  label: string;
}> = [
  { value: 'right', label: '右翻' },
  { value: 'left', label: '左翻' },
];

const PAPER_SIZE_OPTIONS: ReadonlyArray<{
  value: BookPaperSize;
  label: string;
}> = [
  { value: 'thread_185x290', label: '标准线装 (185×290mm)' },
  { value: 'd16_210x285', label: '大度16开 (210×285mm)' },
  { value: 'k16_185x260', label: '正度16开 (185×260mm)' },
];

const PROSE_FONT_FAMILY_OPTIONS: ReadonlyArray<{
  value: BookFontFamily;
  label: string;
}> = [
  { value: 'song', label: '思源宋体' },
  { value: 'hei', label: '思源黑体' },
  { value: 'zhaohua', label: '朝华标题体' },
  { value: 'kinghwa', label: '京华老宋体' },
  { value: 'kai', label: '霞鹜文楷' },
];

const CHINESE_FONT_SIZE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: '42', label: '初号' },
  { value: '36', label: '小初' },
  { value: '26', label: '一号' },
  { value: '24', label: '小一' },
  { value: '22', label: '二号' },
  { value: '18', label: '小二' },
  { value: '16', label: '三号' },
  { value: '15', label: '小三' },
  { value: '14', label: '四号' },
  { value: '12', label: '小四' },
  { value: '10.5', label: '五号' },
  { value: '9', label: '小五' },
];

const LINE_HEIGHT_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '1.2', label: '1.2' },
  { value: '1.35', label: '1.35' },
  { value: '1.5', label: '1.5' },
  { value: '1.75', label: '1.75' },
  { value: '2', label: '2.0' },
];

const PROSE_LEVEL_ROWS: ReadonlyArray<{
  key: 'body' | 'h1' | 'h2' | 'h3';
  label: string;
}> = [
  { key: 'body', label: '正文' },
  { key: 'h1', label: '标题 1' },
  { key: 'h2', label: '标题 2' },
  { key: 'h3', label: '标题 3' },
];

export const DETAIL_TABS: ReadonlyArray<{
  id: LayoutSettingsTab;
  label: string;
}> = [
  { id: 'general', label: '通用' },
  { id: 'header', label: '边框' },
  { id: 'lineage', label: '谱系图' },
  { id: 'biography', label: '谱系录' },
];

/**
 * 版式详细设置面板（ADR-0157 小程序单行表单重构）：
 * 按「通用 / 页眉 / 谱系图 / 谱系录（含检索表）」4 段 Tab 组织，
 * 全部收敛为单行表单 + Switch 开关，变更 0ms 驱动右侧统一实时范例。
 */
export const BookLayoutSettingsPanel: React.FC<
  BookLayoutSettingsPanelProps
> = ({
  book,
  activeTab,
  onTabChange,
  onLayoutPatch,
  embedded = false,
  onIndexInteract,
  disabled = false,
}) => {
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const proseTypo = resolveBookProseTypography(layout);
  const [bioModalOpen, setBioModalOpen] = useState(false);

  const patchProseTypography = (
    patch: Partial<BookProseTypography>,
    syncBodyFont?: BookFontFamily,
  ) => {
    const nextProse: BookProseTypography = {
      body: proseTypo.body,
      h1: proseTypo.h1,
      h2: proseTypo.h2,
      h3: proseTypo.h3,
      lineHeight: proseTypo.lineHeight,
      ...layout.proseTypography,
      ...patch,
    };
    onLayoutPatch({
      proseTypography: nextProse,
      ...(syncBodyFont ? { fontFamily: syncBodyFont } : {}),
    });
  };

  const currentHeaderChoice: (typeof HEADER_STYLE_OPTIONS)[number]['value'] =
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
    v: (typeof HEADER_STYLE_OPTIONS)[number]['value'],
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

  const tabBar = (
    <div
      role="tablist"
      aria-label="版式详细设置分类"
      className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[var(--surface-subtle)] border border-border/60"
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
            className={`yp-touch-target h-7 px-1 rounded-md text-[12px] font-medium transition-all cursor-pointer inline-flex items-center justify-center whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              active
                ? 'bg-card text-primary shadow-2xs border border-primary/25'
                : 'text-muted-foreground hover:text-foreground border border-transparent'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );

  const panelBody = (
    <div className="divide-y divide-border/55">
      {/* 1. 通用（装订、方向、尺寸、简繁、目录、正文/标题1-3字体字号、行距、起始页码） */}
      {activeTab === 'general' && (
        <section
          role="tabpanel"
          aria-label="通用设置"
          data-testid="layout-panel-general"
          className="divide-y divide-border/55"
        >
          <CellRow label="装订方式" disabled={disabled}>
            <SegmentedChoice
              ariaLabel="装订方式"
              testId="binding-style-group"
              disabled={disabled}
              value={layout.bindingStyle}
              options={BINDING_STYLE_OPTIONS}
              onChange={(v) =>
                onLayoutPatch({ bindingStyle: v as BookBindingStyle })
              }
            />
          </CellRow>

          <CellRow label="翻阅方向" disabled={disabled}>
            <SegmentedChoice
              ariaLabel="翻阅方向"
              testId="open-direction-group"
              disabled={disabled}
              value={resolved.openDirection}
              options={OPEN_DIRECTION_OPTIONS}
              onChange={(v) =>
                onLayoutPatch({ openDirection: v as BookOpenDirection })
              }
            />
          </CellRow>

          <CellRow label="纸张尺寸" disabled={disabled}>
            <div className="w-[196px]" data-testid="paper-size-group">
              <FormSelect
                size="sm"
                aria-label="纸张尺寸"
                disabled={disabled}
                value={layout.paperSize}
                onValueChange={(v) =>
                  onLayoutPatch({ paperSize: v as BookPaperSize })
                }
                className="w-full bg-background"
                options={PAPER_SIZE_OPTIONS.map((o) => ({
                  value: o.value,
                  label: o.label,
                }))}
              />
            </div>
          </CellRow>

          <CellRow label="简繁转换" disabled={disabled}>
            <SegmentedChoice
              ariaLabel="简繁转换"
              testId="script-conversion-group"
              disabled={disabled}
              value={resolved.scriptConversion}
              options={SCRIPT_CONVERSION_OPTIONS}
              onChange={(v) =>
                onLayoutPatch({
                  scriptConversion: v as BookScriptConversion,
                })
              }
            />
          </CellRow>

          <CellRow label="目录样式" disabled={disabled}>
            <SegmentedChoice
              ariaLabel="目录样式"
              testId="toc-style-group"
              disabled={disabled}
              value={resolved.tocStyle}
              options={[
                { value: 'horizontal', label: '横排' },
                { value: 'vertical', label: '竖排' },
              ]}
              onChange={(v) =>
                onLayoutPatch({ tocStyle: v as BookWritingDirection })
              }
            />
          </CellRow>

          {PROSE_LEVEL_ROWS.map((row) => {
            const spec = proseTypo[row.key];
            return (
              <CellRow key={row.key} label={row.label} disabled={disabled}>
                <div
                  className="flex items-center gap-1.5"
                  data-testid={`prose-typo-${row.key}`}
                >
                  <div className="w-[88px]">
                    <FormSelect
                      size="sm"
                      aria-label={`${row.label}字体`}
                      disabled={disabled}
                      value={spec.fontFamily === 'fangsong' ? 'song' : spec.fontFamily}
                      onValueChange={(v) => {
                        const nextFont = v as BookFontFamily;
                        patchProseTypography(
                          {
                            [row.key]: { ...spec, fontFamily: nextFont },
                          },
                          row.key === 'body' ? nextFont : undefined,
                        );
                      }}
                      className="w-full bg-background"
                      options={PROSE_FONT_FAMILY_OPTIONS.map((o) => ({
                        value: o.value,
                        label: o.label,
                      }))}
                    />
                  </div>
                  <div className="w-[84px]">
                    <FormSelect
                      size="sm"
                      aria-label={`${row.label}字号`}
                      disabled={disabled}
                      value={String(spec.fontSizePt)}
                      onValueChange={(v) => {
                        const nextPt = Number(v);
                        if (!Number.isFinite(nextPt)) return;
                        patchProseTypography({
                          [row.key]: { ...spec, fontSizePt: nextPt },
                        });
                      }}
                      className="w-full bg-background"
                      options={CHINESE_FONT_SIZE_OPTIONS.map((o) => ({
                        value: o.value,
                        label: o.label,
                      }))}
                    />
                  </div>
                </div>
              </CellRow>
            );
          })}

          <CellRow label="行距" disabled={disabled}>
            <div className="w-[104px]" data-testid="prose-line-height-group">
              <FormSelect
                size="sm"
                aria-label="行距"
                disabled={disabled}
                value={String(proseTypo.lineHeight)}
                onValueChange={(v) => {
                  const nextLh = Number(v);
                  if (!Number.isFinite(nextLh)) return;
                  patchProseTypography({ lineHeight: nextLh });
                }}
                className="w-full bg-background"
                options={LINE_HEIGHT_OPTIONS.map((o) => ({
                  value: o.value,
                  label: o.label,
                }))}
              />
            </div>
          </CellRow>

          <CellRow
            label="起始页码"
            htmlFor="layout-start-page-no"
            disabled={disabled}
          >
            <input
              id="layout-start-page-no"
              type="number"
              min={1}
              max={99999}
              step={1}
              disabled={disabled}
              data-testid="layout-start-page-no-input"
              value={layout.startPageNo ?? book.startPageNo ?? 1}
              onChange={(e) => {
                const raw = Number.parseInt(e.target.value, 10);
                if (Number.isInteger(raw) && raw >= 1 && raw <= 99999) {
                  onLayoutPatch({ startPageNo: raw });
                }
              }}
              className="h-7 w-[88px] rounded-md border border-border/80 bg-background px-2 text-right text-[13px] tabular-nums text-foreground outline-none focus:border-primary disabled:opacity-60"
            />
          </CellRow>
        </section>
      )}

      {/* 2. 边框（页眉样式 + 显示堂号 + 世数边框 + 页面边框 + 页码样式） */}
      {activeTab === 'header' && (
        <section
          role="tabpanel"
          aria-label="边框设置"
          data-testid="layout-panel-header"
          className="divide-y divide-border/55"
        >
          <CellRow label="页眉样式" disabled={disabled}>
            <div className="w-[196px]" data-testid="header-style-group">
              <FormSelect
                size="sm"
                aria-label="页眉样式"
                disabled={disabled}
                value={currentHeaderChoice}
                onValueChange={(v) =>
                  handleHeaderChoice(
                    v as (typeof HEADER_STYLE_OPTIONS)[number]['value'],
                  )
                }
                className="w-full bg-background"
                options={HEADER_STYLE_OPTIONS.map((o) => ({
                  value: o.value,
                  label: o.label,
                }))}
              />
            </div>
          </CellRow>

          <CellRow
            label="显示堂号"
            htmlFor="layout-show-hall-name"
            disabled={disabled}
          >
            <Switch
              id="layout-show-hall-name"
              aria-label="显示堂号"
              data-testid="header-show-hall-switch"
              disabled={disabled}
              checked={Boolean(layout.showHallName)}
              onCheckedChange={(checked) =>
                onLayoutPatch({ showHallName: checked })
              }
            />
          </CellRow>

          <CellRow label="世数边框" disabled={disabled}>
            <GenerationBorderStylePicker
              disabled={disabled}
              value={currentGenBorderStyle}
              onChange={(nextStyle) =>
                onLayoutPatch({ generationTitleBorderStyle: nextStyle })
              }
            />
          </CellRow>

          <CellRow label="页面边框" disabled={disabled}>
            <div
              className="w-[196px]"
              data-testid="page-border-style-group"
            >
              <FormSelect
                size="sm"
                aria-label="页面边框样式"
                disabled={disabled}
                value={layout.borderStyle}
                onValueChange={(v) =>
                  onLayoutPatch({ borderStyle: v as BookBorderStyle })
                }
                className="w-full bg-background"
                options={PAGE_BORDER_STYLE_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: `${opt.label} · ${opt.desc}`,
                }))}
              />
            </div>
          </CellRow>

          <CellRow label="页码样式" disabled={disabled}>
            <SegmentedChoice
              ariaLabel="页码样式"
              testId="page-number-style-group"
              disabled={disabled}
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
          </CellRow>
        </section>
      )}

      {/* 3. 谱系图（原吊线图） */}
      {activeTab === 'lineage' && (
        <section
          role="tabpanel"
          aria-label="谱系图设置"
          data-testid="layout-panel-lineage"
          className="divide-y divide-border/55"
        >
          <CellRow
            label="显示谱系图"
            htmlFor="layout-show-diaoxian"
            disabled={disabled}
          >
            <Switch
              id="layout-show-diaoxian"
              aria-label="显示谱系图"
              data-testid="show-diaoxian-group"
              disabled={disabled}
              checked={resolved.showDiaoxian}
              onCheckedChange={(checked) =>
                onLayoutPatch({ showDiaoxian: checked })
              }
            />
          </CellRow>

          <CellRow
            label="排布方向"
            disabled={disabled || !resolved.showDiaoxian}
          >
            <SegmentedChoice
              ariaLabel="谱系图方向"
              testId="lineage-tree-direction-group"
              disabled={disabled || !resolved.showDiaoxian}
              value={currentDirection}
              options={[
                { value: 'vertical', label: '竖排' },
                { value: 'horizontal', label: '横排' },
              ]}
              onChange={(v) => handleDirectionChange(v as BookWritingDirection)}
            />
          </CellRow>

          <CellRow
            label="图谱样式"
            disabled={disabled || !resolved.showDiaoxian}
          >
            <div
              className="w-[196px]"
              data-testid="lineage-tree-variant-select"
            >
              <FormSelect
                size="sm"
                aria-label="图谱样式"
                disabled={disabled || !resolved.showDiaoxian}
                value={currentVariant}
                onValueChange={(v) =>
                  handleVariantChange(v as BookLineageTreeVariant)
                }
                className="w-full bg-background"
                options={variantList.map((item) => ({
                  value: item.value,
                  label: item.label,
                }))}
              />
            </div>
          </CellRow>

          <CellRow
            label="每页世数"
            disabled={disabled || !resolved.showDiaoxian}
          >
            <SegmentedChoice
              ariaLabel="谱系图世数"
              testId="lineage-tree-generations-group"
              disabled={disabled || !resolved.showDiaoxian}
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
          </CellRow>

          <CellRow
            label="显示配偶"
            htmlFor="layout-show-tree-spouse"
            disabled={disabled || !resolved.showDiaoxian}
          >
            <Switch
              id="layout-show-tree-spouse"
              aria-label="谱系图显示配偶"
              disabled={disabled || !resolved.showDiaoxian}
              checked={resolved.showTreeSpouse}
              onCheckedChange={(checked) =>
                onLayoutPatch({ showTreeSpouse: checked })
              }
            />
          </CellRow>
        </section>
      )}

      {/* 4. 谱系录（原谱系表 + 检索表合并） */}
      {activeTab === 'biography' && (
        <section
          role="tabpanel"
          aria-label="谱系录设置"
          data-testid="layout-panel-biography"
          className="divide-y divide-border/55"
        >
          <CellRow
            label="显示谱系录"
            htmlFor="layout-show-shixi"
            disabled={disabled}
          >
            <Switch
              id="layout-show-shixi"
              aria-label="显示谱系录"
              data-testid="show-shixi-group"
              disabled={disabled}
              checked={resolved.showShixi}
              onCheckedChange={(checked) =>
                onLayoutPatch({ showShixi: checked })
              }
            />
          </CellRow>

          {(resolved.showShixi ||
            resolved.showIndexTable ||
            resolved.showDiaoxian) && (
            <>
              <CellRow label="行传排序" disabled={disabled}>
                <SegmentedChoice
                  ariaLabel="行传排序"
                  testId="lineage-entry-order-group"
                  disabled={disabled}
                  value={resolved.lineageEntryOrder}
                  options={LINEAGE_ENTRY_ORDER_OPTIONS}
                  onChange={(v) =>
                    onLayoutPatch({
                      lineageEntryOrder: v as BookLineageEntryOrder,
                    })
                  }
                />
              </CellRow>

              <CellRow label="同父排行" disabled={disabled}>
                <SegmentedChoice
                  ariaLabel="同父排行"
                  testId="children-order-policy-group"
                  disabled={disabled}
                  value={resolved.childrenOrderPolicy}
                  options={CHILDREN_ORDER_POLICY_OPTIONS}
                  onChange={(v) =>
                    onLayoutPatch({
                      childrenOrderPolicy: v as BookChildrenOrderPolicy,
                    })
                  }
                />
              </CellRow>
            </>
          )}

          {resolved.showShixi && (
            <>
              <CellRow label="显示照片" disabled={disabled}>
                <div className="w-[176px]">
                  <FormSelect
                    size="sm"
                    aria-label="显示照片"
                    disabled={disabled}
                    value={resolved.photoDisplayMode}
                    onValueChange={(v) =>
                      onLayoutPatch({
                        photoDisplayMode: v as BookPhotoDisplayMode,
                      })
                    }
                    className="w-full bg-background"
                    options={[...PHOTO_DISPLAY_OPTIONS]}
                  />
                </div>
              </CellRow>

              <CellRow label="手工传记" disabled={disabled}>
                <SegmentedChoice
                  ariaLabel="手工传记策略"
                  disabled={disabled}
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
              </CellRow>

              <button
                type="button"
                disabled={disabled}
                data-testid="open-biography-template-modal"
                onClick={() => setBioModalOpen(true)}
                className="w-full min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-accent/40 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="text-[13px] font-normal text-foreground">
                  行传模板
                </span>
                <span className="inline-flex items-center gap-1 text-[12px] text-primary tabular-nums">
                  <span>
                    已启用 {enabledMemberCount}/{totalMemberCount} 项
                    {resolved.biographyTemplate.customized ? ' · 已定制' : ''}
                  </span>
                  <ChevronRight size={14} className="text-muted-foreground" />
                </span>
              </button>
            </>
          )}

          {/* 检索表子分组（原独立检索表 Tab 归入谱系录） */}
          <div
            data-testid="layout-panel-index"
            onPointerDown={onIndexInteract}
            className="bg-card divide-y divide-border/55"
          >
            <div className="px-3.5 py-1.5 text-[12px] font-medium text-muted-foreground">
              检索表
            </div>

            <CellRow
              label="显示检索表"
              htmlFor="layout-show-index-table"
              disabled={disabled}
            >
              <Switch
                id="layout-show-index-table"
                aria-label="显示检索表"
                data-testid="show-index-table-group"
                disabled={disabled}
                checked={resolved.showIndexTable}
                onCheckedChange={(checked) => {
                  onIndexInteract?.();
                  onLayoutPatch({ showIndexTable: checked });
                }}
              />
            </CellRow>

            <CellRow
              label="检索表样式"
              disabled={disabled || !resolved.showIndexTable}
            >
              <SegmentedChoice
                ariaLabel="检索表样式"
                testId="index-table-style-group"
                disabled={disabled || !resolved.showIndexTable}
                value={resolved.indexTableStyle}
                options={[
                  { value: 'vertical', label: '竖排' },
                  { value: 'horizontal', label: '横排' },
                ]}
                onChange={(v) => {
                  onIndexInteract?.();
                  onLayoutPatch({
                    indexTableStyle: v as BookWritingDirection,
                  });
                }}
              />
            </CellRow>

            <CellRow
              label="显示列数"
              disabled={disabled || !resolved.showIndexTable}
            >
              <SegmentedChoice
                ariaLabel="检索表显示列数"
                testId="index-table-columns-group"
                disabled={disabled || !resolved.showIndexTable}
                value={String(currentIndexCols)}
                options={INDEX_COLUMN_OPTIONS.map((o) => ({
                  value: String(o.value),
                  label: o.label,
                }))}
                onChange={(v) => {
                  onIndexInteract?.();
                  onLayoutPatch({
                    indexTableColumns: Number(v) as 3 | 4 | 5,
                  });
                }}
              />
            </CellRow>
          </div>
        </section>
      )}
    </div>
  );

  return (
    <div
      data-testid="book-layout-minimal-settings"
      className={
        embedded
          ? 'flex flex-col bg-card'
          : 'flex-1 min-h-0 flex flex-col overflow-hidden bg-card'
      }
    >
      <div
        className={
          embedded
            ? 'px-3 pt-2.5 pb-2 border-b border-border/55 shrink-0'
            : 'px-3.5 pt-3 pb-2.5 border-b border-border/70 shrink-0'
        }
      >
        {!embedded && (
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-[13px] font-semibold text-foreground">
              版式详细设置
            </h3>
            <span className="text-[12px] text-muted-foreground">
              实时同步右侧双页
            </span>
          </div>
        )}
        {tabBar}
      </div>

      <div className={embedded ? '' : 'flex-1 min-h-0 overflow-y-auto'}>
        {panelBody}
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
