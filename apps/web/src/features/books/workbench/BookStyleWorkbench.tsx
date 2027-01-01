import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, PanelRightOpen } from 'lucide-react';
import type {
  BookWritingDirection,
  FamilyLayoutConfigInput,
  FrontMatterBgPageKey,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  InspectorHeaderBar,
  InspectorSection,
} from '@/components/ui/inspector-primitives';
import { buildFrontMatterPages } from '../domain/bookFrontMatter';
import { buildLiveLayoutPreviewPages } from '../domain/bookLayoutPreviewData';
import type { BookStylePreset } from '../domain/bookLayoutPresets';
import {
  resolveTargetPreviewPageForSettingsFocus,
  type BookSettingsPreviewFocus,
} from '../domain/bookSettingsPreviewJump';
import { BookPreviewResizeHandle } from '../components/BookPreviewResizeHandle';
import { BookUnifiedReaderStage } from '../components/BookUnifiedReaderStage';
import { BookInlineFamilyLayoutInspector } from '../components/BookInlineFamilyLayoutInspector';
import {
  BookInspectorDrillProvider,
  useBookInspectorDrill,
} from '../components/BookInspectorDrillContext';
import { BookLayoutSettingsProvider } from '../components/layout-settings/BookLayoutSettingsContext';
import {
  BookGeneralLayoutSection,
  BookIndexTableLayoutSection,
  BookLineageTableLayoutSection,
  BookLineageTreeLayoutSection,
  BookPresetStyleSection,
  BookTypographySection,
} from '../components/layout-settings/BookLayoutSettingsSections';
import type { LayoutSettingsTab } from '../components/layout-settings/layoutSettingsOptions';
import { BookWorkspaceMobileBar } from '../components/BookWorkspaceTopBar';
import { useBookChecklistWidth } from '../hooks/useBookChecklistWidth';
import { useBookEditPaneWidth } from '../hooks/useBookEditPaneWidth';
import type { BookLayoutConfig, CompiledPage } from '../types';
import { useBookHistoryRevision } from '../context/BookEditSessionContext';
import { useAutoSaveQueue } from '../../project/hooks/useAutoSaveQueue';
import {
  createWorkbenchScopeAdapter,
  PREVIEW_SPREAD_IDS,
  resolveBindingChangePatch,
  resolveContextSectionBreadcrumb,
  resolveLayoutSectionInteractSpread,
  resolvePreviewPageForContextSection,
  type BookContextualSettingsSection,
  type BookStyleWorkbenchSource,
  type BookWorkbenchSource,
  type FamilyWorkbenchSource,
  type FrontMatterStylePatch,
  type FrontMatterTextFieldPatch,
  type UnifiedPreviewSpreadId,
  type WorkbenchMutationResult,
  type WorkbenchPersistPayload,
  type WorkbenchScopeSnapshot,
} from './bookStyleWorkbenchModel';
import { FamilySettingsOutline } from './FamilySettingsOutline';
import type { GenerationSettingsFocus } from '../../project/familyManagementSection';
import { FrontMatterSettingsForm, type FrontMatterSurfaceMode } from './FrontMatterSettingsForm';
import { MiniInputRow, type WorkbenchAssetUploader } from './WorkbenchFormRows';

export type {
  BookContextualSettingsSection,
  BookStyleWorkbenchSource,
  BookWorkbenchSource,
  FamilyWorkbenchSource,
};

export interface WorkbenchSaveError {
  message: string;
  canRefresh?: boolean;
}

export interface BookStyleWorkbenchProps {
  source: BookStyleWorkbenchSource;
  canEdit: boolean;
  readonlyReason?: string | null;
  saveError?: WorkbenchSaveError | null;
  externalSaveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  onRefreshLatest?: () => void;
  uploadAsset: WorkbenchAssetUploader;
  /** 嵌入谱书上下文编辑区时由外部指定切片模块（ADR-0188）；省略则以三栏上下文工作台渲染（ADR-0191） */
  contextSection?: BookContextualSettingsSection;
  /** 独立三栏工作台模式下的初始选中切片，默认封一（'cover'） */
  initialSection?: BookContextualSettingsSection;
  /** 家族「生成设置」受控二级导航模式（隐藏内部 FamilySettingsOutline，仅展示共性设置，ADR-0194） */
  controlledFamilyFocus?: GenerationSettingsFocus;
  initialLayoutDialog?: { kind: 'tocStyle' | 'indexTableStyle'; seq: number } | null;
  onLayoutDialogConsumed?: () => void;
  onPreviewFocus?: (focus: BookSettingsPreviewFocus) => void;
  headerBadge?: string;
  containerTestId?: string;
  /** 装帧表单可见面模式（full / page_visual / book_content，ADR-0206） */
  frontMatterSurfaceMode?: FrontMatterSurfaceMode;
  /** 嵌入模式（contextSection）下追加在同一滚动区底部的扩展设置槽位 */
  embeddedFooter?: React.ReactNode;
}

