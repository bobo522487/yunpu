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

export type InlineFamilyLayoutMode =
  | 'global'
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

const CompactOptionGroup: React.FC<{
  label: string;
  testId: string;
  children: React.ReactNode;
}> = ({ label, testId, children }) => {
  const labelId = `${testId}-label`;
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      data-testid={testId}
      className="space-y-1.5"
    >
      <div
        id={labelId}
        className="text-[11.5px] font-medium text-muted-foreground"
      >
        {label}
      </div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
};

const CompactPill: React.FC<{
  active: boolean;
  disabled?: boolean;
  testId?: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ active, disabled, testId, onClick, children }) => (
  <button
    type="button"
    aria-pressed={active}
    disabled={disabled}
    data-testid={testId}
    onClick={onClick}
    className={cn(
      'inline-flex h-7 items-center justify-center rounded-md border px-2.5 text-[12px] transition-colors cursor-pointer whitespace-nowrap',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed',
      active
        ? 'border-primary bg-primary/8 font-medium text-primary'
        : 'border-border bg-card text-foreground hover:border-foreground/30 hover:bg-accent/50',
    )}
  >
    {children}
  </button>
);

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
> = ({ projectId, book, layout, mode, sectionPageCount, canEdit }) => {
  const queryClient = useQueryClient();
  const layoutQuery = useFamilyLayoutConfigQuery(projectId);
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

  const currentLayout =
    draftState && draftState.projectId === projectId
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

  const handleSwitchPreset = useCallback(
    (presetId: BookStylePresetId) => {
      if (!canEdit || !layoutRecord) return;
      if (resolveBookStylePresetId(familyLayoutRef.current) === presetId) {
        return;
      }
      const next = switchFamilyPresetInstant(familyLayoutRef.current, presetId);
      setDraftState({ projectId, layout: next });
      scheduleAutoSave(next, 0);
    },
    [canEdit, layoutRecord, projectId, scheduleAutoSave],
  );

  const handlePatchPresetOption = useCallback(
    (patch: Partial<BookPresetProfileInput>) => {
      if (!canEdit || !layoutRecord) return;
      const presetId = resolveBookStylePresetId(familyLayoutRef.current);
      const next = patchFamilyPresetOptionInstant(
        familyLayoutRef.current,
        presetId,
        patch,
      );
      setDraftState({ projectId, layout: next });
      scheduleAutoSave(next, 0);
    },
    [canEdit, layoutRecord, projectId, scheduleAutoSave],
  );

  const handleSharedLayoutPatch = useCallback(
    (patch: Partial<BookLayoutConfig>, delayMs = 180) => {
      if (!canEdit || !layoutRecord) return;
      const normalizedPatch: Partial<BookLayoutConfig> = patch.bindingStyle
        ? {
            ...patch,
            ...resolveBindingChangePatch(
              patch.bindingStyle,
              patch.paperSize ?? layout.paperSize,
            ),
          }
        : patch;
      const next = extractFamilyLayoutConfig({
        ...familyLayoutRef.current,
        ...normalizedPatch,
      });
      setDraftState({ projectId, layout: next });
      scheduleAutoSave(next, delayMs);
    },
    [canEdit, layoutRecord, layout.paperSize, projectId, scheduleAutoSave],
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

  const isDisabled = !canEdit || !layoutRecord;

  const content = (
    <div
      data-testid={`book-inline-family-layout-${mode}`}
      className="space-y-4 pb-4"
    >
      {visibleSaveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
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
        <div className="flex items-center justify-between rounded-lg border border-border/60 bg-card px-3 py-2 text-[12px]">
          <span className="text-muted-foreground">本节页数</span>
          <span className="text-foreground tabular-nums font-medium">
            {sectionPageCount} 页
          </span>
        </div>
      )}

      {mode === 'global' && (
        <>
          <div className="space-y-4 rounded-xl border border-border/70 bg-card p-3.5">
            <CompactOptionGroup
              label="标准体例"
              testId="inline-preset-group-style"
            >
              <div className="grid w-full grid-cols-2 gap-1.5">
                {BOOK_STYLE_PRESETS.map((preset) => (
                  <CompactPill
                    key={preset.id}
                    active={activePresetId === preset.id}
                    disabled={isDisabled}
                    testId={`inline-preset-switch-${preset.id}`}
                    onClick={() => handleSwitchPreset(preset.id)}
                  >
                    {preset.name}
                  </CompactPill>
                ))}
              </div>
            </CompactOptionGroup>

            <CompactOptionGroup
              label="装订方式"
              testId="inline-preset-group-binding"
            >
              {BINDING_PILLS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentBinding === opt.value}
                  disabled={isDisabled}
                  testId={`inline-preset-binding-${opt.value}`}
                  onClick={() =>
                    handlePatchPresetOption({ bindingStyle: opt.value })
                  }
                >
                  {opt.label}
                </CompactPill>
              ))}
            </CompactOptionGroup>

            <CompactOptionGroup
              label="纸张尺寸"
              testId="inline-preset-group-paper-size"
            >
              {allowedPaperSizes.map((opt) => (
                <CompactPill
                  key={opt.id}
                  active={currentPaperSize === opt.id}
                  disabled={isDisabled}
                  testId={`inline-preset-paper-${opt.id}`}
                  onClick={() =>
                    handlePatchPresetOption({ paperSize: opt.id })
                  }
                >
                  {opt.label}
                </CompactPill>
              ))}
            </CompactOptionGroup>

            <CompactOptionGroup
              label="页面边框"
              testId="inline-preset-group-border"
            >
              {PAGE_BORDER_STYLE_OPTIONS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentBorder === opt.value}
                  disabled={isDisabled}
                  testId={`inline-preset-border-${opt.value}`}
                  onClick={() =>
                    handlePatchPresetOption({ borderStyle: opt.value })
                  }
                >
                  {opt.label}
                </CompactPill>
              ))}
            </CompactOptionGroup>

            <CompactOptionGroup
              label="页眉样式"
              testId="inline-preset-group-header"
            >
              {HEADER_STYLE_OPTIONS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentHeader === opt.value}
                  disabled={isDisabled}
                  testId={`inline-preset-header-${opt.value}`}
                  onClick={() =>
                    handlePatchPresetOption({ headerStyle: opt.value })
                  }
                >
                  {opt.label}
                </CompactPill>
              ))}
            </CompactOptionGroup>

            <CompactOptionGroup
              label="页码样式"
              testId="inline-preset-group-page-num"
            >
              {PAGE_NUMBER_OPTIONS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentPageNum === opt.value}
                  disabled={isDisabled}
                  testId={`inline-preset-page-num-${opt.value}`}
                  onClick={() =>
                    handlePatchPresetOption({ pageNumberStyle: opt.value })
                  }
                >
                  {opt.label}
                </CompactPill>
              ))}
            </CompactOptionGroup>
          </div>

          <BookLayoutSettingsPanel
            embedded
            sharedOnly
            visibleSections={['general', 'style']}
            book={panelBook}
            onLayoutPatch={(patch) => handleSharedLayoutPatch(patch)}
            disabled={isDisabled}
          />
        </>
      )}

      {mode === 'toc' && (
        <div className="space-y-4">
          <div className="space-y-2.5 rounded-xl border border-border/70 bg-card p-3.5">
            <div className="text-[12px] font-semibold text-foreground">
              目录内容
            </div>
            <div
              role="group"
              aria-label="目录内容"
              data-testid="inline-toc-group-visibility"
              className="grid grid-cols-2 gap-1.5"
            >
              {TOC_VISIBILITY_PILLS.map((opt) => (
                <CompactPill
                  key={opt.key}
                  active={currentShowToc === opt.value}
                  disabled={isDisabled}
                  testId={`inline-toc-visibility-${opt.key}`}
                  onClick={() =>
                    handleSharedLayoutPatch({ showToc: opt.value }, 0)
                  }
                >
                  {opt.label}
                </CompactPill>
              ))}
            </div>
          </div>

          {currentShowToc && (
            <div
              data-testid="inline-toc-style-section"
              className="space-y-4 rounded-xl border border-border/70 bg-card p-3.5"
            >
              <div className="text-[12px] font-semibold text-foreground">
                目录样式
              </div>

              <CompactOptionGroup
                label="目录排向"
                testId="inline-toc-group-direction"
              >
                {DIRECTION_PILLS.map((opt) => (
                  <CompactPill
                    key={opt.value}
                    active={currentTocStyle === opt.value}
                    disabled={isDisabled}
                    testId={`inline-toc-direction-${opt.value}`}
                    onClick={() =>
                      handleSharedLayoutPatch({ tocStyle: opt.value }, 0)
                    }
                  >
                    {opt.label}
                  </CompactPill>
                ))}
              </CompactOptionGroup>

              <CompactOptionGroup
                label="页码样式"
                testId="inline-toc-group-page-num"
              >
                <div className="flex w-full flex-col gap-1.5">
                  {TOC_PAGE_NUMBER_STYLE_PILLS.map((opt) => (
                    <CompactPill
                      key={opt.value}
                      active={currentTocPageNumStyle === opt.value}
                      disabled={isDisabled}
                      testId={`inline-toc-page-num-${opt.value}`}
                      onClick={() =>
                        handleSharedLayoutPatch(
                          { tocPageNumberStyle: opt.value },
                          0,
                        )
                      }
                    >
                      {opt.label}
                    </CompactPill>
                  ))}
                </div>
              </CompactOptionGroup>

              <div
                role="group"
                aria-label="字体字号设置"
                data-testid="inline-toc-group-typography"
                className="space-y-2"
              >
                <div className="text-[11.5px] font-medium text-muted-foreground">
                  字体字号设置
                </div>
                <div className="space-y-2">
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
                        className="flex items-center gap-1.5"
                      >
                        <span className="w-8 shrink-0 text-[12px] text-muted-foreground">
                          {slot.label}
                        </span>
                        <select
                          aria-label={`目录${slot.label}字体`}
                          data-testid={`inline-toc-typo-${slot.key}-font`}
                          disabled={isDisabled}
                          value={slotVal.fontFamily}
                          onChange={(e) =>
                            handlePatchTocTypography(slot.key, {
                              fontFamily: e.target.value as BookFontFamily,
                            })
                          }
                          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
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
                          disabled={isDisabled}
                          value={slotVal.fontSizePt}
                          onChange={(e) =>
                            handlePatchTocTypography(slot.key, {
                              fontSizePt: Number(e.target.value),
                            })
                          }
                          className="h-7 w-[68px] shrink-0 rounded-md border border-border bg-background px-1.5 text-[12px] text-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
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
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {mode === 'index' && (
        <>
          <CompactOptionGroup
            label="检索表排向"
            testId="inline-index-group-direction"
          >
            {DIRECTION_PILLS.map((opt) => (
              <CompactPill
                key={opt.value}
                active={currentIndexTableStyle === opt.value}
                disabled={isDisabled}
                testId={`inline-index-direction-${opt.value}`}
                onClick={() =>
                  handleSharedLayoutPatch({ indexTableStyle: opt.value }, 0)
                }
              >
                {opt.label}
              </CompactPill>
            ))}
          </CompactOptionGroup>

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
          <CompactOptionGroup
            label="世系图世数"
            testId="inline-preset-group-generations"
          >
            {variantSpec.allowedGenerations.map((g) => (
              <CompactPill
                key={g}
                active={currentGenerations === g}
                disabled={isDisabled}
                testId={`inline-preset-gen-${g}`}
                onClick={() =>
                  handlePatchPresetOption({ lineageTreeGenerations: g })
                }
              >
                {GEN_NUM_LABELS[g] ?? `${g}世`}
              </CompactPill>
            ))}
          </CompactOptionGroup>

          <CompactOptionGroup
            label="图谱样式"
            testId="inline-preset-group-tree-variant"
          >
            {variantList.map((item) => (
              <CompactPill
                key={item.value}
                active={currentVariant === item.value}
                disabled={isDisabled}
                testId={`inline-preset-variant-${item.value}`}
                onClick={() =>
                  handlePatchPresetOption({ lineageTreeVariant: item.value })
                }
              >
                {item.shortLabel}
              </CompactPill>
            ))}
          </CompactOptionGroup>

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
          <CompactOptionGroup
            label="行传样式"
            testId="inline-preset-group-register-style"
          >
            {REGISTER_STYLE_OPTIONS.map((opt) => (
              <CompactPill
                key={opt.value}
                active={currentRegisterStyle === opt.value}
                disabled={isDisabled}
                testId={`inline-preset-register-${opt.value}`}
                onClick={() =>
                  handlePatchPresetOption({ registerStyle: opt.value })
                }
              >
                {opt.label}
              </CompactPill>
            ))}
          </CompactOptionGroup>

          {currentRegisterStyle === 'euler_grid' && (
            <CompactOptionGroup
              label="图录形态"
              testId="inline-preset-group-euler-mode"
            >
              {EULER_CHART_MODE_OPTIONS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentEulerChartMode === opt.value}
                  disabled={isDisabled}
                  testId={`inline-preset-euler-mode-${opt.value}`}
                  onClick={() =>
                    handlePatchPresetOption({ eulerChartMode: opt.value })
                  }
                >
                  {opt.label}
                </CompactPill>
              ))}
            </CompactOptionGroup>
          )}

          <CompactOptionGroup
            label="世数边框"
            testId="inline-preset-group-gen-border"
          >
            {GENERATION_TITLE_BORDER_STYLE_OPTIONS.map((opt) => {
              const active = currentGenBorder === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  disabled={isDisabled}
                  data-testid={`inline-preset-gen-border-${opt.value}`}
                  onClick={() =>
                    handlePatchPresetOption({
                      generationTitleBorderStyle: opt.value,
                    })
                  }
                  className={cn(
                    'inline-flex h-8 items-center justify-center rounded-md border px-1.5 transition-colors cursor-pointer',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed',
                    active
                      ? 'border-primary bg-primary/8'
                      : 'border-border bg-card hover:border-foreground/30 hover:bg-accent/50',
                  )}
                >
                  <GenerationTitlePlaque
                    styleId={opt.value}
                    label={opt.label}
                    orientation="horizontal"
                    size="sm"
                  />
                </button>
              );
            })}
          </CompactOptionGroup>

          <CompactOptionGroup
            label="显示照片"
            testId="inline-preset-group-photo"
          >
            {PHOTO_DISPLAY_OPTIONS.map((opt) => (
              <CompactPill
                key={opt.value}
                active={currentPhoto === opt.value}
                disabled={isDisabled}
                testId={`inline-preset-photo-${opt.value}`}
                onClick={() =>
                  handlePatchPresetOption({ photoDisplayMode: opt.value })
                }
              >
                {PHOTO_SHORT_LABELS[opt.value]}
              </CompactPill>
            ))}
          </CompactOptionGroup>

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

  // `global` 嵌入在 BookSettingsPage 的单滚动容器内，无需再套内层滚动容器
  if (mode === 'global') {
    return (
      <div data-testid="book-context-family-style-editor">{content}</div>
    );
  }

  return (
    <div
      data-testid="book-context-family-style-editor"
      className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5"
    >
      {content}
    </div>
  );
};
