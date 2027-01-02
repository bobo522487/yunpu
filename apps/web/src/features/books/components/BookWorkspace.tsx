import { useNavigate } from '@tanstack/react-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { useBookStore } from '../../../store/useBookStore';
import { useProjectArticlesSnapshot } from '../../articles/queries';
import { makeArticleStorageKey } from '../../articles/articleData';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { countFamilyBookableAssets } from '../domain/bookAutoAssemble';
import { resolveClickableCanvasSpecsForTarget } from '../domain/bookCanvasComponentRegistry';
import { resolveEnabledFixedPages } from '../domain/bookCatalog';
import { resolveFocusedCanvasPages, resolveTargetForFixedPage } from '../domain/bookFocusedCanvas';
import {
  COLLAPSED_BOOK_LEFT_PX,
  MIN_BOOK_LEFT_PX,
  MIN_BOOK_RIGHT_PX,
  useBookPaneRatios,
} from '../hooks/useBookPaneRatios';
import { useBookCanvasComponentActions } from '../hooks/useBookCanvasComponentActions';
import { useBookUrlSelectionSync } from '../hooks/useBookUrlSelectionSync';
import { useBookWorkspaceLiveCompile } from '../hooks/useBookWorkspaceLiveCompile';
import { useBookWorkspacePublishBridge } from '../hooks/useBookWorkspacePublishBridge';
import { useBookWorkspaceState } from '../hooks/useBookWorkspaceState';
import {
  resolveChecklistKeyFromTarget,
  resolveWorkspaceTargetFromNodeId,
  serializeWorkspaceNodeParam,
  serializeWorkspaceTargetParam,
  type BookWorkspaceTarget,
} from '../domain/bookWorkspaceSelection';
import {
  resolveBookWorkspaceViewMode,
  type BookWorkspaceSearch,
} from '../domain/bookWorkspaceStep';
import {
  invalidateBooksList,
  resetBookSave,
  retryBookSave,
  useBookActions,
  useBookEditionQuery,
  useBookEditionsQuery,
  useBookQrCodeQuery,
  useBookSaveState,
  useBooksQuery,
} from '../queries';
import type { BookWidgetInstance, FixedBookPageKey } from '../types';
import { AddArticleModal } from './AddArticleModal';
import { AddLineageModal } from './AddLineageModal';
import { BookFocusedCanvasStage } from './BookFocusedCanvasStage';
import { BookBasicInfoModal } from './BookBasicInfoModal';
import { useLineageStore } from '../../../store/useLineageStore';
import {
  runBookPreflightAudit,
  type BookPreflightAction,
} from '../domain/bookPreflightAudit';
import { BookOverviewHub } from './BookOverviewHub';
import { BookWorkspaceEmptyState } from './BookWorkspaceEmptyState';
import { BookContentChecklist } from './BookContentChecklist';
import { BookContextualEditPane } from './BookContextualEditPane';
import { BookLaunchPreviewOverlay } from './BookLaunchPreviewOverlay';
import { BookPreviewResizeHandle } from './BookPreviewResizeHandle';
import { BookPublishModal } from './BookPublishModal';
import { BookPublishPopover } from './BookPublishPopover';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import {
  BookEditSessionProvider,
  bumpBookRevision,
  type BookEditSessionValue,
} from '../context/BookEditSessionContext';
import { BookSharePopover } from './BookSharePopover';
import { BookSidebarComponentTree } from './BookSidebarComponentTree';
import { type BookUnifiedReaderStageHandle } from './BookUnifiedReaderStage';
import { BookViewerReader } from './BookViewerReader';
import { BookWidgetPaletteModal } from './BookWidgetPaletteModal';
import { RemoveFixedPageDialog } from './RemoveFixedPageDialog';
import {
  BookWorkspaceMobileBar,
  BookWorkspaceTopBar,
} from './BookWorkspaceTopBar';

export interface BookWorkspaceProps {
  search: BookWorkspaceSearch;
  onSearchChange: (
    next: BookWorkspaceSearch,
    options?: { replace?: boolean },
  ) => void;
}

/**
 * NocoDB 风格四栏谱书工作台（ADR-0196 / ADR-0199 / ADR-0200）：
 * - 顶部唯一 48px 极简顶栏（卷名与状态 / 全书设置 / 版本导出 / 预览 / 分享 / 发布）；
 * - 桌面端将多级「文件夹 → 页面」树投射至 ProjectSidebar 谱书节点下方，收束为四栏布局；
 * - 中央全天候实时书页画布 + 底部悬浮控制条；
 * - 右侧扁平属性检查器（ADR-0199）。
 */
