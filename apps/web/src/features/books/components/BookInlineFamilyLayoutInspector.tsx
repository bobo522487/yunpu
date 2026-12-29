import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  composeBookLayoutConfig,
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  type BookBorderStyle,
  type BookEulerChartMode,
  type BookFontFamily,
  type BookGenerationTitleBorderStyle,
  type BookLineageTreeVariant,
  type BookPaperSize,
  type BookPhotoDisplayMode,
  type BookPresetProfileInput,
  type BookRegisterStyle,
  type BookStylePresetId,
  type BookTocPageNumberStyle,
  type BookTocTypography,
  type BookWritingDirection,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import {
  InspectorDrillButton,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSegmentedControl,
} from '@/components/ui/inspector-primitives';
import { cn } from '@/lib/utils';
import { ApiError, errorMessage } from '../../../lib/api';
import { updateFamilyLayoutConfig } from '../../dashboard/api';
import { classifyFamilyMutationError } from '../../dashboard/familyMutationError';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
} from '../../dashboard/queries';
import { useAutoSaveQueue } from '../../project/hooks/useAutoSaveQueue';
import {
  BOOK_STYLE_PRESETS,
  EULER_CHART_MODE_OPTIONS,
  FONT_OPTIONS,
  GENERATION_TITLE_BORDER_STYLE_OPTIONS,
  getLineageTreeVariantSpec,
  HEADER_STYLE_OPTIONS,
  LINEAGE_TREE_VARIANT_MATRIX,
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
import { invalidateBooksList } from '../queries';
import type { BookLayoutConfig, BookRecord } from '../types';
import {
  getAllowedPaperSizesForBinding,
  resolveBindingChangePatch,
} from '../workbench/bookStyleWorkbenchModel';
import {
  resolveTocPageNumberStyle,
  resolveTocTypography,
} from '../domain/bookTypesettingSpec';
import { BookLayoutSettingsPanel } from './BookLayoutSettingsPanel';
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

const TOC_TYPOGRAPHY_SLOTS: ReadonlyArray<{
  key: keyof BookTocTypography;
  label: string;
}> = [
  { key: 'title', label: '标题' },
  { key: 'chapter', label: '章节' },
  { key: 'entry', label: '条目' },
];

const TOC_FONT_SIZE_OPTIONS = [
  10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32,
] as const;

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
  const queryClient = useQueryClient();
  const layoutQuery = useFamilyLayoutConfigQuery(
    isExternallyControlled ? null : projectId,
  );
  const drill = useBookInspectorDrill();
  const layoutRecord = layoutQuery.data;

  const [saveError, setSaveError] = useState<{
    projectId: string;
    message: string;
    canRefresh: boolean;
  } | null>(null);
  const [draftState, setDraftState] = useState<{
    projectId: string;
    layout: FamilyLayoutConfigInput;
  } | null>(null);

  const layoutVersionRef = useRef<number>(layoutRecord?.version ?? 1);
  useEffect(() => {
    if (layoutRecord?.version !== undefined) {
      layoutVersionRef.current = layoutRecord.version;
    }
  }, [layoutRecord?.version]);

  const serverLayout = useMemo<FamilyLayoutConfigInput>(
    () =>
      layoutRecord?.layoutConfig
        ? extractFamilyLayoutConfig(layoutRecord.layoutConfig)
        : { ...DEFAULT_FAMILY_LAYOUT },
    [layoutRecord],
  );

  const currentLayout = isExternallyControlled
    ? externalLayout
    : draftState && draftState.projectId === projectId
      ? draftState.layout
      : serverLayout;

  const familyLayoutRef = useRef(currentLayout);
  familyLayoutRef.current = currentLayout;

  const visibleSaveError =
    saveError && saveError.projectId === projectId ? saveError : null;

  const persistLayout = useCallback(
    async (nextLayout: FamilyLayoutConfigInput): Promise<boolean> => {
      if (!canEdit || !layoutRecord) return true;
      setSaveError(null);
      try {
        const updated = await updateFamilyLayoutConfig(projectId, {
          version: layoutVersionRef.current,
          layoutConfig: nextLayout,
        });
        layoutVersionRef.current = updated.version;
        queryClient.setQueryData(
          dashboardKeys.familyLayoutConfig(projectId),
          updated,
        );
        setDraftState((prev) => (prev?.projectId === projectId ? null : prev));
        void Promise.all([
          invalidateBooksList(queryClient, projectId),
          invalidateVisibleProjects(queryClient),
          queryClient.invalidateQueries({
            queryKey: dashboardKeys.project(projectId),
          }),
        ]);
        return true;
      } catch (err) {
        const classified = classifyFamilyMutationError(
          err instanceof ApiError ? err.code : undefined,
          '家族体例设置已被他人修改，请刷新后重试',
        );
        setSaveError({
          projectId,
          message:
            classified.kind === 'version_conflict'
              ? classified.message
              : errorMessage(err),
          canRefresh: classified.kind === 'version_conflict',
        });
        return false;
      }
    },
    [canEdit, layoutRecord, projectId, queryClient],
  );

  const autoSave = useAutoSaveQueue(persistLayout);
  const scheduleAutoSave = autoSave.schedule;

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
      setDraftState({ projectId, layout: next });
      scheduleAutoSave(next, delayMs);
    },
    [isExternallyControlled, onExternalLayoutChange, projectId, scheduleAutoSave],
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
    autoSave.cancel();
    setDraftState(null);
    setSaveError(null);
    void layoutQuery.refetch();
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
    currentLayout.lineageTreeStyle === 'vertical' ||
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
  const resolvedTocTypo = useMemo(
    () => resolveTocTypography(composedLayout),
    [composedLayout],
  );
  const currentIndexTableStyle: BookWritingDirection =
    composedLayout.indexTableStyle ?? 'horizontal';

  const handlePatchTocTypography = useCallback(
    (
      slot: keyof BookTocTypography,
      patch: Partial<{ fontFamily: BookFontFamily; fontSizePt: number }>,
    ) => {
      const currentSlot = resolvedTocTypo[slot];
      const nextTocTypo: BookTocTypography = {
        ...currentLayout.tocTypography,
        [slot]: {
          fontFamily: patch.fontFamily ?? currentSlot.fontFamily,
          fontSizePt: patch.fontSizePt ?? currentSlot.fontSizePt,
        },
      };
      handleSharedLayoutPatch({ tocTypography: nextTocTypo }, 0);
    },
    [currentLayout.tocTypography, handleSharedLayoutPatch, resolvedTocTypo],
  );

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

            <InspectorPropertyRow label="页面边框">
              {drill ? (
                <InspectorDrillButton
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

            <InspectorPropertyRow label="页码样式">
              {drill ? (
                <InspectorDrillButton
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

          <BookLayoutSettingsPanel
            embedded
            sharedOnly
            visibleSections={mode === 'general' ? ['general'] : ['general', 'style']}
            book={panelBook}
            onLayoutPatch={(patch) => handleSharedLayoutPatch(patch)}
            disabled={isDisabled}
          />
        </>
      )}

      {mode === 'style' && (
        <BookLayoutSettingsPanel
          embedded
          sharedOnly
          visibleSections={['style']}
          book={panelBook}
          onLayoutPatch={(patch) => handleSharedLayoutPatch(patch)}
          disabled={isDisabled}
        />
      )}

      {mode === 'toc' && (
        <>
          <InspectorSection title="目录内容">
            <InspectorSegmentedControl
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
            <InspectorSection title="目录样式">
              <InspectorPropertyRow label="目录排向">
                <InspectorSegmentedControl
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
                    testId="inline-toc-group-page-num"
                    ariaLabel="页码样式"
                    value={currentTocPageNumLabel}
                    disabled={isDisabled || !currentShowToc}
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
                    size="sm"
                    aria-label="页码样式"
                    disabled={isDisabled || !currentShowToc}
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
              title="字体字号设置"
              testId="inline-toc-group-typography"
            >
              {TOC_TYPOGRAPHY_SLOTS.map((slot) => {
                const slotVal = resolvedTocTypo[slot.key];
                const sizeOptions = TOC_FONT_SIZE_OPTIONS.includes(
                  slotVal.fontSizePt as (typeof TOC_FONT_SIZE_OPTIONS)[number],
                )
                  ? [...TOC_FONT_SIZE_OPTIONS]
                  : [...TOC_FONT_SIZE_OPTIONS, slotVal.fontSizePt].sort(
                      (a, b) => a - b,
                    );
                return (
                  <div
                    key={slot.key}
                    data-testid={`inline-toc-typo-${slot.key}`}
                    className="flex items-center gap-2 min-h-[32px]"
                  >
                    <span className="w-10 shrink-0 text-[13px] font-medium text-[#374151] dark:text-muted-foreground">
                      {slot.label}
                    </span>
                    <select
                      aria-label={`目录${slot.label}字体`}
                      data-testid={`inline-toc-typo-${slot.key}-font`}
                      disabled={isDisabled || !currentShowToc}
                      value={slotVal.fontFamily}
                      onChange={(e) =>
                        handlePatchTocTypography(slot.key, {
                          fontFamily: e.target.value as BookFontFamily,
                        })
                      }
                      className="h-8 min-w-0 flex-1 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2 text-[12.5px] font-medium text-[#1F293A] dark:text-foreground focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:opacity-50"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`目录${slot.label}字号`}
                      data-testid={`inline-toc-typo-${slot.key}-size`}
                      disabled={isDisabled || !currentShowToc}
                      value={slotVal.fontSizePt}
                      onChange={(e) =>
                        handlePatchTocTypography(slot.key, {
                          fontSizePt: Number(e.target.value),
                        })
                      }
                      className="h-8 w-[70px] shrink-0 rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-1.5 text-[12.5px] font-medium text-[#1F293A] dark:text-foreground tabular-nums focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:opacity-50"
                    >
                      {sizeOptions.map((pt) => (
                        <option key={pt} value={pt}>
                          {pt}pt
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </InspectorSection>
          </div>
        </>
      )}

      {mode === 'index' && (
        <>
          <InspectorSection title="排布方式">
            <InspectorPropertyRow label="检索表排向">
              <InspectorSegmentedControl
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

          <BookLayoutSettingsPanel
            embedded
            sharedOnly
            visibleSections={['index']}
            book={panelBook}
            onLayoutPatch={(patch) => handleSharedLayoutPatch(patch)}
            disabled={isDisabled}
          />
        </>
      )}

      {mode === 'lineage_tree' && (
        <>
          <InspectorSection title="图谱样式">
            <InspectorPropertyRow label="每页世数">
              {variantSpec.allowedGenerations.length <= 3 ? (
                <InspectorSegmentedControl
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
          </InspectorSection>

          <BookLayoutSettingsPanel
            embedded
            sharedOnly
            visibleSections={['lineage_tree']}
            book={panelBook}
            onLayoutPatch={(patch) => handleSharedLayoutPatch(patch)}
            disabled={isDisabled}
          />
        </>
      )}

      {mode === 'lineage_table' && (
        <>
          <InspectorSection title="行传体式">
            <InspectorPropertyRow label="行传样式">
              <InspectorSegmentedControl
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

          <BookLayoutSettingsPanel
            embedded
            sharedOnly
            visibleSections={['lineage_table']}
            book={panelBook}
            onLayoutPatch={(patch) => handleSharedLayoutPatch(patch)}
            disabled={isDisabled}
          />
        </>
      )}
    </div>
  );

  // `global` / `frameless` 嵌入在外部滚动容器内，无需再套内层滚动容器
  if (mode === 'global' || frameless) {
    return (
      <div data-testid="book-context-family-style-editor">{content}</div>
    );
  }

  return (
    <div
      data-testid="book-context-family-style-editor"
      className="flex-1 min-h-0 overflow-y-auto px-4 py-4 pb-16 bg-white dark:bg-background"
    >
      {content}
    </div>
  );
};
