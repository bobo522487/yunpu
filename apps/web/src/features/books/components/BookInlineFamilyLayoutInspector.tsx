import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  composeBookLayoutConfig,
  extractFamilyLayoutConfig,
  type BookBorderStyle,
  type BookEulerChartMode,
  type BookGenerationTitleBorderStyle,
  type BookLineageLineColor,
  type BookLineagePersonPageRef,
  type BookLineageTreeVariant,
  type BookPaperSize,
  type BookPhotoDisplayMode,
  type BookPresetProfileInput,
  type BookRegisterStyle,
  type BookStylePresetId,
  type BookTocLeaderStyle,
  type BookTocLevelsConfig,
  type BookTocPageNumberStyle,
  type BookWritingDirection,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormSelect } from '@/components/ui/form-select';
import {
  InspectorDrillButton,
  InspectorPropertyRow,
  InspectorReadOnlyField,
  InspectorSection,
  InspectorSegmentedControl,
  InspectorSwitchRow,
} from '@/components/ui/inspector-primitives';
import { cn } from '@/lib/utils';
import { useFamilyLayoutPersistence } from '../../dashboard/useFamilyLayoutPersistence';
import {
  BOOK_STYLE_PRESETS,
  EULER_CHART_MODE_OPTIONS,
  GENERATION_TITLE_BORDER_STYLE_OPTIONS,
  getLineageTreeVariantSpec,
  HEADER_STYLE_OPTIONS,
  LINEAGE_LINE_COLOR_OPTIONS,
  LINEAGE_PERSON_PAGE_REF_OPTIONS,
  LINEAGE_TREE_VARIANT_MATRIX,
  resolveEffectiveLineageLineColor,
  resolveEffectiveLineagePersonPageRef,
  PAGE_BORDER_STYLE_OPTIONS,
  PAGE_NUMBER_OPTIONS,
  patchFamilyPresetOptionInstant,
  PHOTO_DISPLAY_OPTIONS,
  REGISTER_STYLE_OPTIONS,
  resolveBookStylePresetId,
  resolveEffectivePresetProfile,
  resolveGenerationsForTreeStyle,
  switchFamilyPresetInstant,
} from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';
import {
  getAllowedPaperSizesForBinding,
  resolveBindingChangePatch,
} from '../workbench/bookStyleWorkbenchModel';
import {
  clampCustomPageMarginsMm,
  formatCustomPageMarginsSummary,
  resolvePaperDimensionsMm,
  resolveTocFormat,
  resolveTocPageNumberStyle,
  TOC_INDENT_OPTIONS_MM,
} from '../domain/bookTypesettingSpec';
import { BookLayoutSettingsProvider } from './layout-settings/BookLayoutSettingsContext';
import {
  BookIndexTableLayoutSection,
  BookLineageTableLayoutSection,
  BookLineageTreeLayoutSection,
  BookTypographySection,
} from './layout-settings/BookLayoutSettingsSections';
import { CustomPageMarginsDialog } from './CustomPageMarginsDialog';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';
import {
  BookInspectorChoiceSubView,
  useBookInspectorDrill,
} from './BookInspectorDrillContext';

export type InlineFamilyLayoutMode =
  | 'global'
  | 'general'
  | 'style'
  | 'toc'
  | 'index'
  | 'lineage_tree'
  | 'lineage_table';

export interface BookInlineFamilyLayoutInspectorProps {
  projectId: string;
  book: BookRecord;
  layout: BookLayoutConfig;
  mode: InlineFamilyLayoutMode;
  sectionPageCount?: number;
  canEdit: boolean;
  /** 外部受控家族母版配置（用于设置 -> 生成设置复用工作台单一自动保存队列与实时预览，ADR-0214） */
  externalLayout?: FamilyLayoutConfigInput;
  onExternalLayoutChange?: (
    nextLayout: FamilyLayoutConfigInput,
    delayMs: number,
  ) => void;
  /** 去除外层滚动容器与内边距（嵌入已有滚动壳时启用） */
  frameless?: boolean;
}

const GEN_NUM_LABELS: Readonly<Record<number, string>> = {
  5: '五世',
  6: '六世',
  7: '七世',
  8: '八世',
};

const PHOTO_SHORT_LABELS: Readonly<Record<BookPhotoDisplayMode, string>> = {
  none: '不显示',
  inline_euler: '自动并列',
  standalone: '独立显示',
};

const BINDING_PILLS = [
  { value: 'thread', label: '线装' },
  { value: 'hardcover', label: '精装' },
] as const;

const LINEAGE_TREE_DIRECTION_OPTIONS = [
  {
    value: 'horizontal',
    label: '横排',
    testId: 'inline-preset-tree-direction-horizontal',
  },
  {
    value: 'vertical',
    label: '竖排',
    testId: 'inline-preset-tree-direction-vertical',
  },
] as const;

const DIRECTION_PILLS: ReadonlyArray<{
  value: BookWritingDirection;
  label: string;
}> = [
  { value: 'horizontal', label: '横排' },
  { value: 'vertical', label: '竖排' },
];

const TOC_VISIBILITY_PILLS: ReadonlyArray<{
  value: boolean;
  label: string;
  key: 'show' | 'hide';
}> = [
  { value: true, label: '有目录', key: 'show' },
  { value: false, label: '无目录', key: 'hide' },
];

const TOC_PAGE_NUMBER_STYLE_PILLS: ReadonlyArray<{
  value: BookTocPageNumberStyle;
  label: string;
}> = [
  { value: 'arabic', label: '阿拉伯数字（1,2,3）' },
  { value: 'chinese_circle', label: '中文数字（一〇六）' },
  { value: 'chinese_zero', label: '中文数字（一零六）' },
];

const TOC_LEADER_STYLE_OPTIONS: ReadonlyArray<{
  value: Exclude<BookTocLeaderStyle, 'none'>;
  label: string;
}> = [
  { value: 'dotted', label: '...........' },
  { value: 'dashed', label: '---------' },
  { value: 'solid', label: '_________' },
];

const TOC_HEADING_LEVELS: ReadonlyArray<{
  level: 1 | 2 | 3;
  key: keyof BookTocLevelsConfig;
  label: string;
}> = [
  { level: 1, key: 'level1', label: '1级标题' },
  { level: 2, key: 'level2', label: '2级标题' },
  { level: 3, key: 'level3', label: '3级标题' },
];

