import React, { useEffect, useState } from 'react';
import {
  resolveBookProseTypography,
  type BookBindingStyle,
  type BookBorderStyle,
  type BookChartMemberScope,
  type BookChildrenOrderPolicy,
  type BookEulerChartMode,
  type BookFontFamily,
  type BookGenerationTitleBorderStyle,
  type BookLineageEntryOrder,
  type BookLineageLineColor,
  type BookLineagePersonPageRef,
  type BookLineageTreeVariant,
  type BookOpenDirection,
  type BookPaperSize,
  type BookPhotoDisplayMode,
  type BookProseTypography,
  type BookPunctuationStyle,
  type BookRegisterDirection,
  type BookRegisterStyle,
  type BookScriptConversion,
  type BookWritingDirection,
} from '@yunpu/shared';
import { countEnabledTemplateItems } from '../../lineage/domain/biographyTemplate';
import {
  ALL_CONTENT_DIRECTION_OPTIONS,
  BOOK_STYLE_PRESETS,
  CHART_MEMBER_SCOPE_OPTIONS,
  EULER_CHART_MODE_OPTIONS,
  FONT_OPTIONS as PRESET_PROSE_FONT_OPTIONS,
  HEADER_STYLE_OPTIONS as PRESET_HEADER_STYLE_OPTIONS,
  CHILDREN_ORDER_POLICY_OPTIONS,
  GENERATION_TITLE_BORDER_STYLE_OPTIONS,
  getLineageTreeVariantSpec,
  INDEX_COLUMN_OPTIONS,
  LINEAGE_ENTRY_ORDER_OPTIONS,
  LINEAGE_LINE_COLOR_OPTIONS,
  LINEAGE_PERSON_PAGE_REF_OPTIONS,
  LINEAGE_TREE_VARIANT_MATRIX,
  resolveEffectiveLineageLineColor,
  resolveEffectiveLineagePersonPageRef,
  PAGE_BORDER_STYLE_OPTIONS,
  PAGE_NUMBER_OPTIONS,
  PHOTO_DISPLAY_OPTIONS,
  PUNCTUATION_OPTIONS,
  REGISTER_DIRECTION_OPTIONS,
  REGISTER_STYLE_OPTIONS,
  resolveBookLayoutOptions,
  resolveBookStylePreset,
  resolveGenerationsForTreeStyle,
  SCRIPT_CONVERSION_OPTIONS,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';
import { BiographyTemplateModal } from './BiographyTemplateModal';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';
import { StylePresetCardGrid } from './StylePresetCardGrid';
import {
  BookInspectorChoiceSubView,
  BookInspectorInputSubView,
  BookInspectorProseStyleSubView,
  useBookInspectorDrill,
} from './BookInspectorDrillContext';
import {
  SettingsChoiceDialog,
  SettingsGroupCard,
  SettingsInputDialog,
  SettingsProseStyleDialog,
  SettingsSwitchRow,
  SettingsValueRow,
  type SettingsChoiceOption,
} from './SettingsFieldDialog';

export type LayoutSettingsTab =
  | 'general'
  | 'style'
  | 'header'
  | 'lineage'
  | 'biography';

export type LayoutPanelSectionKey =
  | 'preset'
  | 'general'
  | 'style'
  | 'toc'
  | 'lineage_tree'
  | 'lineage_table'
  | 'index';

export interface BookLayoutSettingsPanelProps {
  book: BookRecord;
  activeTab?: LayoutSettingsTab;
  onTabChange?: (tab: LayoutSettingsTab) => void;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  /** 顶部「版式预设（欧式 / 苏式 / 现代）」单行弹窗选择回调 */
  onSelectPreset?: (preset: BookStylePreset) => void;
  /** 通用区「卷号」当前值与变更回调 */
  volumeNo?: string;
  onVolumeNoChange?: (nextVolumeNo: string) => void;
  /** 嵌入统一设置页时隐藏外层冗余标题条 */
  embedded?: boolean;
  /** 按模块切片渲染（单册上下文编辑区复用；省略则渲染全部设置组） */
  visibleSections?: readonly LayoutPanelSectionKey[];
  /** 单册上下文模式下隐藏整书「显示世系图 / 显示世系表」双开关（统一收口至支系输出范围） */
  hideLineageOutputToggles?: boolean;
  /** 家族「生成设置」模式：仅展示跨体例共性字段（ADR-0194） */
  sharedOnly?: boolean;
  /** 操作各分组时通知外部同步右侧实时预览页 */
  onSectionInteract?: (section: LayoutSettingsTab) => void;
  /** 操作检索表子分组时通知外部将预览切换至「目录 · 检索」对页 */
  onIndexInteract?: () => void;
  /** 从外部快捷入口（如「目录 / 索引 -> 改样式」）进入时自动打开指定设置弹窗 */
  initialDialog?: { kind: 'tocStyle' | 'indexTableStyle'; seq: number } | null;
  onInitialDialogConsumed?: () => void;
  disabled?: boolean;
}

const GEN_NUM_LABELS: Record<number, string> = {
  5: '五世',
  6: '六世',
  7: '七世',
  8: '八世',
};

export const HEADER_STYLE_OPTIONS = PRESET_HEADER_STYLE_OPTIONS.map((opt) => ({
  value: opt.value,
  label: opt.label,
}));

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
  { value: 'right', label: '古籍右开' },
  { value: 'left', label: '现代左开' },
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
}> = PRESET_PROSE_FONT_OPTIONS;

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
  { value: '1.2', label: '1.2 倍' },
  { value: '1.35', label: '1.35 倍' },
  { value: '1.5', label: '1.5 倍' },
  { value: '1.75', label: '1.75 倍' },
  { value: '2', label: '2.0 倍' },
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
  { id: 'style', label: '样式' },
  { id: 'header', label: '边框' },
  { id: 'lineage', label: '世系图' },
  { id: 'biography', label: '世系表' },
];

