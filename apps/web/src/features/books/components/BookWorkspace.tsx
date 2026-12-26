import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import { useProjectArticlesSnapshot } from '../../articles/queries';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import {
  compileBookEdition,
  computeCatalogPageRanges,
} from '../bookCompiler';
import { auditBookArticles } from '../domain/bookArticleAudit';
import { buildAutoAssembledBookSections } from '../domain/bookAutoAssemble';
import { useBookChecklistWidth } from '../hooks/useBookChecklistWidth';
import {
  resolveBookSplitPreviewOpen,
  useBookEditPaneWidth,
  WIDE_SPLIT_BREAKPOINT_PX,
} from '../hooks/useBookEditPaneWidth';
import { usePdfAlignedLiveEdition } from '../hooks/usePdfAlignedLiveEdition';
import {
  resolveChecklistKeyFromTarget,
  resolveInitialWorkspaceTarget,
  serializeWorkspaceTargetParam,
  type BookWorkspaceTarget,
} from '../domain/bookWorkspaceSelection';
import {
  resolveBookWorkspaceStep,
  resolveBookWorkspaceViewMode,
  type BookWorkspaceSearch,
  type BookWorkspaceViewMode,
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
import type { BookEdition, BookMetaInput, CatalogChapterNode } from '../types';
import { AddArticleModal } from './AddArticleModal';
import { BookWorkspaceEmptyState } from './BookWorkspaceEmptyState';
import { BookContentChecklist } from './BookContentChecklist';
import { BookContextualEditPane } from './BookContextualEditPane';
import { resolvePublishedEdition, type GenerateEditionOptions } from '../editions';
import { BookPreviewResizeHandle } from './BookPreviewResizeHandle';
import { BookPublishModal } from './BookPublishModal';
import { BookUnifiedReaderStage } from './BookUnifiedReaderStage';
import { BookViewerReader } from './BookViewerReader';
import { BookWorkspaceMobileBar } from './BookWorkspaceTopBar';

export interface BookWorkspaceProps {
  search: BookWorkspaceSearch;
  onSearchChange: (
    next: BookWorkspaceSearch,
    options?: { replace?: boolean },
  ) => void;
}

/**
 * 一体化谱书三栏分屏工作台（ADR-0190）：
 * - 移除主内容区顶栏，释放纵高；
 * - 左侧常驻九段书目大纲（默认 260px，可拖拽/一键折叠），顶行置「谱书设置」，底栏固定「制作谱书」；
 * - 右侧一分为二：中栏编辑区 + 右栏默认单页预览（设置类常驻预览，谱文类宽屏 >=1600px 默认展开）。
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

  const activeStep = resolveBookWorkspaceStep(search.step);
  const [viewMode, setViewMode] = useState<BookWorkspaceViewMode>(() =>
    resolveBookWorkspaceViewMode(search),
  );
  const [selectedTarget, setSelectedTarget] = useState<BookWorkspaceTarget>(
    () => resolveInitialWorkspaceTarget(search),
  );
  const [chapterArticleModal, setChapterArticleModal] = useState<{
    volumeId: string;
    chapter?: CatalogChapterNode;
  } | null>(null);

  const {
    createBook,
    replaceBookSections,
    dispatchCatalogCommand,
    generateEdition,
  } = useBookActions(activeProjectId);
  const { data: familyLayoutRecord } =
    useFamilyLayoutConfigQuery(activeProjectId);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creatingBook, setCreatingBook] = useState(false);
  const [createBookError, setCreateBookError] = useState<string | null>(null);

  const [publishModalOpen, setPublishModalOpen] = useState(
    activeStep === 'editions',
  );
  const [mobilePane, setMobilePane] = useState<'outline' | 'edit' | 'preview'>(
    () => (resolveBookWorkspaceViewMode(search) === 'edit' ? 'edit' : 'preview'),
  );
  const [checklistCollapsed, setChecklistCollapsed] = useState(false);
  const [isWideViewport, setIsWideViewport] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= WIDE_SPLIT_BREAKPOINT_PX
      : true,
  );
  const [articlePreviewOverride, setArticlePreviewOverride] = useState<
    boolean | null
  >(null);
  const [settingsPreviewOpen, setSettingsPreviewOpen] = useState(true);
  const [previewTargetPage, setPreviewTargetPage] = useState<number | null>(
    null,
  );
  const [previewTargetSeq, setPreviewTargetSeq] = useState(0);
  const [activePreviewPages, setActivePreviewPages] = useState<number[]>([1]);

  const lastUrlBookRef = useRef<string | undefined>(undefined);

  const selectedBookId =
    selectedBookIdByProject[activeProjectId] || books[0]?.id || '';

  const activeBook = useMemo(() => {
    const selected = books.find((b) => b.id === selectedBookId);
    if (selected) return selected;
    return books[0] || null;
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

  const publishedEditionSeq = useMemo(
    () => resolvePublishedEdition(bookEditions)?.seq ?? null,
    [bookEditions],
  );

  // 响应外部路由跳转（如谱书卡片齿轮按钮跳至 ?mode=edit&target=global）
  useEffect(() => {
    if (search.mode) {
      setViewMode(search.mode);
      setMobilePane(search.mode);
    } else if (search.panel === 'cover' || search.panel === 'layout') {
      setViewMode('edit');
      setMobilePane('edit');
    }
    if (
      search.target ||
      search.panel === 'cover' ||
      search.panel === 'layout'
    ) {
      setSelectedTarget(resolveInitialWorkspaceTarget(search));
    }
  }, [search.mode, search.target, search.panel]);

  const isArticleTarget = selectedTarget.kind === 'article';
  const isPreviewOpen = resolveBookSplitPreviewOpen({
    isArticle: isArticleTarget,
    isWideViewport,
    articleOverride: articlePreviewOverride,
    settingsOpen: settingsPreviewOpen,
  });

  // 监听宽屏断点（>=1600px），决定谱文态默认是否展开右侧对照预览
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(`(min-width: ${WIDE_SPLIT_BREAKPOINT_PX}px)`);
    const update = () => setIsWideViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const setDesktopPreviewOpen = useCallback(
    (open: boolean) => {
      if (isArticleTarget) {
        setArticlePreviewOverride(open);
      } else {
        setSettingsPreviewOpen(open);
      }
    },
    [isArticleTarget],
  );

  // 快捷键 Alt+P 快速切换右侧预览区展开/收起（移动端切换编辑/预览标签）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        const nextOpen = !isPreviewOpen;
        setDesktopPreviewOpen(nextOpen);
        const nextMode: BookWorkspaceViewMode = nextOpen ? 'preview' : 'edit';
        setViewMode(nextMode);
        setMobilePane(nextMode);
        if (activeBook) {
          onSearchChange(
            {
              book: activeBook.id,
              mode: nextMode,
              target: serializeWorkspaceTargetParam(selectedTarget),
            },
            { replace: true },
          );
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewOpen, setDesktopPreviewOpen, activeBook, selectedTarget, onSearchChange]);

  // 兼容旧链接 ?step=editions：自动打开「发布给族人」弹窗
  useEffect(() => {
    if (search.step === 'editions') {
      setPublishModalOpen(true);
    }
  }, [search.step]);

  // URL 与选中谱书双向同步（ADR-0099）
  useEffect(() => {
    if (!activeProjectId) {
      lastUrlBookRef.current = search.book;
      return;
    }
    const urlBook = search.book;
    const previousUrlBook = lastUrlBookRef.current;
    lastUrlBookRef.current = urlBook;
    const validUrlBook =
      urlBook && books.some((b) => b.id === urlBook) ? urlBook : '';
    const storeBook = selectedBookIdByProject[activeProjectId] ?? '';
    let targetBookId: string;
    if (urlBook && urlBook !== previousUrlBook && validUrlBook) {
      targetBookId = urlBook;
      if (storeBook !== urlBook) selectBook(activeProjectId, urlBook);
    } else if (
      validUrlBook &&
      (previousUrlBook === undefined || previousUrlBook === urlBook) &&
      storeBook === urlBook
    ) {
      targetBookId = urlBook;
    } else {
      const storeValid = books.some((b) => b.id === storeBook);
      targetBookId = storeValid
        ? storeBook
        : validUrlBook || books[0]?.id || '';
      if (targetBookId && storeBook !== targetBookId) {
        selectBook(activeProjectId, targetBookId);
      }
    }
    if (!targetBookId) return;
    if (search.book !== targetBookId) {
      onSearchChange(
        {
          book: targetBookId,
          ...(search.mode ? { mode: search.mode } : {}),
          ...(search.target ? { target: search.target } : {}),
        },
        { replace: true },
      );
    }
  }, [
    activeProjectId,
    books,
    search.book,
    search.mode,
    search.target,
    selectedBookIdByProject,
    selectBook,
    onSearchChange,
  ]);

  const catalogAuditIssues = useMemo(() => {
    if (!activeBook) return [];
    return auditBookArticles(activeProjectId, activeBook, articlesByKey);
  }, [activeProjectId, activeBook, articlesByKey]);

  const resolvedHall = activeProject?.hallName || '';

  // Synchronous baseline compilation for instant first paint
  const baseLiveEdition = useMemo(() => {
    if (!activeBook) return null;
    return compileBookEdition({
      projectId: activeProjectId,
      book: activeBook,
      articlesByKey,
      lineageTree,
      personsByChart,
      graphIndexByChart,
      projectSurname: projectSurname || undefined,
      resolvedHall: resolvedHall || undefined,
      generationWords: activeProject?.generationWords,
      qrImageDataUrl: bookQrCode?.resolvedDataUrl,
      qrUrl: bookQrCode?.qrUrl,
    });
  }, [
    activeProjectId,
    activeBook,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    projectSurname,
    resolvedHall,
    activeProject?.generationWords,
    bookQrCode?.resolvedDataUrl,
    bookQrCode?.qrUrl,
  ]);

  // Async PDF-grade Canvas pagination (SSOT with exported PDF, ADR-0184)
  const liveEdition = usePdfAlignedLiveEdition(
    baseLiveEdition,
    activeBook?.layoutConfig,
  );

  const {
    splitContainerRef,
    width: checklistWidth,
    minWidth: checklistMinWidth,
    maxWidth: checklistMaxWidth,
    isResizing: isResizingChecklist,
    startResizing: startResizingChecklist,
    resetWidth: resetChecklistWidth,
  } = useBookChecklistWidth();

  const {
    editPaneContainerRef,
    width: editPaneWidth,
    minWidth: editPaneMinWidth,
    maxWidth: editPaneMaxWidth,
    isResizing: isResizingEditPane,
    startResizing: startResizingEditPane,
    resetWidth: resetEditPaneWidth,
  } = useBookEditPaneWidth(isArticleTarget);

  const pageRanges = useMemo(() => {
    if (!activeBook || !liveEdition) return {};
    return computeCatalogPageRanges(liveEdition.pages, activeBook.sections);
  }, [activeBook, liveEdition]);

  // 1-based 物理页索引映射（不受 startPageNo 偏移影响，确保点击左侧条目精准跳到右侧对应页）
  const physicalPageRanges = useMemo(() => {
    const pages = liveEdition?.pages ?? [];
    const map: Record<string, { start: number; end: number }> = {};
    pages.forEach((page, idx) => {
      if (!page.sourceNodeId) return;
      const physicalNo = idx + 1;
      const prev = map[page.sourceNodeId];
      if (!prev) {
        map[page.sourceNodeId] = { start: physicalNo, end: physicalNo };
      } else {
        prev.start = Math.min(prev.start, physicalNo);
        prev.end = Math.max(prev.end, physicalNo);
      }
    });
    return map;
  }, [liveEdition]);

  const handleGenerateEdition = async (
    options: GenerateEditionOptions,
  ): Promise<BookEdition | null> => {
    if (!activeBook) return null;
    const result = await generateEdition(
      activeBook.id,
      {
        articlesByKey,
        lineageTree,
        personsByChart,
        graphIndexByChart,
        projectSurname: projectSurname || undefined,
        resolvedHall: resolvedHall || undefined,
        generationWords: activeProject?.generationWords,
        qrImageDataUrl: bookQrCode?.resolvedDataUrl,
        qrUrl: bookQrCode?.qrUrl,
        liveEditionSnapshot: liveEdition
          ? { book: activeBook, edition: liveEdition }
          : undefined,
      },
      options,
    );
    if (!result.ok) {
      toast.error(result.message);
      return null;
    }
    return result.edition;
  };

  const handleEmptyCreateBook = async (values: BookMetaInput) => {
    setCreatingBook(true);
    setCreateBookError(null);
    try {
      const assembled =
        values.autoAssemble !== false
          ? buildAutoAssembledBookSections({
              projectId: activeProjectId,
              articleTree,
              articlesByKey,
              lineageTree,
              personsByChart,
              graphIndexByChart,
            })
          : null;
      const createdId = await createBook(
        assembled && assembled.totalAdded > 0
          ? { ...values, sections: assembled.sections }
          : values,
      );
      if (createdId) {
        selectBook(activeProjectId, createdId);
        toast.success(
          assembled && assembled.totalAdded > 0
            ? `已新建谱书「${values.bookName}」，自动收入 ${assembled.addedArticlesCount} 篇谱文、${assembled.addedLineagesCount} 个世系`
            : `已新建谱书「${values.bookName}」`,
        );
        setCreateModalOpen(false);
      }
    } catch (err) {
      const msg = errorMessage(err);
      setCreateBookError(msg);
      toast.error(msg);
    } finally {
      setCreatingBook(false);
    }
  };

  const handleSyncAllFamilyContent = () => {
    if (!activeBook) return;
    const res = buildAutoAssembledBookSections({
      projectId: activeProjectId,
      articleTree,
      articlesByKey,
      lineageTree,
      personsByChart,
      graphIndexByChart,
      existingSections: activeBook.sections,
    });
    if (res.totalAdded === 0) {
      toast.info('当前谱书已包含家族全部谱文与世系');
      return;
    }
    replaceBookSections(activeBook.id, res.sections);
    toast.success(
      `已同步新增 ${res.addedArticlesCount} 篇谱文、${res.addedLineagesCount} 个世系`,
    );
  };

  const jumpPreviewSilently = (pageNo: number) => {
    setPreviewTargetPage(pageNo);
    setPreviewTargetSeq((s) => s + 1);
  };

  const handleJumpToPage = (pageNo: number) => {
    jumpPreviewSilently(pageNo);
    if (!isPreviewOpen && typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setDesktopPreviewOpen(true);
    }
    setMobilePane('preview');
  };

  const handleViewModeChange = (nextMode: BookWorkspaceViewMode) => {
    setViewMode(nextMode);
    setMobilePane(nextMode);
    setDesktopPreviewOpen(nextMode === 'preview');
    if (activeBook) {
      onSearchChange(
        {
          book: activeBook.id,
          mode: nextMode,
          target: serializeWorkspaceTargetParam(selectedTarget),
        },
        { replace: true },
      );
    }
  };

  const handleSelectTarget = (
    nextTarget: BookWorkspaceTarget,
    physicalPage?: number,
  ) => {
    setSelectedTarget(nextTarget);
    if (typeof physicalPage === 'number' && physicalPage >= 1) {
      jumpPreviewSilently(physicalPage);
    }
    setMobilePane(viewMode === 'preview' ? 'preview' : 'edit');
    if (activeBook) {
      onSearchChange(
        {
          book: activeBook.id,
          mode: viewMode,
          target: serializeWorkspaceTargetParam(nextTarget),
        },
        { replace: true },
      );
    }
  };

  const handleOpenGlobalSettings = () => {
    const nextTarget: BookWorkspaceTarget = { kind: 'global' };
    setSelectedTarget(nextTarget);
    setSettingsPreviewOpen(true);
    setViewMode('edit');
    setMobilePane('edit');
    if (activeBook) {
      onSearchChange(
        {
          book: activeBook.id,
          mode: 'edit',
          target: 'global',
        },
        { replace: true },
      );
    }
  };

  const openBuildModal = () => {
    setPublishModalOpen(true);
  };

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
    if (editionsLoading || (Boolean(latestPublishedEditionId) && publishedEditionLoading)) {
      return <div className="flex-1 flex items-center justify-center p-6 bg-background text-[13px] text-muted-foreground">正在加载谱书内容…</div>;
    }
    if (!publishedEditionDetail) {
      return (
        <div className="flex-1 flex items-center justify-center p-6 bg-background">
          <div className="max-w-md text-center space-y-2">
            <h2 className="text-[18px] font-bold text-foreground">暂无可阅览谱书版本</h2>
            <p className="text-[13px] text-muted-foreground leading-relaxed">当前谱书尚未发布可供只读查看的谱书版本。</p>
          </div>
        </div>
      );
    }
    return <BookViewerReader key={publishedEditionDetail.id} book={activeBook} edition={publishedEditionDetail} resolvedHall={resolvedHall} />;
  }

  const readerTitle = activeBook.volumeNo
    ? `${activeBook.bookName} ${activeBook.volumeNo}`
    : activeBook.bookName;

  return (
    <div
      data-testid="book-workbench-unified"
      className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden"
    >
      <BookWorkspaceMobileBar
        mobilePane={mobilePane}
        totalPages={totalPages}
        onSelectPane={(pane) => {
          setMobilePane(pane);
          if (pane === 'edit' || pane === 'preview') {
            handleViewModeChange(pane);
          }
        }}
      />

      {/* 三栏分屏主体：左大纲（260px 可折叠）+ 中编辑区 + 右单页实时预览（ADR-0190） */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex overflow-hidden"
      >
        <div
          data-testid="book-workspace-left-pane-outline"
          style={
            {
              '--book-checklist-width': checklistCollapsed
                ? '40px'
                : `${checklistWidth}px`,
            } as React.CSSProperties
          }
          className={`${
            mobilePane === 'outline' ? 'flex w-full' : 'hidden'
          } lg:flex lg:flex-none lg:shrink-0 lg:w-[var(--book-checklist-width)] min-w-0 h-full min-h-0 flex-col`}
        >
          <BookContentChecklist
            projectId={activeProjectId}
            book={activeBook}
            auditIssues={catalogAuditIssues}
            compiledPages={liveEdition.pages ?? []}
            pageRanges={pageRanges}
            physicalPageRanges={physicalPageRanges}
            activePreviewPages={activePreviewPages}
            selectedTargetKey={resolveChecklistKeyFromTarget(selectedTarget)}
            lockHighlightToSelection={!isPreviewOpen}
            lineageTree={lineageTree}
            personsByChart={personsByChart}
            graphIndexByChart={graphIndexByChart}
            articleTree={articleTree}
            articlesByKey={articlesByKey}
            dispatchCatalogCommand={dispatchCatalogCommand}
            onSyncAllFamilyContent={handleSyncAllFamilyContent}
            onJumpToPage={handleJumpToPage}
            onSelectTarget={handleSelectTarget}
            collapsed={checklistCollapsed}
            onToggleCollapse={() => setChecklistCollapsed((v) => !v)}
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
          />
        </div>

        {!checklistCollapsed && (
          <BookPreviewResizeHandle
            width={checklistWidth}
            minWidth={checklistMinWidth}
            maxWidth={checklistMaxWidth}
            isResizing={isResizingChecklist}
            onMouseDown={startResizingChecklist}
            onDoubleClick={resetChecklistWidth}
            testId="book-checklist-resize-handle"
            ariaLabel="拖动调整目录大纲宽度，双击恢复默认宽度"
            title="拖动调整目录大纲宽度，双击恢复默认宽度"
          />
        )}

        {/* 中栏：上下文编辑区 */}
        <div
          ref={editPaneContainerRef}
          data-testid="book-contextual-edit-pane"
          style={
            {
              '--book-edit-width': `${editPaneWidth}px`,
            } as React.CSSProperties
          }
          className={`${
            mobilePane === 'edit' ? 'flex w-full flex-1' : 'hidden'
          } lg:flex min-w-0 h-full min-h-0 flex-col overflow-hidden ${
            isPreviewOpen
              ? 'lg:flex-none lg:shrink-0 lg:w-[var(--book-edit-width)] border-r border-border/70'
              : 'lg:flex-1'
          }`}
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
            canWrite={canWrite}
            canEditFamilyLayout={capabilities.canEditFamilyLayout}
            dispatchCatalogCommand={dispatchCatalogCommand}
            onSelectTarget={handleSelectTarget}
            onSwitchToPreview={() => handleViewModeChange('preview')}
            isPreviewOpen={isPreviewOpen}
            onExpandPreview={() => setDesktopPreviewOpen(true)}
            onRequestAddArticle={(volumeId, chapter) =>
              setChapterArticleModal({ volumeId, chapter })
            }
          />
        </div>

        {isPreviewOpen && (
          <BookPreviewResizeHandle
            width={editPaneWidth}
            minWidth={editPaneMinWidth}
            maxWidth={editPaneMaxWidth}
            isResizing={isResizingEditPane}
            onMouseDown={startResizingEditPane}
            onDoubleClick={resetEditPaneWidth}
            testId="book-edit-pane-resize-handle"
            ariaLabel="拖动调整编辑区宽度，双击恢复默认宽度"
            title="拖动调整编辑区宽度，双击恢复默认宽度"
          />
        )}

        {/* 右栏：默认单页实时预览区 */}
        <div
          data-testid="book-live-preview-pane"
          className={`${
            mobilePane === 'preview' ? 'flex w-full flex-1' : 'hidden'
          } ${
            isPreviewOpen ? 'lg:flex lg:flex-1' : 'lg:hidden'
          } min-w-0 h-full min-h-0 flex-col overflow-hidden`}
        >
          <BookUnifiedReaderStage
            key={activeBook.id}
            title={readerTitle}
            book={activeBook}
            pages={liveEdition.pages ?? []}
            layout={liveEdition.layoutSnapshot ?? activeBook.layoutConfig}
            resolvedHall={resolvedHall}
            pdfFileName={`${activeBook.bookName}.pdf`}
            embedded
            compactWorkbench
            defaultSpreadMode={false}
            defaultProofWatermark={false}
            onCollapsePreview={() => setDesktopPreviewOpen(false)}
            targetPageNumber={previewTargetPage}
            targetPageSeq={previewTargetSeq}
            onActivePagesChange={setActivePreviewPages}
          />
        </div>
      </div>

      {/* 章节面板快捷添加谱文弹窗 */}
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

      {/* 「制作谱书」中心（草稿制作、发布管理与电子版/印刷级 PDF 下载） */}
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
    </div>
  );
};