function TocFormatPresetThumbnail({ variant }: { variant: 'plain' | 'dotted' }) {
  const showDots = variant === 'dotted';
  return (
    <svg
      viewBox="0 0 84 64"
      className="h-[52px] w-[68px]"
      aria-hidden="true"
      fill="none"
    >
      {/* 1级标题 */}
      <rect x="12" y="10" width="22" height="3" rx="1.5" fill="currentColor" opacity="0.88" />
      {showDots && (
        <line
          x1="37"
          y1="11.5"
          x2="60"
          y2="11.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="1.5 2.5"
          opacity="0.55"
        />
      )}
      <text x="66" y="13.5" fontSize="6" fontWeight="600" fill="currentColor" opacity="0.85">
        1
      </text>
      {/* 2级标题 */}
      <rect x="18" y="18" width="20" height="3" rx="1.5" fill="currentColor" opacity="0.72" />
      {showDots && (
        <line
          x1="41"
          y1="19.5"
          x2="60"
          y2="19.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="1.5 2.5"
          opacity="0.55"
        />
      )}
      <text x="66" y="21.5" fontSize="6" fontWeight="600" fill="currentColor" opacity="0.85">
        2
      </text>
      {/* 3级标题 */}
      <rect x="24" y="26" width="18" height="3" rx="1.5" fill="currentColor" opacity="0.58" />
      {showDots && (
        <line
          x1="45"
          y1="27.5"
          x2="60"
          y2="27.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="1.5 2.5"
          opacity="0.55"
        />
      )}
      <text x="66" y="29.5" fontSize="6" fontWeight="600" fill="currentColor" opacity="0.85">
        3
      </text>
      {/* 正文装饰线 */}
      <rect x="12" y="38" width="60" height="2.5" rx="1.25" fill="currentColor" opacity="0.16" />
      <rect x="12" y="44" width="60" height="2.5" rx="1.25" fill="currentColor" opacity="0.16" />
      <rect x="12" y="50" width="54" height="2.5" rx="1.25" fill="currentColor" opacity="0.16" />
      <rect x="12" y="56" width="42" height="2.5" rx="1.25" fill="currentColor" opacity="0.16" />
    </svg>
  );
}

/**
 * 谱书编辑器右栏按节点上下文切片的「家族体例 / 生成设置」直接编辑器（ADR-0196 v4）：
 * - 左侧点什么、右侧只显示该节点专属设置，不再全部堆在一起；
 *   - `global`（全书设置）：标准体例、装订、纸张、页面边框、页眉、页码、全书共性样式与字体；
 *   - `toc`（目录）：目录排向（横排 / 竖排）；
 *   - `index`（索引）：检索表排向 + 检索表显示与列数；
 *   - `lineage_tree`（世系图）：世系图世数、图谱样式 + 世系图生成设置；
 *   - `lineage_table`（世系表）：行传样式、图录形态、世数边框、显示照片 + 世系表生成设置；
 * - 即时静默回写家族 `layoutConfig`（无提示文案、无 toast），驱动中栏真实谱书实时预览。
 */
export const BookInlineFamilyLayoutInspector: React.FC<
  BookInlineFamilyLayoutInspectorProps