export const BookWorkspace: React.FC<BookWorkspaceProps> = ({
  search,
  onSearchChange,
}) => {
  const {
    projectId: activeProjectId,
    project: activeProject,
    surname: projectSurname,
    canWrite,
    capabilities,
  } = useActiveProject();

  const { articleTree, articlesByKey } =
    useProjectArticlesSnapshot(activeProjectId);
  const { lineageTree, personsByChart, graphIndexByChart } =
    useProjectLineageSnapshot(activeProjectId, { includeDetails: true });

  const { data: books = [], isPending: booksLoading } =
    useBooksQuery(activeProjectId);
  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const selectBook = useBookStore((s) => s.selectBook);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const bookActions = useBookActions(activeProjectId);
  const {
    createBook,
    updateBookMeta,
    replaceBookSections,
    dispatchCatalogCommand: rawDispatchCatalogCommand,
    generateEdition,
  } = bookActions;
  const { data: familyLayoutRecord } =
    useFamilyLayoutConfigQuery(activeProjectId);

  const [activePreviewPages, setActivePreviewPages] = useState<number[]>([1]);
  const [pendingRemoveFixedPage, setPendingRemoveFixedPage] = useState<FixedBookPageKey | null>(null);
  const stageHandleRef = useRef<BookUnifiedReaderStageHandle | null>(null);
  const lastRestoredNodeKeyRef = useRef<string>('');

  const selectedBookId =
    selectedBookIdByProject[activeProjectId] || books[0]?.id || '';

  const activeBook = useMemo(() => {
    const selected = books.find((b) => b.id === selectedBookId);
    return selected ?? books[0] ?? null;
  }, [books, selectedBookId]);

  const activeBookId = activeBook?.id ?? '';
  const { data: bookEditions = [], isLoading: editionsLoading } =
    useBookEditionsQuery(activeProjectId, activeBookId, {
      publishedOnly: !canWrite,
    });
  const latestPublishedEditionId = !canWrite
    ? (bookEditions[0]?.id ?? '')
    : '';
  const {
    data: publishedEditionDetail,
    isLoading: publishedEditionLoading,
  } = useBookEditionQuery(
    activeProjectId,
    activeBookId,
    latestPublishedEditionId,
    { enabled: !canWrite && Boolean(latestPublishedEditionId) },
  );
  const { data: bookQrCode } = useBookQrCodeQuery(
    activeProjectId,
    activeBookId,
  );
  const saveState = useBookSaveState(activeProjectId, activeBookId);

  useBookUrlSelectionSync({
    activeProjectId,
    books,
    search,
    selectedBookIdByProject,
    selectBook,
    onSearchChange,
  });

  const {
    selectedTarget,
    setSelectedTarget,
    chapterArticleModal,
    setChapterArticleModal,
    quickLineageModalOpen,
    setQuickLineageModalOpen,
    focusedSubIndex,
    setFocusedSubIndex,
    createModalOpen,
    setCreateModalOpen,
    creatingBook,
    createBookError,
    setCreateBookError,
    publishModalOpen,
    setPublishModalOpen,
    launchPreviewOpen,
    mobilePane,
    setMobilePane,
    checklistCollapsed,
    setChecklistCollapsed,
    previewTargetPage,
    previewTargetSeq,
    readerToolbarState,
    setReaderToolbarState,
    handleEmptyCreateBook,
    jumpPreviewSilently,
    handleJumpToPage,
    handleOpenGlobalSettings,
    handleOpenLaunchPreview,
    handleExitLaunchPreview,
    handleMobilePaneChange,
    openBuildModal,
  } = useBookWorkspaceState({
    activeProjectId,
    activeBook,
    search,
    onSearchChange,
    createBook,
    selectBook,
    articleTree,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
  });

  const resolvedHall = activeProject?.hallName || '';

  const {
    catalogAuditIssues,
    liveEdition,
    pageRanges,
    physicalPageRanges,
    handleGenerateEdition,
    handleSyncAllFamilyContent,
  } = useBookWorkspaceLiveCompile({
    activeProjectId,
    activeBook,
    projectSurname: projectSurname || undefined,
    resolvedHall,
    generationWords: activeProject?.generationWords,
    bookQrCode,
    articleTree,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    generateEdition,
    replaceBookSections,
  });

  const livePageCount = liveEdition?.pages.length ?? 0;
  const preflightReport = useMemo(
    () =>
      activeBook
        ? runBookPreflightAudit({
            projectId: activeProjectId,
            book: activeBook,
            surname: projectSurname || undefined,
            livePageCount,
            articlesByKey,
            lineageTree,
            personsByChart,
            graphIndexByChart,
          })
        : undefined,
    [
      activeProjectId,
      activeBook,
      projectSurname,
      livePageCount,
      articlesByKey,
      lineageTree,
      personsByChart,
      graphIndexByChart,
    ],
  );

  const handlePreflightAction = useCallback(
    (action: BookPreflightAction) => {
      if (!activeBook) return;
      if (action.kind === 'edit_book') {
        onSearchChange({ book: activeBook.id, mode: 'edit' });
        return;
      }
      if (action.kind === 'open_article') {
        void navigate({
          to: '/projects/$projectId/articles',
          params: { projectId: activeProjectId },
          search: {
            articleId: action.articleId,
            fromBook: activeBook.id,
          },
        });
        return;
      }
      if (action.kind === 'open_person') {
        const lineageState = useLineageStore.getState();
        lineageState.selectNode(activeProjectId, action.chartId);
        lineageState.selectPerson(
          activeProjectId,
          action.chartId,
          action.personId,
        );
        void navigate({
          to: '/projects/$projectId/lineage',
          params: { projectId: activeProjectId },
        });
      }
    },
    [activeBook, activeProjectId, navigate, onSearchChange],
  );

  const {
    splitContainerRef,
    leftRatio,
    rightRatio,
    leftWidthPx,
    rightWidthPx,
    leftMinPx,
    leftMaxPx,
    rightMinPx,
    rightMaxPx,
    isResizingLeft,
    isResizingRight,
    startResizingLeft,
    startResizingRight,
    resetRatios,
  } = useBookPaneRatios({ leftCollapsed: checklistCollapsed });

  const {
    isSidebarMounted,
    portalHost,
    isPortaledToSidebar,
    componentPortalHost,
    isComponentPortaledToSidebar,
    checklistExternalAction,
    publishWorkflow,
    publishedEditionSeq,
    hasUnpublishedChanges,
    handlePublishToMiniProgram,
    handleUnpublishFromMiniProgram,
  } = useBookWorkspacePublishBridge({
    activeBook,
    canWrite,
    bookEditions,
    resolvedHall,
    livePages: liveEdition?.pages ?? [],
    liveLayout: liveEdition?.layoutSnapshot ?? activeBook?.layoutConfig,
    familyLayout: familyLayoutRecord?.layoutConfig,
    onGenerateEdition: handleGenerateEdition,
    actions: bookActions,
    onSyncAllFamilyContent: handleSyncAllFamilyContent,
  });

  const setHasComponents = useBookSidebarSlotStore((s) => s.setHasComponents);
  const setActiveItemKey = useBookSidebarSlotStore((s) => s.setActiveItemKey);

  const sidebarFrontMatterSpecs = useMemo(
    () =>
      selectedTarget.kind === 'canvas_page'
        ? []
        : resolveClickableCanvasSpecsForTarget(selectedTarget),
    [selectedTarget],
  );

  const activeChecklistKey = useMemo(
    () => resolveChecklistKeyFromTarget(selectedTarget),
    [selectedTarget],
  );

  const isOverviewMode = resolveBookWorkspaceViewMode(search) === 'overview';

  useEffect(() => {
    setHasComponents(
      activeBook?.id ?? null,
      Boolean(activeBook) && !isOverviewMode,
    );
    return () => {
      setHasComponents(null, false);
    };
  }, [activeBook, isOverviewMode, setHasComponents]);

  useEffect(() => {
    setActiveItemKey(
      activeBook?.id ?? null,
      isOverviewMode ? null : activeChecklistKey,
    );
    return () => {
      setActiveItemKey(null, null);
    };
  }, [activeBook?.id, activeChecklistKey, isOverviewMode, setActiveItemKey]);

  const handleActivePagesChange = useCallback((pages1Based: number[]) => {
    setActivePreviewPages(pages1Based);
  }, []);

  const [lastCanvasTarget, setLastCanvasTarget] =
    useState<BookWorkspaceTarget | null>(() =>
      selectedTarget.kind === 'global' ? null : selectedTarget,
    );

  useEffect(() => {
    if (selectedTarget.kind !== 'global') {
      setLastCanvasTarget(selectedTarget);
    }
  }, [selectedTarget]);

  useEffect(() => {
    if (!activeBook || !search.node) return;
    const restoreKey = `${activeBook.id}:${search.node}`;
    if (lastRestoredNodeKeyRef.current === restoreKey) return;
    const resolved = resolveWorkspaceTargetFromNodeId(activeBook, search.node);
    if (!resolved) {
      lastRestoredNodeKeyRef.current = restoreKey;
      return;
    }
    if (search.target === 'global') {
      setLastCanvasTarget(resolved);
    } else {
      setSelectedTarget(resolved);
    }
    const startPage = physicalPageRanges[search.node]?.start;
    if (typeof startPage === 'number' && startPage >= 1) {
      lastRestoredNodeKeyRef.current = restoreKey;
      jumpPreviewSilently(startPage);
    }
  }, [activeBook, search.node, search.target, physicalPageRanges, jumpPreviewSilently, setSelectedTarget]);

  const handleSelectTarget = (
    nextTarget: BookWorkspaceTarget,
    physicalPage?: number,
  ) => {
    setSelectedTarget(nextTarget);
    const nextSlice = resolveFocusedCanvasPages(liveEdition?.pages ?? [], nextTarget, activeBook);
    setFocusedSubIndex(nextSlice.defaultSubIndex);
    if (typeof physicalPage === 'number' && physicalPage >= 1) {
      jumpPreviewSilently(physicalPage);
    }
    setMobilePane('preview');
    const nextNodeParam = serializeWorkspaceNodeParam(nextTarget);
    if (activeBook) {
      if (nextNodeParam) {
        lastRestoredNodeKeyRef.current = `${activeBook.id}:${nextNodeParam}`;
      }
      onSearchChange(
        {
          book: activeBook.id,
          mode: 'edit',
          target: serializeWorkspaceTargetParam(nextTarget),
          node: nextNodeParam,
          panel: undefined,
        },
        { replace: true },
      );
    }
  };

  const [revisionsByBookId, setRevisionsByBookId] = useState<
    Record<string, number>
  >({});
  const [copiedWidget, setCopiedWidget] = useState<BookWidgetInstance | null>(
    null,
  );
  const handleHistoryApplied = useCallback((bookId: string) => {
    setRevisionsByBookId((prev) => bumpBookRevision(prev, bookId));
  }, []);

  const canvasActions = useBookCanvasComponentActions({
    book: activeBook ?? null,
    layout: liveEdition?.layoutSnapshot ?? activeBook?.layoutConfig ?? null,
    canWrite,
    selectedTarget,
    updateBookMeta,
    rawDispatchCatalogCommand,
    onSelectTarget: handleSelectTarget,
    onHistoryApplied: handleHistoryApplied,
    onCopyWidget: setCopiedWidget,
  });
  const bookEditSession = useMemo<BookEditSessionValue>(
    () => ({
      bookId: activeBook?.id ?? null,
      recordBeforeChange: canvasActions.history.recordBeforeChange,
      revisionsByBookId,
      copiedWidget,
      setCopiedWidget,
    }),
    [
      activeBook?.id,
      canvasActions.history.recordBeforeChange,
      revisionsByBookId,
      copiedWidget,
    ],
  );
  const dispatchCatalogCommand = canvasActions.dispatchCatalogCommand;

  if (booksLoading && !activeBook) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-background text-[13px] text-muted-foreground">
        正在加载谱书工作台…
      </div>
    );
  }

  if (!activeBook || !liveEdition) {
    return (
      <BookWorkspaceEmptyState
        canWrite={canWrite}
        familyName={activeProject?.name ?? ''}
        familyHallName={activeProject?.hallName ?? ''}
        familyJunwang={activeProject?.junwang ?? ''}
        familyLayout={familyLayoutRecord?.layoutConfig}
        existingBookCount={books.length}
        createModalOpen={createModalOpen}
        creatingBook={creatingBook}
        createBookError={createBookError}
        onOpenCreateModal={() => {
          setCreateBookError(null);
          setCreateModalOpen(true);
        }}
        onCloseCreateModal={() => {
          if (!creatingBook) setCreateModalOpen(false);
        }}
        onSubmitCreate={handleEmptyCreateBook}
      />
    );
  }

  const totalPages = liveEdition.pages?.length ?? 0;

  if (!canWrite) {
    if (
      editionsLoading ||
      (Boolean(latestPublishedEditionId) && publishedEditionLoading)
    ) {
      return (
        <div className="flex-1 flex items-center justify-center p-6 bg-background text-[13px] text-muted-foreground">
          正在加载谱书内容…
        </div>
      );
    }
    if (!publishedEditionDetail) {
      return (
        <div className="flex-1 flex items-center justify-center p-6 bg-background">
          <div className="max-w-md text-center space-y-2">
            <h2 className="text-[18px] font-bold text-foreground">
              暂无可阅览谱书版本
            </h2>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              当前谱书尚未发布可供只读查看的谱书版本。
            </p>
          </div>
        </div>
      );
    }
    return (
      <BookViewerReader
        key={publishedEditionDetail.id}
        book={activeBook}
        edition={publishedEditionDetail}
        resolvedHall={resolvedHall}
      />
    );
  }

  const readerTitle = activeBook.volumeNo
    ? `${activeBook.bookName} ${activeBook.volumeNo}`
    : activeBook.bookName;

  const enabledFixedPages = resolveEnabledFixedPages(activeBook.sections);
  const familyAssetCounts = countFamilyBookableAssets({ articleTree, lineageTree });
  const canvasTarget =
    selectedTarget.kind === 'global' && lastCanvasTarget
      ? lastCanvasTarget
      : selectedTarget;
  const focusedSlice = resolveFocusedCanvasPages(liveEdition.pages ?? [], canvasTarget, activeBook);
  const handleAddFixedPage = (pageKey: FixedBookPageKey) => {
    dispatchCatalogCommand(activeBook.id, { type: 'add_fixed_page', pageKey });
    setFocusedSubIndex(pageKey === 'back_cover' ? 1 : 0);
    handleSelectTarget(resolveTargetForFixedPage(pageKey));
  };
  const handleRemoveFixedPage = (pageKey: FixedBookPageKey) => setPendingRemoveFixedPage(pageKey);

  const renderChecklist = (variant: 'standalone' | 'sidebar-tree') => (
    <BookContentChecklist
      projectId={activeProjectId}
      book={activeBook}
      variant={variant}
      externalAction={checklistExternalAction}
      auditIssues={catalogAuditIssues}
      compiledPages={liveEdition.pages ?? []}
      pageRanges={pageRanges}
      physicalPageRanges={physicalPageRanges}
      activePreviewPages={activePreviewPages}
      selectedTargetKey={
        isOverviewMode ? null : resolveChecklistKeyFromTarget(selectedTarget)
      }
      lockHighlightToSelection={!launchPreviewOpen}
      tocHidden={(liveEdition.layoutSnapshot ?? activeBook.layoutConfig).showToc === false}
      lineageTree={lineageTree}
      personsByChart={personsByChart}
      graphIndexByChart={graphIndexByChart}
      articleTree={articleTree}
      articlesByKey={articlesByKey}
      dispatchCatalogCommand={dispatchCatalogCommand}
      onSyncAllFamilyContent={handleSyncAllFamilyContent}
      onJumpToPage={handleJumpToPage}
      onSelectTarget={handleSelectTarget}
      collapsed={variant === 'standalone' ? checklistCollapsed : false}
      onToggleCollapse={
        variant === 'standalone'
          ? () => setChecklistCollapsed((v) => !v)
          : undefined
      }
      isGlobalSettingsActive={selectedTarget.kind === 'global'}
      onOpenGlobalSettings={handleOpenGlobalSettings}
      totalPages={totalPages}
      publishedEditionSeq={publishedEditionSeq}
      saveState={saveState}
      onRetrySave={() => retryBookSave(activeProjectId, activeBook.id)}
      onResetSave={() => {
        resetBookSave(activeProjectId, activeBook.id);
        void invalidateBooksList(queryClient, activeProjectId);
      }}
      onOpenBuildModal={openBuildModal}
      selectedCanvasWidgetId={
        selectedTarget.kind === 'canvas_page' ? selectedTarget.widgetId : null
      }
      onSelectCanvasWidget={canvasActions.handleSelectCanvasWidget}
      onRequestAddCanvasPage={canvasActions.openCreateCanvasPageModal}
      onRequestAddCanvasWidget={canvasActions.openAddCanvasWidgetModal}
      hideGlobalActions
    />
  );

  if (isOverviewMode) {
    return (
      <BookEditSessionProvider value={bookEditSession}>
        {isPortaledToSidebar && portalHost
          ? createPortal(renderChecklist('sidebar-tree'), portalHost)
          : null}
        <BookOverviewHub
          projectId={activeProjectId}
          books={books}
          book={activeBook}
          editions={bookEditions}
          surname={projectSurname || undefined}
          resolvedHall={resolvedHall}
          livePageCount={totalPages}
          livePages={liveEdition.pages}
          liveContentHash={liveEdition.contentHash ?? undefined}
          currentBookLayout={liveEdition.layoutSnapshot ?? activeBook.layoutConfig}
          currentFamilyLayout={familyLayoutRecord?.layoutConfig}
          auditIssues={catalogAuditIssues}
          preflightReport={preflightReport}
          onPreflightAction={handlePreflightAction}
          canExportArchive={canWrite}
          bookQrCode={bookQrCode}
          onSelectBook={(nextBookId) => {
            selectBook(activeProjectId, nextBookId);
            onSearchChange({ book: nextBookId, mode: 'overview' });
          }}
          onOpenCreateBook={() => {
            setCreateBookError(null);
            setCreateModalOpen(true);
          }}
          onEnterEditor={() => {
            onSearchChange({
              book: activeBook.id,
              mode: 'edit',
            });
          }}
          onGenerateNewEdition={handleGenerateEdition}
        />
        <BookBasicInfoModal
          open={createModalOpen}
          mode="create"
          familyName={activeProject?.name ?? ''}
          familyHallName={activeProject?.hallName ?? ''}
          familyJunwang={activeProject?.junwang ?? ''}
          familyLayout={familyLayoutRecord?.layoutConfig}
          existingBookCount={books.length}
          submitting={creatingBook}
          error={createBookError}
          onClose={() => {
            if (!creatingBook) setCreateModalOpen(false);
          }}
          onSubmit={handleEmptyCreateBook}
        />
      </BookEditSessionProvider>
    );
  }

  const renderSidebarComponentTree = () => (
    <BookSidebarComponentTree
      target={selectedTarget}
      widgetHost={canvasActions.widgetHost}
      frontMatterSpecs={sidebarFrontMatterSpecs}
      layout={liveEdition.layoutSnapshot ?? activeBook.layoutConfig}
      canWrite={canWrite}
      selectedComponentId={canvasActions.selectedComponentId}
      onSelectComponent={canvasActions.handleSelectCanvasComponent}
      onClearComponentSelection={() =>
        canvasActions.handleSelectCanvasComponent(null)
      }
      onToggleComponentVisibility={canvasActions.handleToggleComponentVisibility}
    />
  );

  const sharePopoverNode = (
    <BookSharePopover
      projectId={activeProjectId}
      book={activeBook}
      publishedSeq={publishedEditionSeq}
      bookQrCode={bookQrCode}
      publishing={publishWorkflow.publishing}
      onQuickPublish={handlePublishToMiniProgram}
    />
  );

  const publishPopoverNode = (
    <BookPublishPopover
      publishedEdition={publishWorkflow.publishedEdition}
      publishedSeq={publishedEditionSeq}
      isOutdated={publishWorkflow.publishedFreshness.isOutdated}
      outdatedLabel={publishWorkflow.publishedFreshness.badgeLabel ?? undefined}
      livePageCount={totalPages}
      editionsCount={bookEditions.length}
      atLimit={publishWorkflow.atLimit}
      auditIssues={catalogAuditIssues}
      publishing={publishWorkflow.publishing}
      publishStage={publishWorkflow.publishStage}
      unpublishing={publishWorkflow.unpublishing}
      busy={publishWorkflow.busy}
      onBuildAndPublish={handlePublishToMiniProgram}
      onUnpublish={handleUnpublishFromMiniProgram}
      onOpenVersionsModal={openBuildModal}
    />
  );

  return (
    <BookEditSessionProvider value={bookEditSession}>
      <div
        data-testid="book-workbench-unified"
        className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden"
      >
      {isPortaledToSidebar && portalHost
        ? createPortal(renderChecklist('sidebar-tree'), portalHost)
        : null}
      {isComponentPortaledToSidebar && componentPortalHost
        ? createPortal(renderSidebarComponentTree(), componentPortalHost)
        : null}

      <BookWorkspaceTopBar
        book={activeBook}
        onBackToOverview={() => {
          onSearchChange({
            book: activeBook.id,
            mode: 'overview',
            target: undefined,
            node: undefined,
            panel: undefined,
            step: undefined,
          });
        }}
        saveState={saveState}
        onRetrySave={() => retryBookSave(activeProjectId, activeBook.id)}
        onResetSave={() => {
          resetBookSave(activeProjectId, activeBook.id);
          void invalidateBooksList(queryClient, activeProjectId);
        }}
        publishedEditionSeq={publishedEditionSeq}
        hasUnpublishedChanges={hasUnpublishedChanges}
        isGlobalSettingsActive={selectedTarget.kind === 'global'}
        onOpenGlobalSettings={handleOpenGlobalSettings}
        onOpenBuildModal={openBuildModal}
        onOpenLaunchPreview={handleOpenLaunchPreview}
        canUndo={canvasActions.history.canUndo}
        canRedo={canvasActions.history.canRedo}
        onUndo={canvasActions.history.handleUndo}
        onRedo={canvasActions.history.handleRedo}
        shareSlot={sharePopoverNode}
        publishSlot={publishPopoverNode}
      />

      <BookWorkspaceMobileBar
        mobilePane={mobilePane}
        totalPages={totalPages}
        onSelectPane={handleMobilePaneChange}
      />

      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex overflow-hidden"
      >
        {!isSidebarMounted && (
          <>
            <div
              data-testid="book-workspace-left-pane-outline"
              style={
                {
                  '--book-checklist-basis': checklistCollapsed
                    ? `${COLLAPSED_BOOK_LEFT_PX}px`
                    : `${(leftRatio * 100).toFixed(2)}%`,
                  '--book-checklist-min': checklistCollapsed
                    ? `${COLLAPSED_BOOK_LEFT_PX}px`
                    : `${MIN_BOOK_LEFT_PX}px`,
                } as React.CSSProperties
              }
              className={`${
                mobilePane === 'outline' ? 'flex w-full' : 'hidden'
              } lg:flex lg:grow-0 lg:shrink lg:w-[var(--book-checklist-basis)] lg:min-w-[var(--book-checklist-min)] min-w-0 h-full min-h-0 flex-col`}
            >
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {renderChecklist('standalone')}
              </div>
              {!checklistCollapsed && (
                <div className="h-[38%] min-h-[140px] shrink-0 border-t border-border/75 flex flex-col overflow-hidden">
                  {renderSidebarComponentTree()}
                </div>
              )}
            </div>
            {!checklistCollapsed && (
              <BookPreviewResizeHandle
                width={leftWidthPx}
                minWidth={leftMinPx}
                maxWidth={leftMaxPx}
                isResizing={isResizingLeft}
                onMouseDown={startResizingLeft}
                onDoubleClick={resetRatios}
                testId="book-checklist-resize-handle"
                ariaLabel="拖动调整谱书内容区宽度，双击恢复默认比例"
                title="拖动调整谱书内容区宽度，双击恢复默认比例"
              />
            )}
          </>
        )}

        <div
          data-testid="book-live-preview-pane"
          className={`${
            mobilePane === 'preview' ||
            (selectedTarget.kind === 'article' && mobilePane === 'edit')
              ? 'flex w-full flex-1'
              : 'hidden'
          } relative lg:flex lg:flex-1 lg:min-w-[320px] min-w-0 h-full min-h-0 flex-col overflow-hidden`}
        >
          <BookFocusedCanvasStage
            projectId={activeProjectId}
            focusedArticle={
              selectedTarget.kind === 'article' && activeProjectId
                ? (articlesByKey[
                    makeArticleStorageKey(
                      activeProjectId,
                      selectedTarget.articleId,
                    )
                  ] ??
                  articlesByKey[selectedTarget.articleId] ??
                  null)
                : null
            }
            book={activeBook}
            readerTitle={readerTitle}
            layout={liveEdition.layoutSnapshot ?? activeBook.layoutConfig}
            resolvedHall={resolvedHall}
            totalPages={totalPages}
            allPages={liveEdition.pages}
            enabledFixedPages={enabledFixedPages}
            familyAssetCounts={familyAssetCounts}
            focusedTargetKind={canvasTarget.kind}
            focusedSlice={focusedSlice}
            focusedSubIndex={focusedSubIndex}
            onChangeSubIndex={setFocusedSubIndex}
            canWrite={canWrite}
            designMode={!launchPreviewOpen}
            stageHandleRef={stageHandleRef}
            readerToolbarState={readerToolbarState}
            onToolbarStateChange={setReaderToolbarState}
            targetPageNumber={previewTargetPage}
            targetPageSeq={previewTargetSeq}
            onActivePagesChange={handleActivePagesChange}
            selectedComponentId={canvasActions.selectedComponentId}
            onSelectComponent={canvasActions.handleSelectCanvasComponent}
            onCommitComponentText={canvasActions.handleCommitComponentText}
            onHideComponent={(id) =>
              canvasActions.handleToggleComponentVisibility(id, false)
            }
            onResetComponentStyle={(id) =>
              canvasActions.handleUpdateComponentStyle(id, null)
            }
            onUpdateComponentBox={canvasActions.handleUpdateComponentBox}
            onReorderCanvasWidgets={canvasActions.handleReorderCanvasWidgets}
            onCopyCanvasWidget={canvasActions.handleCopyCanvasWidget}
            onAddFixedPage={handleAddFixedPage}
            onAddArticle={() => setChapterArticleModal({ volumeId: 'body' })}
            onAddLineage={() => setQuickLineageModalOpen(true)}
            onAddCanvasPage={() =>
              canvasActions.openCreateCanvasPageModal('body')
            }
            onAutoAssemble={handleSyncAllFamilyContent}
            onOpenLaunchPreview={handleOpenLaunchPreview}
          />
        </div>

        {selectedTarget.kind !== 'article' && (
          <>
            <BookPreviewResizeHandle
              width={rightWidthPx}
              minWidth={rightMinPx}
              maxWidth={rightMaxPx}
              isResizing={isResizingRight}
              onMouseDown={startResizingRight}
              onDoubleClick={resetRatios}
              testId="book-edit-pane-resize-handle"
              ariaLabel="拖动调整属性设置区宽度，双击恢复默认比例"
              title="拖动调整属性设置区宽度，双击恢复默认比例"
            />

            <div
              data-testid="book-contextual-edit-pane"
              style={
                {
                  '--book-inspector-basis': `${(rightRatio * 100).toFixed(2)}%`,
                  '--book-inspector-min': `${MIN_BOOK_RIGHT_PX}px`,
                } as React.CSSProperties
              }
              className={`${
                mobilePane === 'edit' ? 'flex w-full flex-1' : 'hidden'
              } lg:flex lg:flex-none lg:shrink-0 lg:w-[var(--book-inspector-basis)] lg:min-w-[var(--book-inspector-min)] border-l border-border/75 min-w-0 h-full min-h-0 flex-col overflow-hidden`}
            >
              <BookContextualEditPane
                projectId={activeProjectId}
                familyName={activeProject?.name ?? ''}
                hallName={resolvedHall}
                book={activeBook}
                books={books}
                layout={liveEdition.layoutSnapshot ?? activeBook.layoutConfig}
                compiledPages={liveEdition.pages ?? []}
                target={selectedTarget}
                articlesByKey={articlesByKey}
                lineageTree={lineageTree}
                personsByChart={personsByChart}
                generationWords={activeProject?.generationWords ?? []}
                canWrite={canWrite}
                canEditFamilyLayout={capabilities.canEditFamilyLayout}
                dispatchCatalogCommand={dispatchCatalogCommand}
                onSelectTarget={handleSelectTarget}
                onRequestAddArticle={(volumeId, chapter) =>
                  setChapterArticleModal({ volumeId, chapter })
                }
                onRequestAddCanvasWidget={canvasActions.openAddCanvasWidgetModal}
                onUpdateFrontMatterWidgets={
                  canvasActions.handleUpdateFrontMatterWidgets
                }
                selectedComponentId={canvasActions.selectedComponentId}
                onSelectComponent={canvasActions.handleSelectCanvasComponent}
                onClearComponentSelection={() =>
                  canvasActions.handleSelectCanvasComponent(null)
                }
                onRemoveFixedPage={handleRemoveFixedPage}
                onCommitComponentText={canvasActions.handleCommitComponentText}
                onToggleComponentVisibility={
                  canvasActions.handleToggleComponentVisibility
                }
                onUpdateComponentStyle={canvasActions.handleUpdateComponentStyle}
              />
            </div>
          </>
        )}
      </div>

      <BookLaunchPreviewOverlay
        open={launchPreviewOpen}
        book={activeBook}
        title={readerTitle}
        pages={liveEdition.pages ?? []}
        layout={liveEdition.layoutSnapshot ?? activeBook.layoutConfig}
        resolvedHall={resolvedHall}
        initialPageNumber={readerToolbarState.currentPageNumber}
        onExit={handleExitLaunchPreview}
        onOpenVersionsModal={openBuildModal}
        shareSlot={sharePopoverNode}
        publishSlot={publishPopoverNode}
      />

      <AddArticleModal
        open={Boolean(chapterArticleModal)}
        projectId={activeProjectId}
        targetSectionTitle={chapterArticleModal?.chapter?.title ?? '正文'}
        book={activeBook}
        articleTree={articleTree}
        articlesByKey={articlesByKey}
        onClose={() => setChapterArticleModal(null)}
        onConfirm={(selectedArticles) => {
          if (!chapterArticleModal || selectedArticles.length === 0) return;
          dispatchCatalogCommand(activeBook.id, {
            type: 'add_articles',
            volumeId: chapterArticleModal.volumeId,
            chapterId: chapterArticleModal.chapter?.id,
            articles: selectedArticles,
          });
          setChapterArticleModal(null);
        }}
      />

      <AddLineageModal
        open={quickLineageModalOpen}
        projectId={activeProjectId}
        lineageTree={lineageTree}
        personsByChart={personsByChart}
        graphIndexByChart={graphIndexByChart}
        onClose={() => setQuickLineageModalOpen(false)}
        onConfirm={(payload) => {
          dispatchCatalogCommand(activeBook.id, { type: 'add_lineage_ref', volumeId: 'lineage', payload });
          setQuickLineageModalOpen(false);
        }}
      />

      <BookWidgetPaletteModal
        open={canvasActions.widgetPalette.open}
        mode={canvasActions.widgetPalette.mode}
        onClose={canvasActions.closeWidgetPalette}
        onSelectTemplate={canvasActions.handleSelectCanvasPageTemplate}
        onSelectWidget={canvasActions.handleInsertCanvasWidget}
      />

      <BookPublishModal
        open={publishModalOpen}
        book={activeBook}
        livePageCount={totalPages}
        livePages={liveEdition.pages ?? []}
        resolvedHall={resolvedHall}
        currentBookLayout={liveEdition.layoutSnapshot ?? activeBook.layoutConfig}
        currentFamilyLayout={familyLayoutRecord?.layoutConfig}
        auditIssues={catalogAuditIssues}
        bookQrCode={bookQrCode}
        onGenerateNewEdition={handleGenerateEdition}
        onClose={() => {
          setPublishModalOpen(false);
          if (search.step === 'editions') {
            onSearchChange({ book: activeBook.id }, { replace: true });
          }
        }}
      />

      <RemoveFixedPageDialog
        pageKey={pendingRemoveFixedPage}
        onConfirm={(pageKey) => {
          dispatchCatalogCommand(activeBook.id, { type: 'remove_fixed_page', pageKey });
          setSelectedTarget({ kind: 'global' });
        }}
        onCancel={() => setPendingRemoveFixedPage(null)}
      />
      </div>
    </BookEditSessionProvider>
  );
};
