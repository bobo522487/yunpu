import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import {
  composeBookLayoutConfig,
  createEmptyBookSections,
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
  type ProjectRecord,
} from '@yunpu/shared';
import { cn } from '@/lib/utils';
import { errorMessage } from '../../../lib/api';
import { Button } from '@/components/ui/button';
import {
  InspectorPropertyRow,
  InspectorReadOnlyField,
} from '@/components/ui/inspector-primitives';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { useFamilyLayoutPersistence } from '../../dashboard/useFamilyLayoutPersistence';
import { BookUnifiedReaderStage } from '../../books/components/BookUnifiedReaderStage';
import { GenerationTitlePlaque } from '../../books/components/GenerationTitlePlaque';
import { buildLiveLayoutPreviewPages } from '../../books/domain/bookLayoutPreviewData';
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
  PRESET_SUBTITLE_META,
  REGISTER_STYLE_OPTIONS,
  resolveBookStylePresetId,
  resolveEffectivePresetProfile,
  resolveGenerationsForTreeStyle,
  switchFamilyPresetInstant,
} from '../../books/domain/bookLayoutPresets';
import { getAllowedPaperSizesForBinding } from '../../books/workbench/bookStyleWorkbenchModel';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../../books/types';
import { SettingsThreeColumnShell } from './SettingsThreeColumnShell';

export interface FamilyPresetStyleSectionProps {
  project: ProjectRecord;
  canEdit: boolean;
  readonlyReason?: string | null;
  selectedPresetId?: BookStylePresetId;
  onRefreshProject: () => void;
}

type PreviewTabKey = 'lineage_tree' | 'lineage_table' | 'lineage_index';

const PREVIEW_TABS: ReadonlyArray<{ key: PreviewTabKey; label: string }> = [
  { key: 'lineage_tree', label: '世系图' },
  { key: 'lineage_table', label: '世系表' },
  { key: 'lineage_index', label: '检索表' },
];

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

interface PillGroupProps {
  label: string;
  testId: string;
  children: React.ReactNode;
}

const PillGroup: React.FC<PillGroupProps> = ({ label, testId, children }) => {
  const labelId = `${testId}-label`;
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      data-testid={testId}
      className="space-y-2"
    >
      <div id={labelId} className="text-[12px] font-medium text-muted-foreground">
        {label}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
};

interface PillOptionButtonProps {
  active: boolean;
  disabled?: boolean;
  testId?: string;
  onClick: () => void;
  children: React.ReactNode;
}