> = ({
  projectId,
  book,
  layout,
  mode,
  sectionPageCount,
  canEdit,
  externalLayout,
  onExternalLayoutChange,
  frameless = false,
}) => {
  const isExternallyControlled =
    externalLayout !== undefined && onExternalLayoutChange !== undefined;
  const {
    layoutRecord,
    currentLayout: persistedLayout,
    saveError: visibleSaveError,
    scheduleSave,
    refresh,
  } = useFamilyLayoutPersistence({
    projectId,
    canEdit,
    enabled: !isExternallyControlled,
  });
  const drill = useBookInspectorDrill();

  const [marginDialogOpen, setMarginDialogOpen] = useState(false);

  const currentLayout = isExternallyControlled
    ? externalLayout
    : persistedLayout;

  const familyLayoutRef = useRef(currentLayout);
  familyLayoutRef.current = currentLayout;

  const activePresetId = resolveBookStylePresetId(currentLayout);
  const activePreset =
    BOOK_STYLE_PRESETS.find((p) => p.id === activePresetId) ??
    BOOK_STYLE_PRESETS[0]!;
  const effectiveProfile = useMemo(
    () => resolveEffectivePresetProfile(currentLayout, activePresetId),
    [currentLayout, activePresetId],
  );

  const commitNextLayout = useCallback(
    (next: FamilyLayoutConfigInput, delayMs: number) => {
      if (isExternallyControlled) {
        onExternalLayoutChange(next, delayMs);
        return;
      }
      scheduleSave(next, delayMs);
    },
    [isExternallyControlled, onExternalLayoutChange, scheduleSave],
  );

  const handleSwitchPreset = useCallback(
    (presetId: BookStylePresetId) => {
      if (!canEdit || (!isExternallyControlled && !layoutRecord)) return;
      if (resolveBookStylePresetId(familyLayoutRef.current) === presetId) {
        return;
      }
      const next = switchFamilyPresetInstant(familyLayoutRef.current, presetId);
      commitNextLayout(next, 0);
    },
    [canEdit, isExternallyControlled, layoutRecord, commitNextLayout],
  );

  const handlePatchPresetOption = useCallback(
    (patch: Partial<BookPresetProfileInput>) => {
      if (!canEdit || (!isExternallyControlled && !layoutRecord)) return;
      const presetId = resolveBookStylePresetId(familyLayoutRef.current);
      const next = patchFamilyPresetOptionInstant(
        familyLayoutRef.current,
        presetId,
        patch,
      );
      commitNextLayout(next, 0);
    },
    [canEdit, isExternallyControlled, layoutRecord, commitNextLayout],
  );

  const handleSharedLayoutPatch = useCallback(
    (patch: Partial<BookLayoutConfig>, delayMs = 180) => {
      if (!canEdit || (!isExternallyControlled && !layoutRecord)) return;
      const normalizedPatch: Partial<BookLayoutConfig> = patch.bindingStyle
        ? {
            ...patch,
            ...resolveBindingChangePatch(
              patch.bindingStyle,
              patch.paperSize ?? layout.paperSize,
            ),
          }
        : patch;
      const { startPageNo, ...rest } = normalizedPatch;
      const next = extractFamilyLayoutConfig({
        ...familyLayoutRef.current,
        ...rest,
        ...(startPageNo !== undefined
          ? { defaultStartPageNo: startPageNo }
          : {}),
      });
      commitNextLayout(next, delayMs);
    },
    [
      canEdit,
      isExternallyControlled,
      layoutRecord,
      layout.paperSize,
      commitNextLayout,
    ],
  );

  const handleRefreshLatest = () => {
    refresh();
  };

  const composedLayout = useMemo<BookLayoutConfig>(
    () =>
      composeBookLayoutConfig(
        currentLayout,
        layout,
        book.startPageNo ?? currentLayout.defaultStartPageNo ?? 1,
      ),
    [currentLayout, layout, book.startPageNo],
  );

  const panelBook = useMemo<BookRecord>(
    () => ({
      ...book,
      layoutConfig: composedLayout,
    }),
    [book, composedLayout],
  );

  const treeDirection: BookWritingDirection =
    effectiveProfile.lineageTreeStyle === 'vertical' ||
    effectiveProfile.lineageTreeStyle === 'horizontal'
      ? effectiveProfile.lineageTreeStyle
      : currentLayout.lineageTreeStyle === 'vertical' ||
          currentLayout.lineageTreeStyle === 'horizontal'
        ? currentLayout.lineageTreeStyle
        : activePreset.layoutPatch.lineageTreeStyle ?? 'horizontal';
  const variantList = LINEAGE_TREE_VARIANT_MATRIX[treeDirection];
  const currentVariant: BookLineageTreeVariant =
    effectiveProfile.lineageTreeVariant ?? variantList[0]!.value;
  const variantSpec = getLineageTreeVariantSpec(treeDirection, currentVariant);
  const currentGenerations = resolveGenerationsForTreeStyle(
    treeDirection,
    currentVariant,
    effectiveProfile.lineageTreeGenerations,
  );
  const currentLineColor = resolveEffectiveLineageLineColor(
    treeDirection,
    currentVariant,
    effectiveProfile.lineageLineColor ?? currentLayout.lineageLineColor,
  );
  const currentPersonPageRef = resolveEffectiveLineagePersonPageRef(
    treeDirection,
    currentVariant,
    effectiveProfile.lineagePersonPageRef ?? currentLayout.lineagePersonPageRef,
  );
  const currentBinding = effectiveProfile.bindingStyle ?? 'thread';
  const allowedPaperSizes = getAllowedPaperSizesForBinding(currentBinding);
  const currentPaperSize: BookPaperSize =
    effectiveProfile.paperSize ?? allowedPaperSizes[0]!.id;
  const currentRegisterStyle: BookRegisterStyle =
    effectiveProfile.registerStyle ?? 'flow';
  const currentEulerChartMode: BookEulerChartMode =
    effectiveProfile.eulerChartMode ?? 'split';
  const currentBorder: BookBorderStyle =
    effectiveProfile.borderStyle ?? 'double';
  const currentGenBorder: BookGenerationTitleBorderStyle =
    effectiveProfile.generationTitleBorderStyle ?? 'style_1';
  const currentHeader = effectiveProfile.headerStyle ?? 'style_1';
  const currentPageNum = effectiveProfile.pageNumberStyle ?? 'chinese';
  const currentPhoto: BookPhotoDisplayMode =
    effectiveProfile.photoDisplayMode ?? 'none';
  const currentShowToc = composedLayout.showToc !== false;
  const currentTocStyle: BookWritingDirection =
    composedLayout.tocStyle ?? 'horizontal';
  const currentTocPageNumStyle: BookTocPageNumberStyle =
    resolveTocPageNumberStyle(composedLayout);
  const resolvedTocFormat = useMemo(
    () => resolveTocFormat(composedLayout),
    [composedLayout],
  );
  const [lastActiveTocLeader, setLastActiveTocLeader] =
    useState<Exclude<BookTocLeaderStyle, 'none'>>('dotted');
  const activeTocLeaderStyle: Exclude<BookTocLeaderStyle, 'none'> =
    resolvedTocFormat.leaderStyle !== 'none'
      ? resolvedTocFormat.leaderStyle
      : lastActiveTocLeader;
  const isTocLeaderEnabled =
    resolvedTocFormat.showPageNumbers && resolvedTocFormat.leaderStyle !== 'none';
  const currentIndexTableStyle: BookWritingDirection =
    composedLayout.indexTableStyle ?? 'horizontal';

  const handleSelectTocPreset = (preset: 'plain' | 'dotted') => {
    if (preset === 'plain') {
      if (resolvedTocFormat.leaderStyle !== 'none') {
        setLastActiveTocLeader(resolvedTocFormat.leaderStyle);
      }
      handleSharedLayoutPatch({ tocLeaderStyle: 'none' }, 0);
      return;
    }
    handleSharedLayoutPatch(
      {
        tocShowPageNumbers: true,
        tocLeaderStyle: activeTocLeaderStyle,
      },
      0,
    );
  };

  const handleToggleTocLeader = (enabled: boolean) => {
    if (!enabled && resolvedTocFormat.leaderStyle !== 'none') {
      setLastActiveTocLeader(resolvedTocFormat.leaderStyle);
    }
    handleSharedLayoutPatch(
      {
        tocLeaderStyle: enabled ? activeTocLeaderStyle : 'none',
      },
      0,
    );
  };

  const handlePatchTocLevel = (
    level: 1 | 2 | 3,
    key: keyof BookTocLevelsConfig,
    patch: Partial<{ visible: boolean; indentMm: number }>,
  ) => {
    const currentLevel = resolvedTocFormat.levels[level];
    const nextLevels: BookTocLevelsConfig = {
      level1: { ...resolvedTocFormat.levels[1] },
      level2: { ...resolvedTocFormat.levels[2] },
      level3: { ...resolvedTocFormat.levels[3] },
      [key]: {
        visible: patch.visible ?? currentLevel.visible,
        indentMm: patch.indentMm ?? currentLevel.indentMm,
      },
    };
    handleSharedLayoutPatch({ tocLevels: nextLevels }, 0);
  };

  const isReadOnly = !canEdit;
  const isDisabled = !canEdit || (!isExternallyControlled && !layoutRecord);

  const activePresetName =
    BOOK_STYLE_PRESETS.find((p) => p.id === activePresetId)?.name ?? '现代横排';
  const currentPaperSizeLabel =
    allowedPaperSizes.find((opt) => opt.id === currentPaperSize)?.label ??
    currentPaperSize;
  const currentBorderLabel =
    PAGE_BORDER_STYLE_OPTIONS.find((opt) => opt.value === currentBorder)
      ?.label ?? currentBorder;
  const currentHeaderLabel =
    HEADER_STYLE_OPTIONS.find((opt) => opt.value === currentHeader)?.label ??
    currentHeader;
  const currentPageNumLabel =
    PAGE_NUMBER_OPTIONS.find((opt) => opt.value === currentPageNum)?.label ??
    currentPageNum;
  const currentTocPageNumLabel =
    TOC_PAGE_NUMBER_STYLE_PILLS.find(
      (opt) => opt.value === currentTocPageNumStyle,
    )?.label ?? currentTocPageNumStyle;
  const currentGenBorderLabel =
    GENERATION_TITLE_BORDER_STYLE_OPTIONS.find(
      (opt) => opt.value === currentGenBorder,
    )?.label ?? currentGenBorder;

  const openChoiceDrill = (
    id: string,
    title: string,
    initialValue: string,
    options: ReadonlyArray<{
      value: string;
      label: string;
      description?: string;
      preview?: React.ReactNode;
    }>,
    onSelect: (value: string) => void,
    subtitle?: string,
  ) => {
    if (!drill) return;
    drill.openDrill({
      id,
      title,
      render: () => (
        <BookInspectorChoiceSubView
          title={title}
          subtitle={subtitle}
          initialValue={initialValue}
          options={options}
          disabled={isDisabled}
          onSelect={onSelect}
        />
      ),
    });
  };

  const content = (
    <div
      data-testid={`book-inline-family-layout-${mode}`}
      className="flex flex-col gap-5 min-w-0"
    >
      {visibleSaveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
        >
          <span>{visibleSaveError.message}</span>
          {visibleSaveError.canRefresh && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRefreshLatest}
              className="h-6 px-2 text-[11.5px]"
            >
              刷新
            </Button>
          )}
        </div>
      )}

      {sectionPageCount !== undefined && mode !== 'global' && (
        <div className="flex items-center justify-between min-h-[28px] text-[12.5px]">
          <span className="text-[#6A7184] dark:text-muted-foreground">本节页数</span>
          <span className="text-[#1F293A] dark:text-foreground tabular-nums font-medium">
            {sectionPageCount} 页
          </span>
        </div>
      )}

      {(mode === 'global' || mode === 'general') && (
        <>
          <InspectorSection title="版式体例">
            <InspectorPropertyRow label="标准体例">
              {drill ? (
                <InspectorDrillButton
                  readOnly={isReadOnly}
                  testId="inline-preset-group-style"
                  ariaLabel="标准体例"
                  value={activePresetName}
                  disabled={isDisabled}
                  onClick={() =>
                    openChoiceDrill(
                      'inline-preset-style',
                      '标准体例',
                      activePresetId,
                      BOOK_STYLE_PRESETS.map((preset) => ({
                        value: preset.id,
                        label: preset.name,
                        description: preset.description,
                      })),
                      (val) => handleSwitchPreset(val as BookStylePresetId),
                      '一键切换全书传统或现代谱书体例',
                    )
                  }
                />
              ) : (
                <FormSelect
                  readOnly={isReadOnly}
                  size="sm"
                  aria-label="标准体例"
                  disabled={isDisabled}
                  value={activePresetId}
                  onValueChange={(val) =>
                    handleSwitchPreset(val as BookStylePresetId)
                  }
                  className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                  options={BOOK_STYLE_PRESETS.map((preset) => ({
                    value: preset.id,
                    label: preset.name,
                  }))}
                />
              )}
            </InspectorPropertyRow>

            <InspectorPropertyRow label="装订方式">
              <InspectorSegmentedControl
                readOnly={isReadOnly}
                testId="inline-preset-group-binding"
                ariaLabel="装订方式"
                disabled={isDisabled}
                value={currentBinding}
                options={BINDING_PILLS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                  testId: `inline-preset-binding-${opt.value}`,
                }))}
                onChange={(val) =>
                  handlePatchPresetOption({ bindingStyle: val })
                }
              />
            </InspectorPropertyRow>

            <InspectorPropertyRow label="纸张尺寸">
              {drill ? (
                <InspectorDrillButton
                  readOnly={isReadOnly}
                  testId="inline-preset-group-paper-size"
                  ariaLabel="纸张尺寸"
                  value={currentPaperSizeLabel}
                  disabled={isDisabled}
                  onClick={() =>
                    openChoiceDrill(
                      'inline-preset-paper-size',
                      '纸张尺寸',
                      currentPaperSize,
                      allowedPaperSizes.map((opt) => ({
                        value: opt.id,
                        label: opt.label,
                      })),
                      (val) =>
                        handlePatchPresetOption({
                          paperSize: val as BookPaperSize,
                        }),
                    )
                  }
                />
              ) : (
                <FormSelect
                  readOnly={isReadOnly}
                  size="sm"
                  aria-label="纸张尺寸"
                  disabled={isDisabled}
                  value={currentPaperSize}
                  onValueChange={(val) =>
                    handlePatchPresetOption({
                      paperSize: val as BookPaperSize,
                    })
                  }
                  className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                  options={allowedPaperSizes.map((opt) => ({
                    value: opt.id,
                    label: opt.label,
                  }))}
                />
              )}
            </InspectorPropertyRow>

            <InspectorPropertyRow label="页边距">
              <InspectorDrillButton
                readOnly={isReadOnly}
                testId="inline-custom-page-margins-trigger"
                ariaLabel="自定义页边距"
                disabled={isDisabled}
                value={(() => {
                  if (!composedLayout.customPageMargins) return '默认';
                  const clamped = clampCustomPageMarginsMm(
                    composedLayout.customPageMargins,
                    resolvePaperDimensionsMm(composedLayout.paperSize),
                  );
                  return `自定义（${formatCustomPageMarginsSummary(clamped)}）`;
                })()}
                onClick={() => setMarginDialogOpen(true)}
              />
            </InspectorPropertyRow>

            <InspectorPropertyRow label="页面边框">
              {drill ? (
                <InspectorDrillButton
                  readOnly={isReadOnly}
                  testId="inline-preset-group-border"
                  ariaLabel="页面边框"
                  value={currentBorderLabel}
                  disabled={isDisabled}
                  onClick={() =>
                    openChoiceDrill(
                      'inline-preset-border',
                      '页面边框',
                      currentBorder,
                      PAGE_BORDER_STYLE_OPTIONS.map((opt) => ({
                        value: opt.value,
                        label: opt.label,
                        description: opt.desc,
                      })),
                      (val) =>
                        handlePatchPresetOption({
                          borderStyle: val as BookBorderStyle,
                        }),
                    )
                  }
                />
              ) : (
                <FormSelect
                  readOnly={isReadOnly}
                  size="sm"
                  aria-label="页面边框"
                  disabled={isDisabled}
                  value={currentBorder}
                  onValueChange={(val) =>
                    handlePatchPresetOption({
                      borderStyle: val as BookBorderStyle,
                    })
                  }
                  className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                  options={PAGE_BORDER_STYLE_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              )}
            </InspectorPropertyRow>

            <InspectorPropertyRow label="页眉样式">
              {drill ? (
                <InspectorDrillButton
                  readOnly={isReadOnly}
                  testId="inline-preset-group-header"
                  ariaLabel="页眉样式"
                  value={currentHeaderLabel}
                  disabled={isDisabled}
                  onClick={() =>
                    openChoiceDrill(
                      'inline-preset-header',
                      '页眉样式',
                      currentHeader,
                      HEADER_STYLE_OPTIONS.map((opt) => ({
                        value: opt.value,
                        label: opt.label,
                      })),
                      (val) =>
                        handlePatchPresetOption({
                          headerStyle: val as BookLayoutConfig['headerStyle'],
                        }),
                    )
                  }
                />
              ) : (
                <FormSelect
                  readOnly={isReadOnly}
                  size="sm"
                  aria-label="页眉样式"
                  disabled={isDisabled}
                  value={currentHeader}
                  onValueChange={(val) =>
                    handlePatchPresetOption({
                      headerStyle: val as BookLayoutConfig['headerStyle'],
                    })
                  }
                  className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                  options={HEADER_STYLE_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              )}
            </InspectorPropertyRow>

            <InspectorSwitchRow
              readOnly={isReadOnly}
              id="inline-header-show-hall"
              label="显示堂号"
              testId="header-show-hall-switch"
              disabled={isDisabled}
              checked={Boolean(composedLayout.showHallName)}
              onCheckedChange={(checked) =>
                handleSharedLayoutPatch({ showHallName: checked }, 0)
              }
            />

            <InspectorPropertyRow label="页码样式">
              {drill ? (
                <InspectorDrillButton
                  readOnly={isReadOnly}
                  testId="inline-preset-group-page-num"
                  ariaLabel="页码样式"
                  value={currentPageNumLabel}
                  disabled={isDisabled}
                  onClick={() =>
                    openChoiceDrill(
                      'inline-preset-page-num',
                      '页码样式',
                      currentPageNum,
                      PAGE_NUMBER_OPTIONS.map((opt) => ({
                        value: opt.value,
                        label: opt.label,
                      })),
                      (val) =>
                        handlePatchPresetOption({
                          pageNumberStyle:
                            val as BookLayoutConfig['pageNumberStyle'],
                        }),
                    )
                  }
                />
              ) : (
                <FormSelect
                  readOnly={isReadOnly}
                  size="sm"
                  aria-label="页码样式"
                  disabled={isDisabled}
                  value={currentPageNum}
                  onValueChange={(val) =>
                    handlePatchPresetOption({
                      pageNumberStyle:
                        val as BookLayoutConfig['pageNumberStyle'],
                    })
                  }
                  className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                  options={PAGE_NUMBER_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              )}
            </InspectorPropertyRow>
          </InspectorSection>

          <BookTypographySection />

          <CustomPageMarginsDialog
            open={marginDialogOpen}
            layout={composedLayout}
            onOpenChange={setMarginDialogOpen}
            onConfirm={(nextMargins) =>
              handleSharedLayoutPatch({ customPageMargins: nextMargins }, 0)
            }
            onResetDefault={() =>
              handleSharedLayoutPatch({ customPageMargins: undefined }, 0)
            }
          />
        </>
      )}

      {mode === 'style' && (
        <BookTypographySection />
      )}

      {mode === 'toc' && (
        <>
          <InspectorSection title="目录内容">
            <InspectorSegmentedControl
              readOnly={isReadOnly}
              testId="inline-toc-group-visibility"
              ariaLabel="目录内容"
              disabled={isDisabled}
              value={currentShowToc ? 'show' : 'hide'}
              options={TOC_VISIBILITY_PILLS.map((opt) => ({
                value: opt.key,
                label: opt.label,
                testId: `inline-toc-visibility-${opt.key}`,
              }))}
              onChange={(key) =>
                handleSharedLayoutPatch({ showToc: key === 'show' }, 0)
              }
            />
          </InspectorSection>

          <div
            data-testid="inline-toc-style-section"
            aria-disabled={!currentShowToc ? 'true' : undefined}
            className={cn(
              'flex flex-col gap-5 transition-opacity',
              !currentShowToc && 'opacity-55',
            )}
          >
{isReadOnly ? (
              <>
                <InspectorSection
                  title="格式设置"
                  testId="inline-toc-group-format"
                >
                  <InspectorPropertyRow label="目录格式">
                    <InspectorReadOnlyField
                      testId={
                        isTocLeaderEnabled
                          ? 'inline-toc-preset-dotted'
                          : 'inline-toc-preset-plain'
                      }
                      ariaLabel="目录格式"
                      value={isTocLeaderEnabled ? '点线' : '纯文本'}
                    />
                  </InspectorPropertyRow>
                  <InspectorPropertyRow label="显示页码">
                    <InspectorReadOnlyField
                      testId="inline-toc-show-page-numbers"
                      ariaLabel="显示页码"
                      value={resolvedTocFormat.showPageNumbers ? '开启' : '关闭'}
                    />
                  </InspectorPropertyRow>
                  <InspectorPropertyRow label="前导符">
                    <InspectorReadOnlyField
                      testId="inline-toc-leader-style"
                      ariaLabel="前导符"
                      value={
                        isTocLeaderEnabled
                          ? (TOC_LEADER_STYLE_OPTIONS.find(
                              (opt) => opt.value === activeTocLeaderStyle,
                            )?.label ?? '开启')
                          : '关闭'
                      }
                    />
                  </InspectorPropertyRow>
                  <InspectorPropertyRow label="目录排向">
                    <InspectorReadOnlyField
                      testId="inline-toc-group-direction"
                      ariaLabel="目录排向"
                      value={
                        DIRECTION_PILLS.find(
                          (opt) => opt.value === currentTocStyle,
                        )?.label ?? ''
                      }
                    />
                  </InspectorPropertyRow>
                  <InspectorPropertyRow label="页码样式">
                    <InspectorReadOnlyField
                      testId="inline-toc-group-page-num"
                      ariaLabel="页码样式"
                      value={currentTocPageNumLabel}
                    />
                  </InspectorPropertyRow>
                </InspectorSection>

                <InspectorSection
                  title="标题级别"
                  testId="inline-toc-group-levels"
                >
                  {TOC_HEADING_LEVELS.map((item) => {
                    const levelSpec = resolvedTocFormat.levels[item.level];
                    return (
                      <InspectorPropertyRow key={item.key} label={item.label}>
                        <InspectorReadOnlyField
                          testId={`inline-toc-level-${item.level}`}
                          ariaLabel={item.label}
                          value={
                            levelSpec.visible
                              ? `显示 · 缩进 ${levelSpec.indentMm}mm`
                              : '隐藏'
                          }
                        />
                      </InspectorPropertyRow>
                    );
                  })}
                </InspectorSection>
              </>
            ) : (
              <>
            <InspectorSection
              title="格式设置"
              testId="inline-toc-group-format"
            >
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    { key: 'plain', label: '纯文本', active: !isTocLeaderEnabled },
                    { key: 'dotted', label: '点线', active: isTocLeaderEnabled },
                  ] as const
                ).map((card) => (
                  <button
                    key={card.key}
                    type="button"
                    data-testid={`inline-toc-preset-${card.key}`}
                    aria-pressed={card.active}
                    disabled={isDisabled || !currentShowToc}
                    onClick={() => handleSelectTocPreset(card.key)}
                    className={cn(
                      'flex flex-col items-center gap-1.5 rounded-[10px] border px-2 py-2.5 text-[12px] font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50',
                      card.active
                        ? 'border-primary bg-primary/[0.04] text-primary ring-1 ring-primary/20'
                        : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#374151] dark:text-foreground hover:border-primary/40',
                    )}
                  >
                    <TocFormatPresetThumbnail variant={card.key} />
                    <span>{card.label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2.5 min-h-[32px]">
                <Checkbox
                  id="inline-toc-show-page-numbers"
                  data-testid="inline-toc-show-page-numbers"
                  checked={resolvedTocFormat.showPageNumbers}
                  disabled={isDisabled || !currentShowToc}
                  onCheckedChange={(checked) =>
                    handleSharedLayoutPatch(
                      { tocShowPageNumbers: checked === true },
                      0,
                    )
                  }
                />
                <label
                  htmlFor="inline-toc-show-page-numbers"
                  className="text-[13px] font-medium text-[#1F293A] dark:text-foreground select-none cursor-pointer"
                >
                  显示页码
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 min-h-[32px]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Checkbox
                    id="inline-toc-show-leader"
                    data-testid="inline-toc-show-leader"
                    checked={isTocLeaderEnabled}
                    disabled={
                      isDisabled ||
                      !currentShowToc ||
                      !resolvedTocFormat.showPageNumbers
                    }
                    onCheckedChange={(checked) =>
                      handleToggleTocLeader(checked === true)
                    }
                  />
                  <label
                    htmlFor="inline-toc-show-leader"
                    className={cn(
                      'text-[13px] font-medium text-[#1F293A] dark:text-foreground select-none cursor-pointer truncate',
                      !resolvedTocFormat.showPageNumbers && 'opacity-50',
                    )}
                  >
                    显示制表符前导符
                  </label>
                </div>
                <select
                  aria-label="制表符前导符样式"
                  data-testid="inline-toc-leader-style"
                  disabled={
                    isDisabled ||
                    !currentShowToc ||
                    !resolvedTocFormat.showPageNumbers ||
                    !isTocLeaderEnabled
                  }
                  value={activeTocLeaderStyle}
                  onChange={(e) => {
                    const nextStyle = e.target.value as Exclude<
                      BookTocLeaderStyle,
                      'none'
                    >;
                    setLastActiveTocLeader(nextStyle);
                    handleSharedLayoutPatch({ tocLeaderStyle: nextStyle }, 0);
                  }}
                  className="h-8 w-[108px] shrink-0 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2 font-mono text-[12px] tracking-wider text-[#1F293A] dark:text-foreground focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:opacity-50"
                >
                  {TOC_LEADER_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <InspectorPropertyRow label="目录排向">
                <InspectorSegmentedControl
                  readOnly={isReadOnly}
                  testId="inline-toc-group-direction"
                  ariaLabel="目录排向"
                  disabled={isDisabled || !currentShowToc}
                  value={currentTocStyle}
                  options={DIRECTION_PILLS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                    testId: `inline-toc-direction-${opt.value}`,
                  }))}
                  onChange={(val) =>
                    handleSharedLayoutPatch({ tocStyle: val }, 0)
                  }
                />
              </InspectorPropertyRow>

              <InspectorPropertyRow label="页码样式">
                {drill ? (
                  <InspectorDrillButton
                    readOnly={isReadOnly}
                    testId="inline-toc-group-page-num"
                    ariaLabel="页码样式"
                    value={currentTocPageNumLabel}
                    disabled={
                      isDisabled ||
                      !currentShowToc ||
                      !resolvedTocFormat.showPageNumbers
                    }
                    onClick={() =>
                      openChoiceDrill(
                        'inline-toc-page-num',
                        '目录页码样式',
                        currentTocPageNumStyle,
                        TOC_PAGE_NUMBER_STYLE_PILLS.map((opt) => ({
                          value: opt.value,
                          label: opt.label,
                        })),
                        (val) =>
                          handleSharedLayoutPatch(
                            {
                              tocPageNumberStyle:
                                val as BookTocPageNumberStyle,
                            },
                            0,
                          ),
                      )
                    }
                  />
                ) : (
                  <FormSelect
                    readOnly={isReadOnly}
                    size="sm"
                    aria-label="页码样式"
                    disabled={
                      isDisabled ||
                      !currentShowToc ||
                      !resolvedTocFormat.showPageNumbers
                    }
                    value={currentTocPageNumStyle}
                    onValueChange={(val) =>
                      handleSharedLayoutPatch(
                        { tocPageNumberStyle: val as BookTocPageNumberStyle },
                        0,
                      )
                    }
                    className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                    options={TOC_PAGE_NUMBER_STYLE_PILLS.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                  />
                )}
              </InspectorPropertyRow>
            </InspectorSection>

            <InspectorSection
              title="标题级别"
              testId="inline-toc-group-levels"
            >
              <div className="flex items-center justify-between text-[12px] font-medium text-muted-foreground pb-0.5">
                <span>文档标题</span>
                <span>缩进</span>
              </div>
              {TOC_HEADING_LEVELS.map((item) => {
                const levelSpec = resolvedTocFormat.levels[item.level];
                const indentOptions = TOC_INDENT_OPTIONS_MM.includes(
                  levelSpec.indentMm as (typeof TOC_INDENT_OPTIONS_MM)[number],
                )
                  ? [...TOC_INDENT_OPTIONS_MM]
                  : [...TOC_INDENT_OPTIONS_MM, levelSpec.indentMm].sort(
                      (a, b) => a - b,
                    );
                return (
                  <div
                    key={item.key}
                    data-testid={`inline-toc-level-${item.level}`}
                    className="flex items-center justify-between gap-2 min-h-[34px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        id={`inline-toc-level-${item.level}-visible`}
                        data-testid={`inline-toc-level-${item.level}-visible`}
                        checked={levelSpec.visible}
                        disabled={isDisabled || !currentShowToc}
                        onCheckedChange={(checked) =>
                          handlePatchTocLevel(item.level, item.key, {
                            visible: checked === true,
                          })
                        }
                      />
                      <label
                        htmlFor={`inline-toc-level-${item.level}-visible`}
                        className="text-[13px] font-medium text-[#1F293A] dark:text-foreground select-none cursor-pointer"
                      >
                        {item.label}
                      </label>
                    </div>
                    <select
                      aria-label={`${item.label}缩进`}
                      data-testid={`inline-toc-level-${item.level}-indent`}
                      disabled={
                        isDisabled || !currentShowToc || !levelSpec.visible
                      }
                      value={String(levelSpec.indentMm)}
                      onChange={(e) =>
                        handlePatchTocLevel(item.level, item.key, {
                          indentMm: Number(e.target.value),
                        })
                      }
                      className="h-8 w-[92px] shrink-0 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2 text-[12.5px] font-medium text-[#1F293A] dark:text-foreground tabular-nums focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:opacity-50"
                    >
                      {indentOptions.map((mm) => (
                        <option key={mm} value={String(mm)}>
                          {mm}mm
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </InspectorSection>
              </>
            )}
          </div>
        </>
      )}

      {mode === 'index' && (
        <>
          <InspectorSection title="排布方式">
            <InspectorPropertyRow label="检索表排向">
              <InspectorSegmentedControl
                readOnly={isReadOnly}
                testId="inline-index-group-direction"
                ariaLabel="检索表排向"
                disabled={isDisabled}
                value={currentIndexTableStyle}
                options={DIRECTION_PILLS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                  testId: `inline-index-direction-${opt.value}`,
                }))}
                onChange={(val) =>
                  handleSharedLayoutPatch({ indexTableStyle: val }, 0)
                }
              />
            </InspectorPropertyRow>
          </InspectorSection>

          <BookIndexTableLayoutSection />
        </>
      )}

      {mode === 'lineage_tree' && (
        <>
          <InspectorSection title="图谱样式">
            <InspectorPropertyRow label="排布方向">
              <InspectorSegmentedControl
                readOnly={isReadOnly}
                testId="inline-preset-group-tree-direction"
                ariaLabel="世系图排布方向"
                disabled={isDisabled}
                value={treeDirection}
                options={LINEAGE_TREE_DIRECTION_OPTIONS}
                onChange={(val) =>
                  handlePatchPresetOption({
                    lineageTreeStyle: val as BookWritingDirection,
                  })
                }
              />
            </InspectorPropertyRow>

            <InspectorPropertyRow label="每页世数">
              {variantSpec.allowedGenerations.length <= 3 ? (
                <InspectorSegmentedControl
                  readOnly={isReadOnly}
                  testId="inline-preset-group-generations"
                  ariaLabel="世系图世数"
                  disabled={isDisabled}
                  value={String(currentGenerations)}
                  options={variantSpec.allowedGenerations.map((g) => ({
                    value: String(g),
                    label: GEN_NUM_LABELS[g] ?? `${g}世`,
                    testId: `inline-preset-gen-${g}`,
                  }))}
                  onChange={(val) =>
                    handlePatchPresetOption({
                      lineageTreeGenerations: Number(val),
                    })
                  }
                />
              ) : (
                <div data-testid="inline-preset-group-generations">
                  <FormSelect
                    readOnly={isReadOnly}
                    size="sm"
                    aria-label="世系图世数"
                    disabled={isDisabled}
                    value={String(currentGenerations)}
                    onValueChange={(val) =>
                      handlePatchPresetOption({
                        lineageTreeGenerations: Number(val),
                      })
                    }
                    className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                    options={variantSpec.allowedGenerations.map((g) => ({
                      value: String(g),
                      label: GEN_NUM_LABELS[g] ?? `${g}世`,
                    }))}
                  />
                </div>
              )}
            </InspectorPropertyRow>

            <InspectorPropertyRow label="图谱样式">
              {variantList.length <= 3 ? (
                <InspectorSegmentedControl
                  readOnly={isReadOnly}
                  testId="inline-preset-group-tree-variant"
                  ariaLabel="图谱样式"
                  disabled={isDisabled}
                  value={currentVariant}
                  options={variantList.map((item) => ({
                    value: item.value,
                    label: item.shortLabel,
                    testId: `inline-preset-variant-${item.value}`,
                  }))}
                  onChange={(val) =>
                    handlePatchPresetOption({
                      lineageTreeVariant: val as BookLineageTreeVariant,
                    })
                  }
                />
              ) : (
                <div data-testid="inline-preset-group-tree-variant">
                  <FormSelect
                    readOnly={isReadOnly}
                    size="sm"
                    aria-label="图谱样式"
                    disabled={isDisabled}
                    value={currentVariant}
                    onValueChange={(val) =>
                      handlePatchPresetOption({
                        lineageTreeVariant: val as BookLineageTreeVariant,
                      })
                    }
                    className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                    options={variantList.map((item) => ({
                      value: item.value,
                      label: item.shortLabel,
                    }))}
                  />
                </div>
              )}
            </InspectorPropertyRow>

            <InspectorPropertyRow label="垂丝线颜色">
              <InspectorSegmentedControl
                readOnly={isReadOnly}
                testId="inline-preset-group-line-color"
                ariaLabel="垂丝线颜色"
                disabled={isDisabled}
                value={currentLineColor}
                options={LINEAGE_LINE_COLOR_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                  testId: `inline-preset-line-color-${opt.value}`,
                }))}
                onChange={(val) =>
                  handlePatchPresetOption({
                    lineageLineColor: val as BookLineageLineColor,
                  })
                }
              />
            </InspectorPropertyRow>

            <InspectorPropertyRow label="显示人物页码">
              <div data-testid="inline-preset-group-person-page-ref">
                <FormSelect
                  readOnly={isReadOnly}
                  size="sm"
                  aria-label="显示人物页码"
                  disabled={isDisabled}
                  value={currentPersonPageRef}
                  onValueChange={(val) =>
                    handlePatchPresetOption({
                      lineagePersonPageRef: val as BookLineagePersonPageRef,
                    })
                  }
                  className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                  options={LINEAGE_PERSON_PAGE_REF_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              </div>
            </InspectorPropertyRow>
          </InspectorSection>

          <BookLineageTreeLayoutSection />
        </>
      )}

      {mode === 'lineage_table' && (
        <>
          <InspectorSection title="行传体式">
            <InspectorPropertyRow label="行传样式">
              <InspectorSegmentedControl
                readOnly={isReadOnly}
                testId="inline-preset-group-register-style"
                ariaLabel="行传样式"
                disabled={isDisabled}
                value={currentRegisterStyle}
                options={REGISTER_STYLE_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                  testId: `inline-preset-register-${opt.value}`,
                }))}
                onChange={(val) =>
                  handlePatchPresetOption({
                    registerStyle: val as BookRegisterStyle,
                  })
                }
              />
            </InspectorPropertyRow>

            {currentRegisterStyle === 'euler_grid' && (
              <InspectorPropertyRow label="图录形态">
                <InspectorSegmentedControl
                  readOnly={isReadOnly}
                  testId="inline-preset-group-euler-mode"
                  ariaLabel="图录形态"
                  disabled={isDisabled}
                  value={currentEulerChartMode}
                  options={EULER_CHART_MODE_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                    testId: `inline-preset-euler-mode-${opt.value}`,
                  }))}
                  onChange={(val) =>
                    handlePatchPresetOption({
                      eulerChartMode: val as BookEulerChartMode,
                    })
                  }
                />
              </InspectorPropertyRow>
            )}

            <InspectorPropertyRow label="世数边框">
              {drill ? (
                <InspectorDrillButton
                  readOnly={isReadOnly}
                  testId="inline-preset-group-gen-border"
                  ariaLabel="世数边框"
                  value={currentGenBorderLabel}
                  disabled={isDisabled}
                  onClick={() =>
                    openChoiceDrill(
                      'inline-preset-gen-border',
                      '世数边框',
                      currentGenBorder,
                      GENERATION_TITLE_BORDER_STYLE_OPTIONS.map((opt) => ({
                        value: opt.value,
                        label: opt.label,
                        preview: (
                          <div className="w-[108px]">
                            <GenerationTitlePlaque
                              styleId={opt.value}
                              label={opt.label}
                              orientation="horizontal"
                              size="picker"
                            />
                          </div>
                        ),
                      })),
                      (val) =>
                        handlePatchPresetOption({
                          generationTitleBorderStyle:
                            val as BookGenerationTitleBorderStyle,
                        }),
                    )
                  }
                />
              ) : (
                <FormSelect
                  readOnly={isReadOnly}
                  size="sm"
                  aria-label="世数边框"
                  disabled={isDisabled}
                  value={currentGenBorder}
                  onValueChange={(val) =>
                    handlePatchPresetOption({
                      generationTitleBorderStyle:
                        val as BookGenerationTitleBorderStyle,
                    })
                  }
                  className="w-full h-8 rounded-[8px] border-[#E7E7E9] bg-white dark:bg-card"
                  options={GENERATION_TITLE_BORDER_STYLE_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              )}
            </InspectorPropertyRow>

            <InspectorPropertyRow label="显示照片">
              <InspectorSegmentedControl
                readOnly={isReadOnly}
                testId="inline-preset-group-photo"
                ariaLabel="显示照片"
                disabled={isDisabled}
                value={currentPhoto}
                options={PHOTO_DISPLAY_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: PHOTO_SHORT_LABELS[opt.value],
                  testId: `inline-preset-photo-${opt.value}`,
                }))}
                onChange={(val) =>
                  handlePatchPresetOption({
                    photoDisplayMode: val as BookPhotoDisplayMode,
                  })
                }
              />
            </InspectorPropertyRow>
          </InspectorSection>

          <BookLineageTableLayoutSection />
        </>
      )}
    </div>
  );

  const wrappedContent = (
    <BookLayoutSettingsProvider
      embedded
      sharedOnly
      book={panelBook}
      onLayoutPatch={(patch) => handleSharedLayoutPatch(patch)}
      disabled={isDisabled}
    >
      {content}
    </BookLayoutSettingsProvider>
  );

  // `global` / `frameless` 嵌入在外部滚动容器内，无需再套内层滚动容器
  if (mode === 'global' || frameless) {
    return (
      <div data-testid="book-context-family-style-editor">{wrappedContent}</div>
    );
  }

  return (
    <div
      data-testid="book-context-family-style-editor"
      className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 bg-white dark:bg-background"
    >
      {wrappedContent}
    </div>
  );
};