type ActiveDialog =
  | null
  | { kind: 'preset' }
  | { kind: 'bindingStyle' }
  | { kind: 'openDirection' }
  | { kind: 'paperSize' }
  | { kind: 'scriptConversion' }
  | { kind: 'allContentDirection' }
  | { kind: 'tocStyle' }
  | { kind: 'articleDirection' }
  | { kind: 'volumeNo' }
  | { kind: 'startPageNo' }
  | { kind: 'proseLevel'; level: 'body' | 'h1' | 'h2' | 'h3'; label: string }
  | { kind: 'lineHeight' }
  | { kind: 'headerStyle' }
  | { kind: 'genBorder' }
  | { kind: 'pageBorder' }
  | { kind: 'pageNumber' }
  | { kind: 'lineageDirection' }
  | { kind: 'lineageVariant' }
  | { kind: 'lineageGenerations' }
  | { kind: 'lineageLineColor' }
  | { kind: 'lineagePersonPageRef' }
  | { kind: 'chartMemberScope' }
  | { kind: 'eulerChartMode' }
  | { kind: 'registerStyle' }
  | { kind: 'registerDirection' }
  | { kind: 'lineageEntryOrder' }
  | { kind: 'childrenOrderPolicy' }
  | { kind: 'photoDisplayMode' }
  | { kind: 'manualBiography' }
  | { kind: 'biographyPunctuation' }
  | { kind: 'childrenPunctuation' }
  | { kind: 'indexTableStyle' }
  | { kind: 'indexTableColumns' };

function lookupLabel<T extends string>(
  options: ReadonlyArray<{ value: T; label: string }>,
  val: string,
  fallback = '',
): string {
  return options.find((o) => o.value === val)?.label ?? fallback;
}

function formatProseLevelSummary(
  fontFamily: BookFontFamily,
  fontSizePt: number,
): string {
  const normalizedFont: BookFontFamily =
    fontFamily === 'fangsong' ? 'song' : fontFamily;
  const fontLabel = lookupLabel(
    PROSE_FONT_FAMILY_OPTIONS,
    normalizedFont,
    '思源宋体',
  );
  const sizeLabel =
    CHINESE_FONT_SIZE_OPTIONS.find(
      (o) => Math.abs(Number(o.value) - fontSizePt) < 0.01,
    )?.label ?? `${fontSizePt}pt`;
  return `${fontLabel} · ${sizeLabel}`;
}

/**
 * 版式设置面板（ADR-0157 二层分组卡片 + 单行纯文本 + 弹窗编辑重构）：
 * 顶部单行「版式预设（欧式 / 苏式 / 现代）」+ 5 个扁平分组卡片（通用 / 样式 / 边框 / 世系图 / 世系表），
 * 全部选择/输入类字段采用左标签 + 右纯文本，点击弹出系统主题弹窗编辑；布尔开关保留行内直触。
 */
export const BookLayoutSettingsPanel: React.FC<
  BookLayoutSettingsPanelProps
