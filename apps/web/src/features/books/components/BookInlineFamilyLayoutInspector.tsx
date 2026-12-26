import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  composeBookLayoutConfig,
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  type BookBorderStyle,
  type BookEulerChartMode,
  type BookGenerationTitleBorderStyle,
  type BookLineageTreeVariant,
  type BookPaperSize,
  type BookPhotoDisplayMode,
  type BookPresetProfileInput,
  type BookRegisterStyle,
  type BookStylePresetId,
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
  BookLayoutSettingsPanel,
  type LayoutPanelSectionKey,
} from './BookLayoutSettingsPanel';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';

export type InlineFamilyLayoutSection =
  | 'toc'
  | 'index'
  | 'lineage_tree'
  | 'lineage_table';

export interface BookInlineFamilyLayoutInspectorProps {
  projectId: string;
  book: BookRecord;
  layout: BookLayoutConfig;
  activeSection: InlineFamilyLayoutSection;
  sectionPageCount: number;
  canEdit: boolean;
}

type InspectorTab = 'preset' | 'generation';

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

const GENERATION_TABS: ReadonlyArray<{
  key: LayoutPanelSectionKey;
  label: string;
}> = [
  { key: 'general', label: '样式' },
  { key: 'style', label: '字体' },
  { key: 'index', label: '检索表' },
  { key: 'lineage_tree', label: '世系图' },
  { key: 'lineage_table', label: '世系表' },
];

const resolveDefaultGenFocus = (
  section: InlineFamilyLayoutSection,
): LayoutPanelSectionKey => {
  if (section === 'toc') return 'general';
  return section;
};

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
 * 谱书编辑器右栏内嵌「家族体例 / 生成设置」直接编辑器（ADR-0196 v4）：
 * - 不跳转路由、不开抽屉，直接在右栏纵向滚动点改全部 5 套体例 + 11 项个性参数 + 5 类生成设置；
 * - 即时静默回写家族 `layoutConfig`（无提示文案、无 toast），并通过 React Query 缓存失效驱动中栏真实谱书实时预览。
 */
export const BookInlineFamilyLayoutInspector: React.FC<
  BookInlineFamilyLayoutInspectorProps