const PillOptionButton: React.FC<PillOptionButtonProps> = ({
  active,
  disabled,
  testId,
  onClick,
  children,
}) => (
  <button
    type="button"
    aria-pressed={active}
    disabled={disabled}
    data-testid={testId}
    onClick={onClick}
    className={cn(
      'inline-flex h-8 items-center justify-center rounded-md border px-3 text-[12.5px] transition-colors cursor-pointer whitespace-nowrap',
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
 * 家族「体例设置」两栏工作台（ADR-0194）：
 * - 左栏：5 套标准体例各自独立的个性化参数按钮格，选择即时应用与保存（无「保存并应用」/「恢复默认」按钮）；
 * - 右栏：实时「样式范例」预览（可切换世系图 / 世系表 / 检索表）。
 */
export const FamilyPresetStyleSection: React.FC<FamilyPresetStyleSectionProps> = ({
  project,
  canEdit,
  readonlyReason,
  selectedPresetId,
  onRefreshProject,
}) => {
  const projectId = project.id;
  const {
    layoutQuery,
    layoutRecord,
    currentLayout,
    saveError: visibleSaveError,
    autoSaveStatus,
    scheduleSave,
    refresh,
  } = useFamilyLayoutPersistence({
    projectId,
    canEdit,
  });

  const [previewTab, setPreviewTab] = useState<PreviewTabKey>('lineage_tree');
  const [targetPageSeq, setTargetPageSeq] = useState(0);

  const familyLayoutRef = useRef(currentLayout);
  familyLayoutRef.current = currentLayout;

  const lastAutoAppliedRef = useRef<string | null>(null);
  const suppressedPresetGuardRef = useRef<string | null>(null);
  useEffect(() => {
    lastAutoAppliedRef.current = null;
    suppressedPresetGuardRef.current = null;
  }, [projectId]);

  const activePresetId = resolveBookStylePresetId(currentLayout);
  const targetPresetId: BookStylePresetId = selectedPresetId ?? activePresetId;
  const targetPreset =
    BOOK_STYLE_PRESETS.find((p) => p.id === targetPresetId) ??
    BOOK_STYLE_PRESETS[0]!;

  // 选择二级目录体例项时即时生效并落盘（仅编辑者触发，统一 guardKey 防止重复 PUT 与 409 覆盖）
  useEffect(() => {
    if (!layoutRecord || !selectedPresetId || !canEdit) return;
    const guardKey = `${projectId}:${selectedPresetId}`;
    if (suppressedPresetGuardRef.current === guardKey) return;
    suppressedPresetGuardRef.current = null;
    const currentId = resolveBookStylePresetId(familyLayoutRef.current);
    if (selectedPresetId === currentId) {
      lastAutoAppliedRef.current = guardKey;
      return;
    }
    if (lastAutoAppliedRef.current === guardKey) return;
    lastAutoAppliedRef.current = guardKey;
    const next = switchFamilyPresetInstant(
      familyLayoutRef.current,
      selectedPresetId,
    );
    scheduleSave(next, 0, { updateDraft: false });
  }, [projectId, selectedPresetId, canEdit, layoutRecord, scheduleSave]);

  const effectivePreviewFamilyLayout = useMemo<FamilyLayoutConfigInput>(() => {
    if (resolveBookStylePresetId(currentLayout) === targetPresetId) {
      return currentLayout;
    }
    return switchFamilyPresetInstant(currentLayout, targetPresetId);
  }, [currentLayout, targetPresetId]);

  const effectiveProfile = useMemo(
    () => resolveEffectivePresetProfile(effectivePreviewFamilyLayout, targetPresetId),
    [effectivePreviewFamilyLayout, targetPresetId],
  );

  const handlePatchOption = useCallback(
    (patch: Partial<BookPresetProfileInput>) => {
      if (!canEdit) return;
      const guardKey = `${projectId}:${targetPresetId}`;
      lastAutoAppliedRef.current = guardKey;
      suppressedPresetGuardRef.current = null;
      const next = patchFamilyPresetOptionInstant(
        familyLayoutRef.current,
        targetPresetId,
        patch,
      );
      scheduleSave(next, 0);
    },
    [canEdit, projectId, targetPresetId, scheduleSave],
  );

  const handleRefreshLatest = () => {
    refresh(() => {
      lastAutoAppliedRef.current = null;
      // 409 刷新后暂抑制对旧 URL preset 的自动回写，避免覆盖他人刚保存的远端体例
      suppressedPresetGuardRef.current = selectedPresetId
        ? `${projectId}:${selectedPresetId}`
        : null;
      onRefreshProject();
    });
  };

  const composedLayout = useMemo<BookLayoutConfig>(
    () =>
      composeBookLayoutConfig(
        effectivePreviewFamilyLayout,
        { junwang: project.junwang || undefined },
        effectivePreviewFamilyLayout.defaultStartPageNo ?? 1,
      ),
    [effectivePreviewFamilyLayout, project.junwang],
  );

  const previewBook = useMemo<BookRecord>(() => {
    const familyLabel = project.name?.trim() || '家族';
    const title = `${familyLabel}家谱`;
    return {
      id: `family-preset-preview-${projectId}`,
      projectId,
      folderId: null,
      bookName: title,
      headerName: title,
      hallName: project.hallName?.trim() || '聚兴堂',
      volumeNo: effectivePreviewFamilyLayout.defaultVolumeNo ?? '卷一',
      editor: `${familyLabel}编纂委员会`,
      compilationDate: '',
      sections: createEmptyBookSections(),
      publishingMeta: composedLayout.publishingMeta,
      startPageNo: effectivePreviewFamilyLayout.defaultStartPageNo ?? 1,
      layoutConfig: composedLayout,
      seq: 0,
      version: 1,
      createdAt: '',
      updatedAt: '',
    };
  }, [projectId, project.name, project.hallName, effectivePreviewFamilyLayout, composedLayout]);

  const previewPages = useMemo<CompiledPage[]>(() => {
    const bundle = buildLiveLayoutPreviewPages(previewBook, composedLayout);
    return bundle.allPages.map((page, idx) => ({
      ...page,
      pageNo: idx + 1,
    }));
  }, [previewBook, composedLayout]);

  const targetPageNumber = useMemo(() => {
    const idx = previewPages.findIndex((p) => p.type === previewTab);
    return idx >= 0 ? idx + 1 : 1;
  }, [previewPages, previewTab]);

  const treeDirection: BookWritingDirection =
    effectivePreviewFamilyLayout.lineageTreeStyle === 'vertical' ||
    effectivePreviewFamilyLayout.lineageTreeStyle === 'horizontal'
      ? effectivePreviewFamilyLayout.lineageTreeStyle
      : targetPreset.layoutPatch.lineageTreeStyle ?? 'horizontal';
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

  const renderStatus = () => {
    if (!canEdit) {
      return <span className="text-[12px] text-muted-foreground">只读预览</span>;
    }
    if (autoSaveStatus === 'saving') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>保存中…</span>
        </span>
      );
    }
    if (autoSaveStatus === 'saved' && !visibleSaveError) {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
          <Check className="h-3.5 w-3.5 text-emerald-600" />
          <span>已保存</span>
        </span>
      );
    }
    return null;
  };

  if (layoutQuery.isPending) {
    return <PageSkeleton variant="form" />;
  }

  if (layoutQuery.isError) {
    return (
      <PageError
        message={errorMessage(layoutQuery.error)}
        onRetry={() => void layoutQuery.refetch()}
      />
    );
  }

  const optionsDrawer = (
    <div className="flex h-full min-h-0 flex-col bg-card">

        <div className="border-b border-border/75 px-5 py-4 pr-11">
          <div className="text-[12px] text-muted-foreground">
            体例设置：{PRESET_SUBTITLE_META[targetPresetId]}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-semibold tracking-tight text-foreground">
              {targetPreset.name}
            </h2>
            <div role="status" aria-live="polite" data-testid="preset-autosave-status">
              {renderStatus()}
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">
          {!canEdit && readonlyReason && (
            <p
              role="status"
              data-testid="preset-readonly-banner"
              className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground"
            >
              {readonlyReason}
            </p>
          )}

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
                  className="h-7 px-2 text-[12px]"
                >
                  刷新
                </Button>
              )}
            </div>
          )}