> = ({
  book,
  onLayoutPatch,
  onSelectPreset,
  volumeNo,
  onVolumeNoChange,
  embedded = false,
  visibleSections,
  hideLineageOutputToggles = false,
  sharedOnly = false,
  onSectionInteract,
  onIndexInteract,
  initialDialog,
  onInitialDialogConsumed,
  disabled = false,
}) => {
  const isSliced = Array.isArray(visibleSections);
  const showSection = (key: LayoutPanelSectionKey) =>
    !isSliced || visibleSections.includes(key);
  const showInlineIndex = !isSliced;
  const layout = book.layoutConfig;
  const resolved = resolveBookLayoutOptions(layout);
  const styleCaps = resolved.styleCapabilities;
  const effectiveShowDiaoxian = hideLineageOutputToggles
    ? styleCaps.hasChart
    : resolved.showDiaoxian;
  const effectiveShowShixi = hideLineageOutputToggles
    ? true
    : resolved.showShixi;
  const proseTypo = resolveBookProseTypography(layout);
  const [activeDialog, setActiveDialog] = useState<ActiveDialog>(null);

  useEffect(() => {
    if (!initialDialog || disabled) return;
    if (
      initialDialog.kind === 'tocStyle' ||
      initialDialog.kind === 'indexTableStyle'
    ) {
      setActiveDialog({ kind: initialDialog.kind });
      onInitialDialogConsumed?.();
    }
  }, [initialDialog, disabled, onInitialDialogConsumed]);
  const [bioModalOpen, setBioModalOpen] = useState(false);
  const drill = useBookInspectorDrill();

  const effectiveVolumeNo = volumeNo !== undefined ? volumeNo : book.volumeNo;
  const effectiveStartPageNo = layout.startPageNo ?? book.startPageNo ?? 1;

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

  const currentPreset = resolveBookStylePreset(layout);

  const renderIndexRows = (idSuffix: string) => (
    <>
      <SettingsSwitchRow
        id={`layout-show-index-table${idSuffix}`}
        label="显示检索表"
        testId="show-index-table-group"
        disabled={disabled || styleCaps.forceIndexTable}
        checked={resolved.showIndexTable}
        onCheckedChange={(checked) => {
          onIndexInteract?.();
          onLayoutPatch({ showIndexTable: checked });
        }}
      />
      <SettingsValueRow
        label="显示列数"
        valueText={lookupLabel(
          INDEX_COLUMN_OPTIONS.map((o) => ({
            value: String(o.value),
            label: o.label,
          })),
          String(currentIndexCols),
        )}
        disabled={disabled || !resolved.showIndexTable}
        testId="index-table-columns-group"
        onClick={() => {
          onIndexInteract?.();
          openField({ kind: 'indexTableColumns' });
        }}
      />
    </>
  );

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
  const allowedGenerationsForStyle =
    styleCaps.allowedGenerationsPerPage.length > 0
      ? currentVariantSpec.allowedGenerations.filter((g) =>
          styleCaps.allowedGenerationsPerPage.includes(g),
        )
      : currentVariantSpec.allowedGenerations;
  const safeAllowedGenerations =
    allowedGenerationsForStyle.length > 0
      ? allowedGenerationsForStyle
      : styleCaps.allowedGenerationsPerPage;
  const effectiveGenerations = safeAllowedGenerations.includes(
    resolved.lineageTreeGenerations,
  )
    ? resolved.lineageTreeGenerations
    : (safeAllowedGenerations[0] ??
      resolveGenerationsForTreeStyle(
        currentDirection,
        currentVariant,
        resolved.lineageTreeGenerations,
      ));
  const effectiveLineColor = resolveEffectiveLineageLineColor(
    currentDirection,
    currentVariant,
    resolved.lineageLineColor,
  );
  const effectivePersonPageRef = resolveEffectiveLineagePersonPageRef(
    currentDirection,
    currentVariant,
    resolved.lineagePersonPageRef,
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
    resolved.biographyTemplate.maleMember,
  );
  const totalMemberCount = resolved.biographyTemplate.maleMember.length;

  const allDirections = [
    resolved.tocStyle,
    resolved.articleDirection,
    resolved.indexTableStyle,
    currentDirection,
    resolved.registerDirection,
  ] as const;

  const handleAllContentDirectionChange = (nextDir: BookWritingDirection) => {
    const nextVariant: BookLineageTreeVariant =
      nextDir === 'horizontal' && currentVariant === 'euler'
        ? 'style_1'
        : currentVariant;
    const nextGenerations = resolveGenerationsForTreeStyle(
      nextDir,
      nextVariant,
      resolved.lineageTreeGenerations,
    );
    onLayoutPatch({
      tocStyle: nextDir,
      articleDirection: nextDir,
      indexTableStyle: nextDir,
      lineageTreeStyle: nextDir,
      lineageTreeVariant: nextVariant,
      lineageTreeGenerations: nextGenerations,
      registerDirection: nextDir,
    });
  };

  const handleDirectionChange = (nextDir: BookWritingDirection) => {
    const nextVariant: BookLineageTreeVariant =
      nextDir === 'horizontal' && currentVariant === 'euler'
        ? 'style_1'
        : currentVariant;
    const nextGenerations = resolveGenerationsForTreeStyle(
      nextDir,
      nextVariant,
      resolved.lineageTreeGenerations,
    );
    onLayoutPatch({
      lineageTreeStyle: nextDir,
      lineageTreeVariant: nextVariant,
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

  type ChoiceDescriptor = {
    title: string;
    subtitle?: string;
    value: string;
    options: ReadonlyArray<SettingsChoiceOption<string>>;
    onSelect: (value: string) => void;
  };

  const buildChoiceDescriptors = (): Partial<
    Record<NonNullable<ActiveDialog>['kind'], ChoiceDescriptor>
  > => ({
      ...(onSelectPreset
        ? {
            preset: {
              title: '版式预设',
              subtitle: '选择一键套用的传统或现代谱书体例',
              value: currentPreset.id,
              options: BOOK_STYLE_PRESETS.map((p) => ({
                value: p.id,
                label: p.name,
                description: p.description,
              })),
              onSelect: (id) => {
                const matched = BOOK_STYLE_PRESETS.find((p) => p.id === id);
                if (matched) onSelectPreset(matched);
              },
            },
          }
        : {}),
      bindingStyle: {
        title: '装订方式',
        value: layout.bindingStyle,
        options: BINDING_STYLE_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({ bindingStyle: v as BookBindingStyle }),
      },
      openDirection: {
        title: '开本方向',
        value: resolved.openDirection,
        options: OPEN_DIRECTION_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({ openDirection: v as BookOpenDirection }),
      },
      paperSize: {
        title: '纸张尺寸',
        value: layout.paperSize,
        options: PAPER_SIZE_OPTIONS,
        onSelect: (v) => onLayoutPatch({ paperSize: v as BookPaperSize }),
      },
      scriptConversion: {
        title: '简繁转换',
        value: resolved.scriptConversion,
        options: SCRIPT_CONVERSION_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({ scriptConversion: v as BookScriptConversion }),
      },
      allContentDirection: {
        title: '全书排向',
        value: allDirections.every((d) => d === 'horizontal')
          ? 'horizontal'
          : allDirections.every((d) => d === 'vertical')
            ? 'vertical'
            : '',
        options: ALL_CONTENT_DIRECTION_OPTIONS,
        onSelect: (v) =>
          handleAllContentDirectionChange(v as BookWritingDirection),
      },
      tocStyle: {
        title: '目录排向',
        value: resolved.tocStyle,
        options: [
          { value: 'horizontal', label: '横排' },
          { value: 'vertical', label: '竖排' },
        ],
        onSelect: (v) => onLayoutPatch({ tocStyle: v as BookWritingDirection }),
      },
      articleDirection: {
        title: '谱文排向',
        value: resolved.articleDirection,
        options: [
          { value: 'horizontal', label: '横排' },
          { value: 'vertical', label: '竖排' },
        ],
        onSelect: (v) =>
          onLayoutPatch({ articleDirection: v as BookWritingDirection }),
      },
      lineHeight: {
        title: '行距',
        subtitle: '同步应用于谱文编辑器与成书内页',
        value: String(proseTypo.lineHeight),
        options: LINE_HEIGHT_OPTIONS,
        onSelect: (v) => {
          const nextLh = Number(v);
          if (Number.isFinite(nextLh)) {
            patchProseTypography({ lineHeight: nextLh });
          }
        },
      },
      headerStyle: {
        title: '页眉样式',
        value: currentHeaderChoice,
        options: HEADER_STYLE_OPTIONS,
        onSelect: (v) =>
          handleHeaderChoice(
            v as (typeof HEADER_STYLE_OPTIONS)[number]['value'],
          ),
      },
      genBorder: {
        title: '世数边框',
        value: currentGenBorderStyle,
        options: GENERATION_TITLE_BORDER_STYLE_OPTIONS.map((opt) => ({
          value: opt.value,
          label: opt.label,
          preview: (
            <div className="w-[120px]">
              <GenerationTitlePlaque
                styleId={opt.value}
                label={opt.label}
                orientation="horizontal"
                size="picker"
              />
            </div>
          ),
        })),
        onSelect: (nextStyle) =>
          onLayoutPatch({
            generationTitleBorderStyle:
              nextStyle as BookGenerationTitleBorderStyle,
          }),
      },
      pageBorder: {
        title: '页面边框',
        value: layout.borderStyle,
        options: PAGE_BORDER_STYLE_OPTIONS.map((opt) => ({
          value: opt.value,
          label: opt.label,
          description: opt.desc,
        })),
        onSelect: (v) => onLayoutPatch({ borderStyle: v as BookBorderStyle }),
      },
      pageNumber: {
        title: '页码样式',
        value: layout.pageNumberStyle,
        options: PAGE_NUMBER_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({
            pageNumberStyle: v as BookLayoutConfig['pageNumberStyle'],
          }),
      },
      lineageDirection: {
        title: '排布方向',
        value: currentDirection,
        options: [
          { value: 'vertical', label: '竖排' },
          { value: 'horizontal', label: '横排' },
        ],
        onSelect: (v) => handleDirectionChange(v as BookWritingDirection),
      },
      lineageVariant: {
        title: '图谱样式',
        value: currentVariant,
        options: variantList.map((item) => ({
          value: item.value,
          label: item.label,
        })),
        onSelect: (v) => handleVariantChange(v as BookLineageTreeVariant),
      },
      lineageGenerations: {
        title: '每页世数',
        value: String(effectiveGenerations),
        options: safeAllowedGenerations.map((g) => ({
          value: String(g),
          label: GEN_NUM_LABELS[g] ?? `${g}世`,
        })),
        onSelect: (v) => onLayoutPatch({ lineageTreeGenerations: Number(v) }),
      },
      lineageLineColor: {
        title: '垂丝线颜色',
        value: effectiveLineColor,
        options: [...LINEAGE_LINE_COLOR_OPTIONS],
        onSelect: (v) =>
          onLayoutPatch({ lineageLineColor: v as BookLineageLineColor }),
      },
      lineagePersonPageRef: {
        title: '显示人物页码',
        value: effectivePersonPageRef,
        options: [...LINEAGE_PERSON_PAGE_REF_OPTIONS],
        onSelect: (v) =>
          onLayoutPatch({
            lineagePersonPageRef: v as BookLineagePersonPageRef,
          }),
      },
      chartMemberScope: {
        title: '收录范围',
        value: resolved.chartMemberScope,
        options: CHART_MEMBER_SCOPE_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({ chartMemberScope: v as BookChartMemberScope }),
      },
      eulerChartMode: {
        title: '图录形态',
        value: resolved.eulerChartMode,
        options: EULER_CHART_MODE_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({ eulerChartMode: v as BookEulerChartMode }),
      },
      registerStyle: {
        title: '世系表样式',
        value: resolved.registerStyle,
        options: REGISTER_STYLE_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({ registerStyle: v as BookRegisterStyle }),
      },
      registerDirection: {
        title: '排布方向',
        value: resolved.registerDirection,
        options: REGISTER_DIRECTION_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({ registerDirection: v as BookRegisterDirection }),
      },
      lineageEntryOrder: {
        title: '行传排序',
        value: resolved.lineageEntryOrder,
        options: LINEAGE_ENTRY_ORDER_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({ lineageEntryOrder: v as BookLineageEntryOrder }),
      },
      childrenOrderPolicy: {
        title: '同父排行',
        value: resolved.childrenOrderPolicy,
        options: CHILDREN_ORDER_POLICY_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({
            childrenOrderPolicy: v as BookChildrenOrderPolicy,
          }),
      },
      photoDisplayMode: {
        title: '显示照片',
        value: resolved.photoDisplayMode,
        options: [...PHOTO_DISPLAY_OPTIONS],
        onSelect: (v) =>
          onLayoutPatch({ photoDisplayMode: v as BookPhotoDisplayMode }),
      },
      manualBiography: {
        title: '手工传记',
        value: resolved.biographyTemplate.overrideManualBiography
          ? 'override'
          : 'keep',
        options: [
          {
            value: 'keep',
            label: '保留手工',
            description: '已手工编写传记的成员保留原文',
          },
          {
            value: 'override',
            label: '统一模板',
            description: '全员统一按行传自定义自动生成',
          },
        ],
        onSelect: (v) =>
          onLayoutPatch({
            biographyTemplate: {
              ...resolved.biographyTemplate,
              overrideManualBiography: v === 'override',
            },
          }),
      },
      biographyPunctuation: {
        title: '行传断句符号',
        value:
          resolved.biographyPunctuation === 'punctuation_ellipsis'
            ? 'punctuation'
            : resolved.biographyPunctuation,
        options: PUNCTUATION_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({
            biographyPunctuation: v as BookPunctuationStyle,
          }),
      },
      childrenPunctuation: {
        title: '生子断句符号',
        value:
          resolved.childrenPunctuation === 'punctuation_ellipsis'
            ? 'punctuation'
            : resolved.childrenPunctuation,
        options: PUNCTUATION_OPTIONS,
        onSelect: (v) =>
          onLayoutPatch({
            childrenPunctuation: v as BookPunctuationStyle,
          }),
      },
      indexTableStyle: {
        title: '检索表排向',
        value: resolved.indexTableStyle,
        options: [
          { value: 'vertical', label: '竖排' },
          { value: 'horizontal', label: '横排' },
        ],
        onSelect: (v) => {
          onIndexInteract?.();
          onLayoutPatch({ indexTableStyle: v as BookWritingDirection });
        },
      },
      indexTableColumns: {
        title: '显示列数',
        value: String(currentIndexCols),
        options: INDEX_COLUMN_OPTIONS.map((o) => ({
          value: String(o.value),
          label: o.label,
        })),
        onSelect: (v) => {
          onIndexInteract?.();
          onLayoutPatch({ indexTableColumns: Number(v) as 3 | 4 | 5 });
        },
      },
    });

  const openField = (dialog: NonNullable<ActiveDialog>) => {
    if (embedded && drill) {
      if (dialog.kind === 'volumeNo') {
        drill.openDrill({
          id: 'volumeNo',
          title: '卷号',
          render: (close) => (
            <BookInspectorInputSubView
              title="卷号"
              initialValue={effectiveVolumeNo ?? ''}
              maxLength={40}
              onSave={(val) => onVolumeNoChange?.(val.trim())}
              onClose={close}
            />
          ),
        });
        return;
      }
      if (dialog.kind === 'startPageNo') {
        drill.openDrill({
          id: 'startPageNo',
          title: '起始页码',
          render: (close) => (
            <BookInspectorInputSubView
              title="起始页码"
              helperText="成书内页起始编号（1 ~ 99999）"
              inputType="number"
              initialValue={String(effectiveStartPageNo)}
              min={1}
              max={99999}
              onSave={(val) => {
                const parsed = Number.parseInt(val, 10);
                if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 99999) {
                  onLayoutPatch({ startPageNo: parsed });
                }
              }}
              onClose={close}
            />
          ),
        });
        return;
      }
      if (dialog.kind === 'proseLevel') {
        const level = dialog.level;
        const label = dialog.label;
        drill.openDrill({
          id: `prose-${level}`,
          title: `${label}样式`,
          render: () => (
            <BookInspectorProseStyleSubView
              title={label}
              initialFontFamily={proseTypo[level].fontFamily}
              initialFontSizePt={proseTypo[level].fontSizePt}
              fontOptions={PROSE_FONT_FAMILY_OPTIONS}
              sizeOptions={CHINESE_FONT_SIZE_OPTIONS}
              onChange={({ fontFamily, fontSizePt }) => {
                patchProseTypography(
                  { [level]: { fontFamily, fontSizePt } },
                  level === 'body' ? fontFamily : undefined,
                );
              }}
            />
          ),
        });
        return;
      }
      const desc = buildChoiceDescriptors()[dialog.kind];
      if (desc) {
        drill.openDrill({
          id: dialog.kind,
          title: desc.title,
          render: () => (
            <BookInspectorChoiceSubView
              title={desc.title}
              subtitle={desc.subtitle}
              initialValue={desc.value}
              options={desc.options}
              disabled={disabled}
              onSelect={desc.onSelect}
            />
          ),
        });
        return;
      }
    }
    setActiveDialog(dialog);
  };

  const renderChoiceDialog = () => {
    if (!activeDialog) return null;
    const desc = buildChoiceDescriptors()[activeDialog.kind];
    if (!desc) return null;
    return (
      <SettingsChoiceDialog
        open
        title={desc.title}
        subtitle={desc.subtitle}
        value={desc.value}
        options={desc.options}
        onSelect={desc.onSelect}
        onClose={() => setActiveDialog(null)}
      />
    );
  };

  const currentLineHeightLabel =
    LINE_HEIGHT_OPTIONS.find(
      (o) => Math.abs(Number(o.value) - proseTypo.lineHeight) < 0.01,
    )?.label ?? `${proseTypo.lineHeight} 倍`;

  const presetPatch = currentPreset.layoutPatch;
  const isPresetCustomized = Boolean(
    (presetPatch.bindingStyle !== undefined &&
      layout.bindingStyle !== presetPatch.bindingStyle) ||
      (presetPatch.paperSize !== undefined &&
        layout.paperSize !== presetPatch.paperSize) ||
      (presetPatch.borderStyle !== undefined &&
        layout.borderStyle !== presetPatch.borderStyle) ||
      (presetPatch.pageNumberStyle !== undefined &&
        layout.pageNumberStyle !== presetPatch.pageNumberStyle) ||
      (presetPatch.headerStyle !== undefined &&
        resolved.headerStyle !== presetPatch.headerStyle) ||
      (presetPatch.openDirection !== undefined &&
        resolved.openDirection !== presetPatch.openDirection) ||
      (presetPatch.tocStyle !== undefined &&
        resolved.tocStyle !== presetPatch.tocStyle) ||
      (presetPatch.articleDirection !== undefined &&
        resolved.articleDirection !== presetPatch.articleDirection) ||
      (presetPatch.lineageTreeStyle !== undefined &&
        currentDirection !== presetPatch.lineageTreeStyle) ||
      (presetPatch.lineageTreeVariant !== undefined &&
        currentVariant !== presetPatch.lineageTreeVariant) ||
      (presetPatch.registerStyle !== undefined &&
        resolved.registerStyle !== presetPatch.registerStyle) ||
      (presetPatch.registerDirection !== undefined &&
        resolved.registerDirection !== presetPatch.registerDirection) ||
      resolved.biographyTemplate.customized,
  );

  return (
    <div
      data-testid="book-layout-minimal-settings"
      className={
        embedded
          ? 'flex flex-col gap-5'
          : 'flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 flex flex-col gap-5 bg-white dark:bg-background'
      }
    >
      {/* 顶部体例预设（现代 / 欧式 / 苏式）：一键套用，下方 4 组为详细生成参数（ADR-0168） */}
      {!sharedOnly && onSelectPreset && showSection('preset') && (
        <div
          data-testid="layout-preset-row-card"
          className="space-y-2"
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] font-medium text-muted-foreground">
              体例预设
            </span>
            {isPresetCustomized && !disabled ? (
              <button
                type="button"
                data-testid="layout-preset-reset"
                onClick={() => onSelectPreset(currentPreset)}
                className="text-[12px] text-primary hover:underline cursor-pointer"
              >
                已自定义 · 恢复体例默认
              </button>
            ) : (
              <span
                data-testid="layout-preset-row"
                className="text-[12px] text-muted-foreground"
              >
                当前：{currentPreset.name}
              </span>
            )}
          </div>
          <StylePresetCardGrid
            presets={BOOK_STYLE_PRESETS}
            selectedId={currentPreset.id}
            disabled={disabled}
            testIdPrefix="layout-preset"
            onSelect={onSelectPreset}
          />
        </div>
      )}

      {/* 1. 样式设置（生成设置模式下仅展示共性字段：简繁转换、显示堂号、起始页码） */}
      {showSection('general') && (
      <SettingsGroupCard
        title="样式设置"
        testId="layout-panel-general"
        onInteract={() => onSectionInteract?.('general')}
      >
        {!sharedOnly && (
          <>
            <SettingsValueRow
              label="装订方式"
              valueText={lookupLabel(BINDING_STYLE_OPTIONS, layout.bindingStyle, '线装')}
              disabled={disabled}
              testId="binding-style-group"
              onClick={() => openField({ kind: 'bindingStyle' })}
            />
            <SettingsValueRow
              label="纸张尺寸"
              valueText={lookupLabel(PAPER_SIZE_OPTIONS, layout.paperSize, '标准线装')}
              disabled={disabled}
              testId="paper-size-group"
              onClick={() => openField({ kind: 'paperSize' })}
            />
          </>
        )}
        {(!embedded || isSliced) && (
          <SettingsValueRow
            label="起始页码"
            valueText={String(effectiveStartPageNo)}
            disabled={disabled}
            testId="layout-start-page-no-row"
            onClick={() => openField({ kind: 'startPageNo' })}
          />
        )}
        {!sharedOnly && (
          <SettingsValueRow
            label="页眉样式"
            valueText={lookupLabel(HEADER_STYLE_OPTIONS, currentHeaderChoice)}
            disabled={disabled}
            testId="header-style-group"
            onClick={() => openField({ kind: 'headerStyle' })}
          />
        )}
        <SettingsSwitchRow
          id="layout-show-hall-name"
          label="显示堂号"
          testId="header-show-hall-switch"
          disabled={disabled}
          checked={Boolean(layout.showHallName)}
          onCheckedChange={(checked) => onLayoutPatch({ showHallName: checked })}
        />
        {!sharedOnly && (
          <>
            <SettingsValueRow
              label="世数边框"
              valueText={lookupLabel(
                GENERATION_TITLE_BORDER_STYLE_OPTIONS,
                currentGenBorderStyle,
              )}
              disabled={disabled}
              testId="generation-title-border-picker"
              onClick={() => openField({ kind: 'genBorder' })}
            />
            <SettingsValueRow
              label="页面边框"
              valueText={lookupLabel(
                PAGE_BORDER_STYLE_OPTIONS,
                layout.borderStyle,
              )}
              disabled={disabled}
              testId="page-border-style-group"
              onClick={() => openField({ kind: 'pageBorder' })}
            />
            <SettingsValueRow
              label="页码样式"
              valueText={lookupLabel(PAGE_NUMBER_OPTIONS, layout.pageNumberStyle)}
              disabled={disabled}
              testId="page-number-style-group"
              onClick={() => openField({ kind: 'pageNumber' })}
            />
          </>
        )}
      </SettingsGroupCard>
      )}

      {/* 2. 字体设置（正文、标题 1–3 字体字号 + 行距） */}
      {showSection('style') && (
      <SettingsGroupCard
        title="字体设置"
        testId="layout-panel-style"
        onInteract={() => onSectionInteract?.('style')}
      >
        {PROSE_LEVEL_ROWS.map((row) => {
          const spec = proseTypo[row.key];
          return (
            <SettingsValueRow
              key={row.key}
              label={row.label}
              valueText={formatProseLevelSummary(
                spec.fontFamily,
                spec.fontSizePt,
              )}
              disabled={disabled}
              testId={`prose-typo-${row.key}`}
              onClick={() =>
                openField({
                  kind: 'proseLevel',
                  level: row.key,
                  label: row.label,
                })
              }
            />
          );
        })}
        <SettingsValueRow
          label="行距"
          valueText={currentLineHeightLabel}
          disabled={disabled}
          testId="prose-line-height-group"
          onClick={() => openField({ kind: 'lineHeight' })}
        />
        <SettingsValueRow
          label="简繁转换"
          valueText={lookupLabel(
            SCRIPT_CONVERSION_OPTIONS,
            resolved.scriptConversion,
            '不转换',
          )}
          disabled={disabled}
          testId="script-conversion-group"
          onClick={() => openField({ kind: 'scriptConversion' })}
        />
      </SettingsGroupCard>
      )}

      {/* 3. 世系设置 */}
      {showSection('lineage_tree') && (
      <SettingsGroupCard
        title="世系设置"
        testId="layout-panel-lineage"
        onInteract={() => onSectionInteract?.('lineage')}
      >
        {!hideLineageOutputToggles && (
        <SettingsSwitchRow
          id="layout-show-diaoxian"
          label="显示世系图"
          testId="show-diaoxian-group"
          disabled={disabled || !styleCaps.hasChart}
          checked={resolved.showDiaoxian}
          onCheckedChange={(checked) => onLayoutPatch({ showDiaoxian: checked })}
        />
        )}
        {!sharedOnly && (
          <>
            <SettingsValueRow
              label="排布方向"
              valueText={currentDirection === 'vertical' ? '竖排' : '横排'}
              disabled={disabled || !effectiveShowDiaoxian}
              testId="lineage-tree-direction-group"
              onClick={() => openField({ kind: 'lineageDirection' })}
            />
            <SettingsValueRow
              label="图谱样式"
              valueText={lookupLabel(variantList, currentVariant)}
              disabled={disabled || !effectiveShowDiaoxian}
              testId="lineage-tree-variant-select"
              onClick={() => openField({ kind: 'lineageVariant' })}
            />
            <SettingsValueRow
              label="每页世数"
              valueText={
                GEN_NUM_LABELS[effectiveGenerations] ?? `${effectiveGenerations}世`
              }
              disabled={disabled || !effectiveShowDiaoxian}
              testId="lineage-tree-generations-group"
              onClick={() => openField({ kind: 'lineageGenerations' })}
            />
          </>
        )}
        <SettingsValueRow
          label="收录范围"
          valueText={lookupLabel(
            CHART_MEMBER_SCOPE_OPTIONS,
            resolved.chartMemberScope,
          )}
          disabled={disabled || !effectiveShowDiaoxian}
          testId="chart-member-scope-group"
          onClick={() => openField({ kind: 'chartMemberScope' })}
        />
        {!sharedOnly && (
          <>
            <SettingsValueRow
              label="垂丝线颜色"
              valueText={lookupLabel(
                LINEAGE_LINE_COLOR_OPTIONS,
                effectiveLineColor,
              )}
              disabled={disabled || !effectiveShowDiaoxian}
              testId="lineage-line-color-group"
              onClick={() => openField({ kind: 'lineageLineColor' })}
            />
            <SettingsValueRow
              label="显示人物页码"
              valueText={lookupLabel(
                LINEAGE_PERSON_PAGE_REF_OPTIONS,
                effectivePersonPageRef,
              )}
              disabled={disabled || !effectiveShowDiaoxian}
              testId="lineage-person-page-ref-group"
              onClick={() => openField({ kind: 'lineagePersonPageRef' })}
            />
          </>
        )}
        {!sharedOnly && resolved.chartGeometry === 'euler_grid' && (
          <SettingsValueRow
            label="图录形态"
            valueText={lookupLabel(
              EULER_CHART_MODE_OPTIONS,
              resolved.eulerChartMode,
            )}
            disabled={disabled || !effectiveShowDiaoxian}
            testId="euler-chart-mode-group"
            onClick={() => openField({ kind: 'eulerChartMode' })}
          />
        )}
        <SettingsSwitchRow
          id="layout-show-tree-spouse"
          label="显示配偶"
          disabled={disabled || !effectiveShowDiaoxian}
          checked={resolved.showTreeSpouse}
          onCheckedChange={(checked) =>
            onLayoutPatch({ showTreeSpouse: checked })
          }
        />
      </SettingsGroupCard>
      )}

      {/* 4. 行传设置（含检索表） */}
      {showSection('lineage_table') && (
      <SettingsGroupCard
        title="行传设置"
        testId="layout-panel-biography"
        onInteract={() => onSectionInteract?.('biography')}
      >
        {!hideLineageOutputToggles && (
        <SettingsSwitchRow
          id="layout-show-shixi"
          label="显示世系表"
          testId="show-shixi-group"
          disabled={disabled}
          checked={resolved.showShixi}
          onCheckedChange={(checked) => onLayoutPatch({ showShixi: checked })}
        />
        )}

        {(effectiveShowShixi ||
          resolved.showIndexTable ||
          effectiveShowDiaoxian) && (
          <>
            <SettingsValueRow
              label="行传排序"
              valueText={lookupLabel(
                LINEAGE_ENTRY_ORDER_OPTIONS,
                resolved.lineageEntryOrder,
              )}
              disabled={disabled}
              testId="lineage-entry-order-group"
              onClick={() => openField({ kind: 'lineageEntryOrder' })}
            />
            <SettingsValueRow
              label="同父排行"
              valueText={lookupLabel(
                CHILDREN_ORDER_POLICY_OPTIONS,
                resolved.childrenOrderPolicy,
              )}
              disabled={disabled}
              testId="children-order-policy-group"
              onClick={() => openField({ kind: 'childrenOrderPolicy' })}
            />
          </>
        )}

        {effectiveShowShixi && (
          <>
            {!sharedOnly && (
              <SettingsValueRow
                label="显示照片"
                valueText={lookupLabel(
                  PHOTO_DISPLAY_OPTIONS,
                  resolved.photoDisplayMode,
                )}
                disabled={disabled}
                onClick={() => openField({ kind: 'photoDisplayMode' })}
              />
            )}
            <SettingsValueRow
              label="手工传记"
              valueText={
                resolved.biographyTemplate.overrideManualBiography
                  ? '统一模板'
                  : '保留手工'
              }
              disabled={disabled}
              onClick={() => openField({ kind: 'manualBiography' })}
            />
            <SettingsValueRow
              label="行传自定义"
              valueText={`已启用 ${enabledMemberCount}/${totalMemberCount} 项${
                resolved.biographyTemplate.customized ? ' · 已定制' : ''
              }`}
              disabled={disabled}
              testId="open-biography-template-modal"
              onClick={() => setBioModalOpen(true)}
            />
            <SettingsValueRow
              label="行传断句符号"
              valueText={lookupLabel(
                PUNCTUATION_OPTIONS,
                resolved.biographyPunctuation,
                '标点',
              )}
              disabled={disabled}
              testId="biography-punctuation-group"
              onClick={() => openField({ kind: 'biographyPunctuation' })}
            />
            <SettingsValueRow
              label="生子断句符号"
              valueText={lookupLabel(
                PUNCTUATION_OPTIONS,
                resolved.childrenPunctuation,
                '标点',
              )}
              disabled={disabled}
              testId="children-punctuation-group"
              onClick={() => openField({ kind: 'childrenPunctuation' })}
            />
          </>
        )}

        {/* 检索表子分组（白底统一视觉） */}
        {showInlineIndex && (
        <div
          data-testid="layout-panel-index"
          onPointerDown={onIndexInteract}
          className="pt-2 flex flex-col gap-2"
        >
          <div className="text-[12px] font-medium text-[#6A7184] dark:text-muted-foreground">
            检索表
          </div>
          {renderIndexRows('')}
        </div>
        )}
      </SettingsGroupCard>
      )}

      {/* 独立检索表设置卡片（单册上下文选中「索引」时展示） */}
      {isSliced && showSection('index') && (
        <SettingsGroupCard
          title="检索表设置"
          testId="layout-panel-index-standalone"
          onInteract={() => onIndexInteract?.()}
        >
          {renderIndexRows('-standalone')}
        </SettingsGroupCard>
      )}

      {/* 单选类弹窗（即点即关） */}
      {renderChoiceDialog()}

      {/* 输入类弹窗：卷号 */}
      <SettingsInputDialog
        open={activeDialog?.kind === 'volumeNo'}
        title="卷号"
        value={effectiveVolumeNo ?? ''}
        maxLength={40}
        onSave={(val) => onVolumeNoChange?.(val.trim())}
        onClose={() => setActiveDialog(null)}
      />

      {/* 输入类弹窗：起始页码 */}
      <SettingsInputDialog
        open={activeDialog?.kind === 'startPageNo'}
        title="起始页码"
        helperText="成书内页起始编号（1 ~ 99999）"
        inputType="number"
        value={String(effectiveStartPageNo)}
        min={1}
        max={99999}
        onSave={(val) => {
          const parsed = Number.parseInt(val, 10);
          if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 99999) {
            onLayoutPatch({ startPageNo: parsed });
          }
        }}
        onClose={() => setActiveDialog(null)}
      />

      {/* 组合类弹窗：正文 / 标题 1–3 字体与字号 */}
      {activeDialog?.kind === 'proseLevel' && (
        <SettingsProseStyleDialog
          open
          title={activeDialog.label}
          fontFamily={proseTypo[activeDialog.level].fontFamily}
          fontSizePt={proseTypo[activeDialog.level].fontSizePt}
          fontOptions={PROSE_FONT_FAMILY_OPTIONS}
          sizeOptions={CHINESE_FONT_SIZE_OPTIONS}
          onSave={({ fontFamily, fontSizePt }) => {
            patchProseTypography(
              {
                [activeDialog.level]: { fontFamily, fontSizePt },
              },
              activeDialog.level === 'body' ? fontFamily : undefined,
            );
          }}
          onClose={() => setActiveDialog(null)}
        />
      )}

      {/* 行传自定义弹窗 */}
      {bioModalOpen && (
        <BiographyTemplateModal
          open={bioModalOpen}
          onClose={() => setBioModalOpen(false)}
          lineageStyle={layout.lineageStyle}
          initialTemplate={resolved.biographyTemplate}
          biographyPunctuation={resolved.biographyPunctuation}
          childrenPunctuation={resolved.childrenPunctuation}
          onSave={(nextTemplate) =>
            onLayoutPatch({ biographyTemplate: nextTemplate })
          }
        />
      )}
    </div>
  );
};