> = ({ projectId, book, layout, activeSection, sectionPageCount, canEdit }) => {
  const queryClient = useQueryClient();
  const layoutQuery = useFamilyLayoutConfigQuery(projectId);
  const layoutRecord = layoutQuery.data;

  const [tab, setTab] = useState<InspectorTab>('preset');
  const [genFocus, setGenFocus] = useState<LayoutPanelSectionKey>(() =>
    resolveDefaultGenFocus(activeSection),
  );
  const [saveError, setSaveError] = useState<{
    projectId: string;
    message: string;
    canRefresh: boolean;
  } | null>(null);
  const [draftState, setDraftState] = useState<{
    projectId: string;
    layout: FamilyLayoutConfigInput;
  } | null>(null);

  useEffect(() => {
    setGenFocus(resolveDefaultGenFocus(activeSection));
  }, [activeSection]);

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
    (patch: Partial<BookLayoutConfig>) => {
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
      scheduleAutoSave(next, 180);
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

  return (
    <div
      data-testid="book-context-family-style-editor"
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      {/* 顶部摘要 + 体例/生成切换 */}
      <div className="px-3.5 pt-3 pb-2.5 border-b border-border/60 shrink-0 space-y-2.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted-foreground">本节页数</span>
          <span className="text-foreground tabular-nums font-medium">
            {sectionPageCount} 页
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-0.5">
          <button
            type="button"
            data-testid="book-inline-layout-tab-preset"
            aria-pressed={tab === 'preset'}
            onClick={() => setTab('preset')}
            className={cn(
              'h-7 rounded-md text-[12px] transition-colors cursor-pointer',
              tab === 'preset'
                ? 'bg-background font-medium text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            体例设置
          </button>
          <button
            type="button"
            data-testid="book-inline-layout-tab-generation"
            aria-pressed={tab === 'generation'}
            onClick={() => setTab('generation')}
            className={cn(
              'h-7 rounded-md text-[12px] transition-colors cursor-pointer',
              tab === 'generation'
                ? 'bg-background font-medium text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            生成设置
          </button>
        </div>
      </div>

      {/* 纵向滚动编辑区 */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-4">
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

        {tab === 'preset' ? (
          <div
            data-testid="book-inline-preset-panel"
            className="space-y-4 pb-4"
          >
            <CompactOptionGroup
              label="标准体例"
              testId="inline-preset-group-style"
            >
              <div className="grid w-full grid-cols-2 gap-1.5">
                {BOOK_STYLE_PRESETS.map((preset) => (
                  <CompactPill
                    key={preset.id}
                    active={activePresetId === preset.id}
                    disabled={!canEdit || !layoutRecord}
                    testId={`inline-preset-switch-${preset.id}`}
                    onClick={() => handleSwitchPreset(preset.id)}
                  >
                    {preset.name}
                  </CompactPill>
                ))}
              </div>
            </CompactOptionGroup>

            <CompactOptionGroup
              label="世系图世数"
              testId="inline-preset-group-generations"
            >
              {variantSpec.allowedGenerations.map((g) => (
                <CompactPill
                  key={g}
                  active={currentGenerations === g}
                  disabled={!canEdit || !layoutRecord}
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
                  disabled={!canEdit || !layoutRecord}
                  testId={`inline-preset-variant-${item.value}`}
                  onClick={() =>
                    handlePatchPresetOption({ lineageTreeVariant: item.value })
                  }
                >
                  {item.shortLabel}
                </CompactPill>
              ))}
            </CompactOptionGroup>

            <CompactOptionGroup
              label="行传样式"
              testId="inline-preset-group-register-style"
            >
              {REGISTER_STYLE_OPTIONS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentRegisterStyle === opt.value}
                  disabled={!canEdit || !layoutRecord}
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
                    disabled={!canEdit || !layoutRecord}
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
              label="装订方式"
              testId="inline-preset-group-binding"
            >
              {BINDING_PILLS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentBinding === opt.value}
                  disabled={!canEdit || !layoutRecord}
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
                  disabled={!canEdit || !layoutRecord}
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
                  disabled={!canEdit || !layoutRecord}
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
                    disabled={!canEdit || !layoutRecord}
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
              label="页眉样式"
              testId="inline-preset-group-header"
            >
              {HEADER_STYLE_OPTIONS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentHeader === opt.value}
                  disabled={!canEdit || !layoutRecord}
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
                  disabled={!canEdit || !layoutRecord}
                  testId={`inline-preset-page-num-${opt.value}`}
                  onClick={() =>
                    handlePatchPresetOption({ pageNumberStyle: opt.value })
                  }
                >
                  {opt.label}
                </CompactPill>
              ))}
            </CompactOptionGroup>

            <CompactOptionGroup
              label="显示照片"
              testId="inline-preset-group-photo"
            >
              {PHOTO_DISPLAY_OPTIONS.map((opt) => (
                <CompactPill
                  key={opt.value}
                  active={currentPhoto === opt.value}
                  disabled={!canEdit || !layoutRecord}
                  testId={`inline-preset-photo-${opt.value}`}
                  onClick={() =>
                    handlePatchPresetOption({ photoDisplayMode: opt.value })
                  }
                >
                  {PHOTO_SHORT_LABELS[opt.value]}
                </CompactPill>
              ))}
            </CompactOptionGroup>
          </div>
        ) : (
          <div
            data-testid="book-inline-generation-panel"
            className="space-y-3 pb-4"
          >
            <div className="flex flex-wrap gap-1.5">
              {GENERATION_TABS.map((item) => (
                <CompactPill
                  key={item.key}
                  active={genFocus === item.key}
                  testId={`inline-gen-tab-${item.key}`}
                  onClick={() => setGenFocus(item.key)}
                >
                  {item.label}
                </CompactPill>
              ))}
            </div>
            <BookLayoutSettingsPanel
              embedded
              sharedOnly
              visibleSections={[genFocus]}
              book={panelBook}
              onLayoutPatch={handleSharedLayoutPatch}
              disabled={!canEdit || !layoutRecord}
            />
          </div>
        )}
      </div>
    </div>
  );
};