{!canEdit ? (
            <div className="flex flex-col gap-2.5 min-w-0">
              <InspectorPropertyRow label="世系图世数" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-generations"
                  ariaLabel="世系图世数"
                  value={GEN_NUM_LABELS[currentGenerations] ?? `${currentGenerations}世`}
                />
              </InspectorPropertyRow>
              <InspectorPropertyRow label="图谱样式" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-tree-variant"
                  ariaLabel="图谱样式"
                  value={
                    variantList.find((item) => item.value === currentVariant)
                      ?.shortLabel ?? ''
                  }
                />
              </InspectorPropertyRow>
              <InspectorPropertyRow label="行传样式" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-register-style"
                  ariaLabel="行传样式"
                  value={
                    REGISTER_STYLE_OPTIONS.find(
                      (opt) => opt.value === currentRegisterStyle,
                    )?.label ?? ''
                  }
                />
              </InspectorPropertyRow>
              {currentRegisterStyle === 'euler_grid' && (
                <InspectorPropertyRow label="图录形态" labelClassName="w-[76px]">
                  <InspectorReadOnlyField
                    testId="preset-option-group-euler-mode"
                    ariaLabel="图录形态"
                    value={
                      EULER_CHART_MODE_OPTIONS.find(
                        (opt) => opt.value === currentEulerChartMode,
                      )?.label ?? ''
                    }
                  />
                </InspectorPropertyRow>
              )}
              <InspectorPropertyRow label="装订方式" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-binding"
                  ariaLabel="装订方式"
                  value={
                    BINDING_PILLS.find((opt) => opt.value === currentBinding)
                      ?.label ?? ''
                  }
                />
              </InspectorPropertyRow>
              <InspectorPropertyRow label="纸张尺寸" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-paper-size"
                  ariaLabel="纸张尺寸"
                  value={
                    allowedPaperSizes.find((opt) => opt.id === currentPaperSize)
                      ?.label ?? ''
                  }
                />
              </InspectorPropertyRow>
              <InspectorPropertyRow label="页面边框" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-border"
                  ariaLabel="页面边框"
                  value={
                    PAGE_BORDER_STYLE_OPTIONS.find(
                      (opt) => opt.value === currentBorder,
                    )?.label ?? ''
                  }
                />
              </InspectorPropertyRow>
              <InspectorPropertyRow label="世数边框" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-gen-border"
                  ariaLabel="世数边框"
                  value={
                    GENERATION_TITLE_BORDER_STYLE_OPTIONS.find(
                      (opt) => opt.value === currentGenBorder,
                    )?.label ?? ''
                  }
                />
              </InspectorPropertyRow>
              <InspectorPropertyRow label="页眉样式" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-header"
                  ariaLabel="页眉样式"
                  value={
                    HEADER_STYLE_OPTIONS.find(
                      (opt) => opt.value === currentHeader,
                    )?.label ?? ''
                  }
                />
              </InspectorPropertyRow>
              <InspectorPropertyRow label="页码样式" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-page-num"
                  ariaLabel="页码样式"
                  value={
                    PAGE_NUMBER_OPTIONS.find(
                      (opt) => opt.value === currentPageNum,
                    )?.label ?? ''
                  }
                />
              </InspectorPropertyRow>
              <InspectorPropertyRow label="显示照片" labelClassName="w-[76px]">
                <InspectorReadOnlyField
                  testId="preset-option-group-photo"
                  ariaLabel="显示照片"
                  value={PHOTO_SHORT_LABELS[currentPhoto] ?? ''}
                />
              </InspectorPropertyRow>
            </div>
          ) : (
            <>
          <PillGroup label="世系图世数" testId="preset-option-group-generations">
            {variantSpec.allowedGenerations.map((g) => (
              <PillOptionButton
                key={g}
                active={currentGenerations === g}
                disabled={!canEdit}
                testId={`preset-gen-${g}`}
                onClick={() => handlePatchOption({ lineageTreeGenerations: g })}
              >
                {GEN_NUM_LABELS[g] ?? `${g}世`}
              </PillOptionButton>
            ))}
          </PillGroup>

          <PillGroup label="图谱样式" testId="preset-option-group-tree-variant">
            {variantList.map((item) => (
              <PillOptionButton
                key={item.value}
                active={currentVariant === item.value}
                disabled={!canEdit}
                testId={`preset-variant-${item.value}`}
                onClick={() =>
                  handlePatchOption({ lineageTreeVariant: item.value })
                }
              >
                {item.shortLabel}
              </PillOptionButton>
            ))}
          </PillGroup>

          <PillGroup label="行传样式" testId="preset-option-group-register-style">
            {REGISTER_STYLE_OPTIONS.map((opt) => (
              <PillOptionButton
                key={opt.value}
                active={currentRegisterStyle === opt.value}
                disabled={!canEdit}
                testId={`preset-register-${opt.value}`}
                onClick={() => handlePatchOption({ registerStyle: opt.value })}
              >
                {opt.label}
              </PillOptionButton>
            ))}
          </PillGroup>

          {currentRegisterStyle === 'euler_grid' && (
            <PillGroup label="图录形态" testId="preset-option-group-euler-mode">
              {EULER_CHART_MODE_OPTIONS.map((opt) => (
                <PillOptionButton
                  key={opt.value}
                  active={currentEulerChartMode === opt.value}
                  disabled={!canEdit}
                  testId={`preset-euler-mode-${opt.value}`}
                  onClick={() => handlePatchOption({ eulerChartMode: opt.value })}
                >
                  {opt.label}
                </PillOptionButton>
              ))}
            </PillGroup>
          )}

          <PillGroup label="装订方式" testId="preset-option-group-binding">
            {BINDING_PILLS.map((opt) => (
              <PillOptionButton
                key={opt.value}
                active={currentBinding === opt.value}
                disabled={!canEdit}
                testId={`preset-binding-${opt.value}`}
                onClick={() => handlePatchOption({ bindingStyle: opt.value })}
              >
                {opt.label}
              </PillOptionButton>
            ))}
          </PillGroup>

          <PillGroup label="纸张尺寸" testId="preset-option-group-paper-size">
            {allowedPaperSizes.map((opt) => (
              <PillOptionButton
                key={opt.id}
                active={currentPaperSize === opt.id}
                disabled={!canEdit}
                testId={`preset-paper-${opt.id}`}
                onClick={() => handlePatchOption({ paperSize: opt.id })}
              >
                {opt.label}
              </PillOptionButton>
            ))}
          </PillGroup>

          <PillGroup label="页面边框" testId="preset-option-group-border">
            {PAGE_BORDER_STYLE_OPTIONS.map((opt) => (
              <PillOptionButton
                key={opt.value}
                active={currentBorder === opt.value}
                disabled={!canEdit}
                testId={`preset-border-${opt.value}`}
                onClick={() => handlePatchOption({ borderStyle: opt.value })}
              >
                {opt.label}
              </PillOptionButton>
            ))}
          </PillGroup>

          <PillGroup label="世数边框" testId="preset-option-group-gen-border">
            {GENERATION_TITLE_BORDER_STYLE_OPTIONS.map((opt) => {
              const active = currentGenBorder === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  disabled={!canEdit}
                  data-testid={`preset-gen-border-${opt.value}`}
                  onClick={() =>
                    handlePatchOption({ generationTitleBorderStyle: opt.value })
                  }
                  className={cn(
                    'inline-flex h-9 items-center justify-center rounded-md border px-1.5 transition-colors cursor-pointer',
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
          </PillGroup>

          <PillGroup label="页眉样式" testId="preset-option-group-header">
            {HEADER_STYLE_OPTIONS.map((opt) => (
              <PillOptionButton
                key={opt.value}
                active={currentHeader === opt.value}
                disabled={!canEdit}
                testId={`preset-header-${opt.value}`}
                onClick={() => handlePatchOption({ headerStyle: opt.value })}
              >
                {opt.label}
              </PillOptionButton>
            ))}
          </PillGroup>

          <PillGroup label="页码样式" testId="preset-option-group-page-num">
            {PAGE_NUMBER_OPTIONS.map((opt) => (
              <PillOptionButton
                key={opt.value}
                active={currentPageNum === opt.value}
                disabled={!canEdit}
                testId={`preset-page-num-${opt.value}`}
                onClick={() => handlePatchOption({ pageNumberStyle: opt.value })}
              >
                {opt.label}
              </PillOptionButton>
            ))}
          </PillGroup>

          <PillGroup label="显示照片" testId="preset-option-group-photo">
            {PHOTO_DISPLAY_OPTIONS.map((opt) => (
              <PillOptionButton
                key={opt.value}
                active={currentPhoto === opt.value}
                disabled={!canEdit}
                testId={`preset-photo-${opt.value}`}
                onClick={() => handlePatchOption({ photoDisplayMode: opt.value })}
              >
                {PHOTO_SHORT_LABELS[opt.value]}
              </PillOptionButton>
            ))}
          </PillGroup>
            </>
          )}
        </div>
    </div>
  );

  return (
    <div
      data-testid="family-preset-style-section"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background"
    >
      <SettingsThreeColumnShell
        defaultRightWidth={380}
        minRightWidth={320}
        maxRightWidth={520}
        rightPane={optionsDrawer}
        rightPaneTestId="preset-style-options-drawer"
        rightPaneAriaLabel="体例参数设置"
      >
      {/* 中栏：样式范例实时预览 */}
      <div
        data-testid="preset-style-preview-stage"
        className="flex min-h-[420px] min-w-0 flex-1 flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border/70 bg-card/50 px-5 py-2.5 shrink-0">
          <span className="text-[13px] font-medium text-foreground">
            样式范例
          </span>
          <div className="inline-flex items-center gap-1 rounded-lg bg-muted p-0.5">
            {PREVIEW_TABS.map((tab) => {
              const active = previewTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-testid={`preset-preview-tab-${tab.key}`}
                  aria-pressed={active}
                  onClick={() => {
                    setPreviewTab(tab.key);
                    setTargetPageSeq((s) => s + 1);
                  }}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                    active
                      ? 'bg-background font-medium text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <BookUnifiedReaderStage
            key={`preset-preview-${projectId}-${targetPresetId}`}
            title={previewBook.bookName}
            book={previewBook}
            pages={previewPages}
            layout={composedLayout}
            resolvedHall={previewBook.hallName}
            pdfFileName={`${previewBook.bookName}.pdf`}
            embedded
            compactWorkbench
            defaultSpreadMode={false}
            defaultProofWatermark={false}
            targetPageNumber={targetPageNumber}
            targetPageSeq={targetPageSeq}
          />
        </div>
      </div>
      </SettingsThreeColumnShell>
    </div>
  );
};