/**
 * 谱书版式工作台（BookStyleWorkbench）——统一家族默认版式母版（三栏上下文工作台，ADR-0191）
 * 与单册谱书覆写（单切片表单，ADR-0188）的单一 deep module。
 * 家族/单册差异通过 `createWorkbenchScopeAdapter` 收口在纯域模型双适配器中。
 */
export const BookStyleWorkbench: React.FC<BookStyleWorkbenchProps> = ({
  source,
  canEdit,
  readonlyReason,
  saveError,
  externalSaveStatus,
  onRefreshLatest,
  uploadAsset,
  contextSection,
  initialSection = 'cover',
  controlledFamilyFocus,
  initialLayoutDialog,
  onLayoutDialogConsumed,
  onPreviewFocus,
  headerBadge,
  containerTestId,
  frontMatterSurfaceMode = 'full',
  embeddedFooter,
}) => {
  const isFamily = source.scope === 'family';
  const isEmbedded = contextSection !== undefined;
  const isControlledFamily = isFamily && controlledFamilyFocus !== undefined;

  const adapter = useMemo(() => createWorkbenchScopeAdapter(source), [source]);

  const [draftEntry, setDraftEntry] = useState<{
    entityKey: string;
    snapshot: WorkbenchScopeSnapshot;
  } | null>(null);

  const currentSnapshot: WorkbenchScopeSnapshot =
    draftEntry &&
    draftEntry.entityKey === source.entityKey &&
    draftEntry.snapshot.scope === source.scope
      ? draftEntry.snapshot
      : adapter.getInitialSnapshot();

  const snapshotRef = useRef(currentSnapshot);
  snapshotRef.current = currentSnapshot;

  const persistSnapshot = useCallback(
    async (payload: WorkbenchPersistPayload): Promise<boolean> => {
      if (!canEdit) return true;
      return adapter.persist(payload);
    },
    [canEdit, adapter],
  );

  const autoSave = useAutoSaveQueue(persistSnapshot);
  const historyVersion = useBookHistoryRevision(source.entityKey, source.scope);

  const prevEntityKeyRef = useRef(source.entityKey);
  const prevHistoryVersionRef = useRef(historyVersion);
  useEffect(() => {
    if (
      prevEntityKeyRef.current !== source.entityKey ||
      prevHistoryVersionRef.current !== historyVersion
    ) {
      prevEntityKeyRef.current = source.entityKey;
      prevHistoryVersionRef.current = historyVersion;
      autoSave.cancel();
      setDraftEntry(null);
    }
  }, [source.entityKey, historyVersion, autoSave]);

  const [activeSection, setActiveSection] =
    useState<BookContextualSettingsSection>(initialSection);
  const effectiveSection: BookContextualSettingsSection =
    contextSection ?? activeSection;

  const [mobilePane, setMobilePane] = useState<'outline' | 'edit' | 'preview'>(
    'edit',
  );
  const [outlineCollapsed, setOutlineCollapsed] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [activeSpreadId, setActiveSpreadIdState] =
    useState<UnifiedPreviewSpreadId>('cover');
  const [previewTargetPage, setPreviewTargetPage] = useState<number | null>(
    null,
  );
  const [previewTargetSeq, setPreviewTargetSeq] = useState(0);
  const currentStartPageNo =
    currentSnapshot.scope === 'book'
      ? (currentSnapshot.state.startPageNo ?? 1)
      : (currentSnapshot.state.defaultStartPageNo ?? 1);
  const [startPageDraft, setStartPageDraft] = useState<string>(() =>
    String(currentStartPageNo),
  );
  useEffect(() => {
    setStartPageDraft(String(currentStartPageNo));
  }, [source.scope, source.entityKey, currentStartPageNo]);

  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const liveHallName = source.hallName.trim();

  const composedLayout = useMemo(
    () => adapter.composeLayout(currentSnapshot, currentYear),
    [adapter, currentSnapshot, currentYear],
  );

  const frontMatterValues = useMemo(
    () =>
      adapter.resolveFrontMatterValues(
        currentSnapshot,
        composedLayout,
        currentYear,
      ),
    [adapter, currentSnapshot, composedLayout, currentYear],
  );

  const effectiveVolumeNo = adapter.getVolumeNo(currentSnapshot);
  const effectiveArchiveCode = adapter.getArchiveCode(currentSnapshot);

  const previewBook = useMemo(
    () => adapter.buildPreviewBook(currentSnapshot, composedLayout, liveHallName),
    [adapter, currentSnapshot, composedLayout, liveHallName],
  );

  const frontMatterPages = useMemo(() => {
    if (isEmbedded) return null;
    const { qrImageDataUrl, qrUrl } = adapter.resolveQrPreviewInputs(
      composedLayout,
      frontMatterValues,
    );
    return buildFrontMatterPages(previewBook, {
      resolvedHall: liveHallName,
      qrImageDataUrl,
      qrUrl,
    });
  }, [
    isEmbedded,
    adapter,
    previewBook,
    liveHallName,
    composedLayout,
    frontMatterValues,
  ]);

  const interiorBundle = useMemo(
    () =>
      isEmbedded
        ? null
        : buildLiveLayoutPreviewPages(previewBook, composedLayout),
    [isEmbedded, previewBook, composedLayout],
  );

  const previewStagePages = useMemo<CompiledPage[]>(() => {
    if (!frontMatterPages || !interiorBundle) return [];
    const ordered: CompiledPage[] = [
      frontMatterPages.coverSpread[0],
      frontMatterPages.insideSpread[0],
      frontMatterPages.titleSpread[0],
      frontMatterPages.titleSpread[1],
      ...interiorBundle.allPages,
      frontMatterPages.insideSpread[1],
      frontMatterPages.coverSpread[1],
    ];
    return ordered.map((page, index) => ({
      ...page,
      pageNo: index + 1,
    }));
  }, [frontMatterPages, interiorBundle]);

  const previewStagePagesRef = useRef(previewStagePages);
  previewStagePagesRef.current = previewStagePages;

  const jumpPreviewToPage = useCallback((target: number | null) => {
    if (target != null) {
      setPreviewTargetPage(target);
      setPreviewTargetSeq((seq) => seq + 1);
    }
  }, []);

  const focusSpread = useCallback(
    (focus: BookSettingsPreviewFocus) => {
      if (PREVIEW_SPREAD_IDS.includes(focus as UnifiedPreviewSpreadId)) {
        setActiveSpreadIdState(focus as UnifiedPreviewSpreadId);
      }
      onPreviewFocus?.(focus);
      if (!isEmbedded) {
        const target = resolveTargetPreviewPageForSettingsFocus(
          previewStagePagesRef.current,
          focus,
        );
        jumpPreviewToPage(target);
      }
    },
    [isEmbedded, onPreviewFocus, jumpPreviewToPage],
  );

  const handleSelectSection = useCallback(
    (nextSection: BookContextualSettingsSection) => {
      setActiveSection(nextSection);
      setMobilePane('edit');
      const target = resolvePreviewPageForContextSection(
        previewStagePagesRef.current,
        nextSection,
      );
      jumpPreviewToPage(target);
    },
    [jumpPreviewToPage],
  );

  useEffect(() => {
    if (isEmbedded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const idx = PREVIEW_SPREAD_IDS.indexOf(activeSpreadId);
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const next = PREVIEW_SPREAD_IDS[idx + delta];
      if (next) {
        e.preventDefault();
        focusSpread(next);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEmbedded, activeSpreadId, focusSpread]);

  const commitMutation = useCallback(
    (result: WorkbenchMutationResult) => {
      if (!canEdit) return;
      snapshotRef.current = result.snapshot;
      setDraftEntry({ entityKey: source.entityKey, snapshot: result.snapshot });
      autoSave.schedule(
        {
          snapshot: result.snapshot,
          replacePublishingMeta: result.replacePublishingMeta,
        },
        result.delayMs,
      );
    },
    [canEdit, source.entityKey, autoSave],
  );

  const flushNow = useCallback(() => {
    autoSave.flushNow();
  }, [autoSave]);

  const handleSelectPreset = useCallback(
    (preset: BookStylePreset) => {
      commitMutation(adapter.selectPreset(snapshotRef.current, preset));
      focusSpread('lineage_tree');
    },
    [adapter, commitMutation, focusSpread],
  );

  const handleLayoutPanelPatch = useCallback(
    (patch: Partial<BookLayoutConfig>) => {
      const normalizedPatch: Partial<BookLayoutConfig> = patch.bindingStyle
        ? {
            ...patch,
            ...resolveBindingChangePatch(
              patch.bindingStyle,
              patch.paperSize ?? composedLayout.paperSize,
            ),
          }
        : patch;
      commitMutation(
        adapter.applyLayoutPatch(snapshotRef.current, normalizedPatch),
      );
    },
    [adapter, composedLayout.paperSize, commitMutation],
  );

  const handleVolumeNoChange = useCallback(
    (nextVol: string) => {
      commitMutation(adapter.changeVolumeNo(snapshotRef.current, nextVol));
    },
    [adapter, commitMutation],
  );

  const handleFrontMatterTextChange = useCallback(
    (patch: FrontMatterTextFieldPatch) => {
      commitMutation(adapter.changeFrontMatterText(snapshotRef.current, patch));
    },
    [adapter, commitMutation],
  );

  const handleFrontMatterStyleChange = useCallback(
    (patch: FrontMatterStylePatch, immediate = false) => {
      commitMutation(
        adapter.changeFrontMatterStyle(snapshotRef.current, patch, immediate),
      );
    },
    [adapter, commitMutation],
  );

  const handleBgModeChange = useCallback(
    (pageKey: FrontMatterBgPageKey, mode: 'default' | 'custom') => {
      commitMutation(adapter.changeBgMode(snapshotRef.current, pageKey, mode));
    },
    [adapter, commitMutation],
  );

  const handleBgImageChange = useCallback(
    (pageKey: FrontMatterBgPageKey, url: string | undefined) => {
      commitMutation(adapter.changeBgImage(snapshotRef.current, pageKey, url));
    },
    [adapter, commitMutation],
  );

  const handleBgColorChange = useCallback(
    (pageKey: FrontMatterBgPageKey, color: string | undefined) => {
      commitMutation(adapter.changeBgColor(snapshotRef.current, pageKey, color));
    },
    [adapter, commitMutation],
  );

  const handlePageDirectionChange = useCallback(
    (
      pageKey: FrontMatterBgPageKey,
      direction: BookWritingDirection | undefined,
    ) => {
      commitMutation(
        adapter.changePageDirection(snapshotRef.current, pageKey, direction),
      );
    },
    [adapter, commitMutation],
  );

  const handleLayoutSectionInteract = (section: LayoutSettingsTab) => {
    focusSpread(resolveLayoutSectionInteractSpread(section, activeSpreadId));
  };

  const {
    splitContainerRef,
    width: outlineWidth,
    minWidth: outlineMinWidth,
    maxWidth: outlineMaxWidth,
    isResizing: isResizingOutline,
    startResizing: startResizingOutline,
    resetWidth: resetOutlineWidth,
  } = useBookChecklistWidth();

  const {
    editPaneContainerRef,
    width: editPaneWidth,
    minWidth: editPaneMinWidth,
    maxWidth: editPaneMaxWidth,
    isResizing: isResizingEditPane,
    startResizing: startResizingEditPane,
    resetWidth: resetEditPaneWidth,
  } = useBookEditPaneWidth(false, { edge: 'right' });

  const effectiveSaveStatus = externalSaveStatus ?? autoSave.status;

  const renderAutoSaveStatus = () => {
    if (!canEdit) return <span>只读预览</span>;
    if (effectiveSaveStatus === 'saving') {
      return (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>保存中…</span>
        </>
      );
    }
    if (effectiveSaveStatus === 'saved' && !saveError) {
      return (
        <>
          <Check className="h-3.5 w-3.5 text-primary" />
          <span>已保存</span>
        </>
      );
    }
    return null;
  };

  const handleRefresh = () => {
    autoSave.cancel();
    setDraftEntry(null);
    onRefreshLatest?.();
  };

  const handleExternalFamilyLayoutChange = useCallback(
    (nextLayout: FamilyLayoutConfigInput, delayMs: number) => {
      commitMutation({
        snapshot: { scope: 'family', state: nextLayout },
        delayMs,
      });
    },
    [commitMutation],
  );

  const controlledFamilyFocusLabels: Readonly<Record<GenerationSettingsFocus, string>> = {
    general: '全局',
    cover: '封面-封一',
    cover_inside: '封面-封二',
    title_page: '扉页-正面',
    copyright: '扉页-反面',
    toc: '目录',
    index: '检索表',
    lineage_tree: '世系图',
    lineage_table: '世系表',
    back_cover_inside: '封底-封三',
    back_cover: '封底-封四',
  };

  useEffect(() => {
    if (!isControlledFamily || !controlledFamilyFocus) return;
    const focusMap: Record<GenerationSettingsFocus, BookContextualSettingsSection> = {
      general: 'lineage_tree',
      cover: 'cover',
      cover_inside: 'cover_inside',
      title_page: 'title_page',
      copyright: 'copyright',
      toc: 'toc',
      index: 'index',
      lineage_tree: 'lineage_tree',
      lineage_table: 'lineage_table',
      back_cover_inside: 'back_cover_inside',
      back_cover: 'back_cover',
    };
    const target = resolvePreviewPageForContextSection(
      previewStagePagesRef.current,
      focusMap[controlledFamilyFocus],
    );
    jumpPreviewToPage(target);
  }, [isControlledFamily, controlledFamilyFocus, jumpPreviewToPage]);

  const scopePrefix = isFamily ? 'family' : 'book';
  const breadcrumb = isControlledFamily && controlledFamilyFocus
    ? { section: '生成设置', title: controlledFamilyFocusLabels[controlledFamilyFocus] }
    : resolveContextSectionBreadcrumb(effectiveSection, source.scope);

  const settingsContent = (
    <>
      {!canEdit && readonlyReason && (
        <p
          role="status"
          data-testid="unified-settings-readonly-banner"
          className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground"
        >
          {readonlyReason}
        </p>
      )}

      {saveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
        >
          <span>{saveError.message}</span>
          {saveError.canRefresh && onRefreshLatest && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRefresh}
              className="h-7 px-2 text-[12px]"
            >
              刷新最新数据
            </Button>
          )}
        </div>
      )}

      {isControlledFamily && controlledFamilyFocus && (
        <section
          data-testid={`family-generation-section-${controlledFamilyFocus}`}
          className="flex flex-col gap-5 pb-6"
        >
          {controlledFamilyFocus === 'general' && (
            <InspectorSection title="谱书信息">
              <MiniInputRow
                id="family-global-book-name"
                label="谱名"
                readOnly={!canEdit}
                maxLength={200}
                value={frontMatterValues.bookName}
                onChange={(v) => handleFrontMatterTextChange({ bookName: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="family-global-volume-no"
                label="卷号"
                readOnly={!canEdit}
                maxLength={40}
                value={frontMatterValues.volumeNo}
                onChange={(v) => handleFrontMatterTextChange({ volumeNo: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="family-global-volume-title"
                label="卷名"
                readOnly={!canEdit}
                maxLength={80}
                value={frontMatterValues.volumeTitle}
                onChange={(v) => handleFrontMatterTextChange({ volumeTitle: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="family-global-edition-round"
                label="修次"
                readOnly={!canEdit}
                maxLength={60}
                value={frontMatterValues.editionRound}
                onChange={(v) => handleFrontMatterTextChange({ editionRound: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="family-global-editor"
                label="编者"
                readOnly={!canEdit}
                maxLength={120}
                value={frontMatterValues.editor}
                onChange={(v) => handleFrontMatterTextChange({ editor: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id="family-global-compilation-date"
                label="编纂日期"
                readOnly={!canEdit}
                maxLength={60}
                value={frontMatterValues.compilationDate}
                onChange={(v) =>
                  handleFrontMatterTextChange({ compilationDate: v })
                }
                onBlur={flushNow}
              />
              <MiniInputRow
                id="family-global-start-page-no"
                label="起始页码"
                readOnly={!canEdit}
                maxLength={5}
                value={startPageDraft}
                onChange={(v) => {
                  const digits = v.replace(/[^\d]/g, '');
                  setStartPageDraft(digits);
                  const parsed = Number.parseInt(digits, 10);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    handleLayoutPanelPatch({
                      startPageNo: Math.min(99999, parsed),
                    });
                  }
                }}
                onBlur={() => {
                  const parsed = Number.parseInt(startPageDraft, 10);
                  const normalized =
                    Number.isFinite(parsed) && parsed >= 1
                      ? Math.min(99999, parsed)
                      : 1;
                  setStartPageDraft(String(normalized));
                  if (normalized !== currentStartPageNo) {
                    handleLayoutPanelPatch({ startPageNo: normalized });
                  }
                  flushNow();
                }}
              />
            </InspectorSection>
          )}

          {(controlledFamilyFocus === 'cover' ||
            controlledFamilyFocus === 'cover_inside' ||
            controlledFamilyFocus === 'title_page' ||
            controlledFamilyFocus === 'copyright' ||
            controlledFamilyFocus === 'back_cover_inside' ||
            controlledFamilyFocus === 'back_cover') && (
            <FrontMatterSettingsForm
              idPrefix={scopePrefix}
              sectionTestId={`${scopePrefix}-settings-section-${controlledFamilyFocus}`}
              readOnly={!canEdit}
              disabled={!canEdit}
              values={frontMatterValues}
              visiblePage={controlledFamilyFocus}
              surfaceMode={frontMatterSurfaceMode}
              showCopyrightQrToggle={false}
              showCopyrightBookNameInput
              onChangeText={handleFrontMatterTextChange}
              onFlushText={flushNow}
              onChangeStyle={handleFrontMatterStyleChange}
              onChangeBgMode={handleBgModeChange}
              onChangeBgImage={handleBgImageChange}
              onChangeBgColor={handleBgColorChange}
              onChangePageDirection={handlePageDirectionChange}
              onUploadFile={uploadAsset}
              onFocusSpread={focusSpread}
            />
          )}

          {(controlledFamilyFocus === 'general' ||
            controlledFamilyFocus === 'toc' ||
            controlledFamilyFocus === 'index' ||
            controlledFamilyFocus === 'lineage_tree' ||
            controlledFamilyFocus === 'lineage_table') &&
            currentSnapshot.scope === 'family' && (
              <BookInlineFamilyLayoutInspector
                projectId={source.projectId}
                book={previewBook}
                layout={composedLayout}
                mode={controlledFamilyFocus}
                canEdit={canEdit}
                externalLayout={currentSnapshot.state}
                onExternalLayoutChange={handleExternalFamilyLayoutChange}
                frameless
              />
            )}
        </section>
      )}

      {!isControlledFamily && effectiveSection === 'global' && (
        <div
          data-testid={`${scopePrefix}-settings-section-global`}
          className="space-y-5 pb-8"
        >
          <InspectorSection title={isFamily ? '谱书信息' : '基本信息'}>
              <MiniInputRow
                id={`${scopePrefix}-global-book-name`}
                label="谱名"
                readOnly={!canEdit}
                maxLength={200}
                value={frontMatterValues.bookName}
                onChange={(v) => handleFrontMatterTextChange({ bookName: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-volume-no`}
                label="卷号"
                readOnly={!canEdit}
                maxLength={40}
                value={frontMatterValues.volumeNo}
                onChange={(v) => handleFrontMatterTextChange({ volumeNo: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-volume-title`}
                label="卷名"
                readOnly={!canEdit}
                maxLength={80}
                value={frontMatterValues.volumeTitle}
                onChange={(v) => handleFrontMatterTextChange({ volumeTitle: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-edition-round`}
                label="修次"
                readOnly={!canEdit}
                maxLength={60}
                value={frontMatterValues.editionRound}
                onChange={(v) => handleFrontMatterTextChange({ editionRound: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-editor`}
                label="编者"
                readOnly={!canEdit}
                maxLength={120}
                value={frontMatterValues.editor}
                onChange={(v) => handleFrontMatterTextChange({ editor: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-compilation-date`}
                label="编纂日期"
                readOnly={!canEdit}
                maxLength={60}
                value={frontMatterValues.compilationDate}
                onChange={(v) =>
                  handleFrontMatterTextChange({ compilationDate: v })
                }
                onBlur={flushNow}
              />
              {!isFamily && (
                <MiniInputRow
                  id="book-global-archive-code"
                  label="存档号"
                  readOnly={!canEdit}
                  maxLength={120}
                  value={effectiveArchiveCode}
                  onChange={(v) =>
                    handleFrontMatterTextChange({ archiveCode: v })
                  }
                  onBlur={flushNow}
                />
              )}
              <MiniInputRow
                id={`${scopePrefix}-global-start-page-no`}
                label="起始页码"
                readOnly={!canEdit}
                maxLength={5}
                value={startPageDraft}
                onChange={(v) => {
                  const digits = v.replace(/[^\d]/g, '');
                  setStartPageDraft(digits);
                  const parsed = Number.parseInt(digits, 10);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    handleLayoutPanelPatch({
                      startPageNo: Math.min(99999, parsed),
                    });
                  }
                }}
                onBlur={() => {
                  const parsed = Number.parseInt(startPageDraft, 10);
                  const normalized =
                    Number.isFinite(parsed) && parsed >= 1
                      ? Math.min(99999, parsed)
                      : 1;
                  setStartPageDraft(String(normalized));
                  if (normalized !== currentStartPageNo) {
                    handleLayoutPanelPatch({ startPageNo: normalized });
                  }
                  flushNow();
                }}
              />
          </InspectorSection>

          {isFamily && (
            <BookLayoutSettingsProvider
              embedded
              book={previewBook}
              onSelectPreset={handleSelectPreset}
              volumeNo={effectiveVolumeNo}
              onVolumeNoChange={handleVolumeNoChange}
              onSectionInteract={handleLayoutSectionInteract}
              onLayoutPatch={handleLayoutPanelPatch}
              disabled={!canEdit}
            >
              <div className="flex flex-col gap-5">
                <BookPresetStyleSection />
                <BookGeneralLayoutSection showStartPageNo />
                <BookTypographySection />
              </div>
            </BookLayoutSettingsProvider>
          )}
        </div>
      )}

      {!isControlledFamily &&
        (effectiveSection === 'cover' ||
          effectiveSection === 'cover_inside' ||
          effectiveSection === 'title_page' ||
          effectiveSection === 'copyright' ||
          effectiveSection === 'back_cover_inside' ||
          effectiveSection === 'back_cover') && (
        <FrontMatterSettingsForm
          idPrefix={scopePrefix}
          sectionTestId={`${scopePrefix}-settings-section-${effectiveSection}`}
          disabled={!canEdit}
          values={frontMatterValues}
          visiblePage={effectiveSection}
          surfaceMode={frontMatterSurfaceMode}
          showCopyrightQrToggle={!isFamily}
          showCopyrightBookNameInput={isFamily}
          onChangeText={handleFrontMatterTextChange}
          onFlushText={flushNow}
          onChangeStyle={handleFrontMatterStyleChange}
          onChangeBgMode={handleBgModeChange}
          onChangeBgImage={handleBgImageChange}
          onChangeBgColor={handleBgColorChange}
          onChangePageDirection={handlePageDirectionChange}
          onUploadFile={uploadAsset}
          onFocusSpread={focusSpread}
        />
      )}

      {!isControlledFamily &&
        isFamily &&
        (effectiveSection === 'toc' ||
          effectiveSection === 'index' ||
          effectiveSection === 'lineage_tree' ||
          effectiveSection === 'lineage_table') && (
        <section
          data-testid={`${scopePrefix}-settings-section-${effectiveSection}`}
          className="pb-6"
        >
          <BookLayoutSettingsProvider
            embedded
            hideLineageOutputToggles={!isFamily}
            book={previewBook}
            onLayoutPatch={handleLayoutPanelPatch}
            onSectionInteract={handleLayoutSectionInteract}
            onIndexInteract={() => focusSpread('lineage_index')}
            initialDialog={initialLayoutDialog}
            onInitialDialogConsumed={onLayoutDialogConsumed}
            disabled={!canEdit}
          >
            <div className="flex flex-col gap-5">
              {effectiveSection === 'index' && <BookIndexTableLayoutSection />}
              {effectiveSection === 'lineage_tree' && (
                <BookLineageTreeLayoutSection />
              )}
              {effectiveSection === 'lineage_table' && (
                <BookLineageTableLayoutSection />
              )}
            </div>
          </BookLayoutSettingsProvider>
        </section>
      )}
    </>
  );

  if (isEmbedded) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className="relative w-full px-4 py-4 pb-16">
          <div
            data-testid={containerTestId ?? 'book-settings-page'}
            className="flex flex-col min-h-0"
          >
            <div className="w-full flex flex-col gap-5 min-h-0">
              {settingsContent}
              {embeddedFooter}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={
        containerTestId ??
        (isFamily ? 'project-unified-settings-section' : 'book-settings-page')
      }
      className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden"
    >
      <BookWorkspaceMobileBar
        mobilePane={mobilePane}
        totalPages={previewStagePages.length}
        onSelectPane={setMobilePane}
      />

      {/* 三栏上下文工作台：左结构大纲 + 中切片设置 + 右默认单页预览（ADR-0191） */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex overflow-hidden"
      >
        {!isControlledFamily && (
          <>
            <div
              data-testid="family-settings-left-pane-outline"
              style={
                {
                  '--book-checklist-width': outlineCollapsed
                    ? '40px'
                    : `${outlineWidth}px`,
                } as React.CSSProperties
              }
              className={`${
                mobilePane === 'outline' ? 'flex w-full' : 'hidden'
              } lg:flex lg:flex-none lg:shrink-0 lg:w-[var(--book-checklist-width)] min-w-0 h-full min-h-0 flex-col`}
            >
              <FamilySettingsOutline
                activeSection={effectiveSection}
                onSelectSection={handleSelectSection}
                collapsed={outlineCollapsed}
                onToggleCollapse={() => setOutlineCollapsed((v) => !v)}
                title={isFamily ? '家族设置' : '谱书设置'}
                badge={headerBadge}
              />
            </div>

            {!outlineCollapsed && (
              <BookPreviewResizeHandle
                width={outlineWidth}
                minWidth={outlineMinWidth}
                maxWidth={outlineMaxWidth}
                isResizing={isResizingOutline}
                onMouseDown={startResizingOutline}
                onDoubleClick={resetOutlineWidth}
                testId="family-outline-resize-handle"
                ariaLabel="拖动调整目录大纲宽度，双击恢复默认宽度"
                title="拖动调整目录大纲宽度，双击恢复默认宽度"
              />
            )}
          </>
        )}

        <div
          data-testid="unified-preview-stage"
          className={`${
            mobilePane === 'preview' ? 'flex w-full flex-1' : 'hidden'
          } ${
            previewOpen ? 'lg:flex lg:flex-1' : 'lg:hidden'
          } min-w-0 h-full min-h-0 flex-col overflow-hidden`}
        >
          <BookUnifiedReaderStage
            key={`${source.scope}-preview-${source.entityKey}`}
            title={previewBook.bookName}
            book={previewBook}
            pages={previewStagePages}
            layout={composedLayout}
            resolvedHall={liveHallName}
            pdfFileName={`${previewBook.bookName}.pdf`}
            embedded
            compactWorkbench
            defaultSpreadMode={false}
            defaultProofWatermark={false}
            onCollapsePreview={() => setPreviewOpen(false)}
            targetPageNumber={previewTargetPage}
            targetPageSeq={previewTargetSeq}
          />
        </div>

        {previewOpen && (
          <BookPreviewResizeHandle
            width={editPaneWidth}
            minWidth={editPaneMinWidth}
            maxWidth={editPaneMaxWidth}
            isResizing={isResizingEditPane}
            onMouseDown={startResizingEditPane}
            onDoubleClick={resetEditPaneWidth}
            testId="book-preview-resize-handle"
            ariaLabel="拖动调整属性栏宽度，双击恢复默认宽度"
            title="拖动调整属性栏宽度，双击恢复默认宽度"
          />
        )}

        <div
          ref={editPaneContainerRef}
          data-testid="family-settings-contextual-edit-pane"
          style={
            {
              '--book-edit-width': `${editPaneWidth}px`,
            } as React.CSSProperties
          }
          className={`${
            mobilePane === 'edit' ? 'flex w-full flex-1' : 'hidden'
          } lg:flex min-w-0 h-full min-h-0 flex-col overflow-hidden bg-background ${
            previewOpen
              ? 'lg:flex-none lg:shrink-0 lg:w-[var(--book-edit-width)] border-l border-border'
              : 'lg:flex-1'
          }`}
        >
          <BookInspectorDrillProvider
            resetKey={`${source.scope}:${source.entityKey}:${controlledFamilyFocus ?? effectiveSection}`}
          >
            <WorkbenchInspectorBody
              section={breadcrumb.section}
              title={breadcrumb.title}
              statusTestId={
                isFamily
                  ? 'unified-autosave-status'
                  : 'book-settings-autosave-status'
              }
              autoSaveStatus={renderAutoSaveStatus()}
              previewOpen={previewOpen}
              onExpandPreview={() => setPreviewOpen(true)}
            >
              {settingsContent}
            </WorkbenchInspectorBody>
          </BookInspectorDrillProvider>
        </div>
      </div>
    </div>
  );
};

interface WorkbenchInspectorBodyProps {
  section?: string;
  title: string;
  statusTestId: string;
  autoSaveStatus: React.ReactNode;
  previewOpen: boolean;
  onExpandPreview: () => void;
  children: React.ReactNode;
}

/**
 * 与谱书右侧属性栏统一的 NocoDB 风格工作台编辑区（ADR-0199 / ADR-0214）：
 * 顶部 40px InspectorHeaderBar + 面板内下钻视图（BookInspectorDrillProvider）。
 */
const WorkbenchInspectorBody: React.FC<WorkbenchInspectorBodyProps> = ({
  section,
  title,
  statusTestId,
  autoSaveStatus,
  previewOpen,
  onExpandPreview,
  children,
}) => {
  const drill = useBookInspectorDrill();
  const activeDrill = drill?.activeDrill;

  const headerAction = (
    <div className="flex items-center gap-2 shrink-0">
      <div
        role="status"
        aria-live="polite"
        data-testid={statusTestId}
        className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground shrink-0"
      >
        {autoSaveStatus}
      </div>
      {!previewOpen && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="family-expand-preview-btn"
          onClick={onExpandPreview}
          className="hidden lg:inline-flex h-6 px-2 text-[11.5px] gap-1 shrink-0"
        >
          <PanelRightOpen size={12} />
          <span>展开预览</span>
        </Button>
      )}
    </div>
  );

  return (
    <>
      <InspectorHeaderBar
        section={activeDrill ? undefined : section}
        title={activeDrill ? activeDrill.title : title}
        backLabel={activeDrill ? title : undefined}
        onBack={activeDrill ? drill.closeDrill : undefined}
        action={activeDrill ? undefined : headerAction}
      />
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-background">
        <div className="w-full px-4 py-4 pb-16 flex flex-col gap-5 min-w-0">
          {activeDrill ? activeDrill.render(drill.closeDrill) : children}
        </div>
      </div>
    </>
  );
};
