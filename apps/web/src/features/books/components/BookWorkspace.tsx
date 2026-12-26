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
import {
  COLLAPSED_BOOK_LEFT_PX,
  MIN_BOOK_LEFT_PX,
  MIN_BOOK_RIGHT_PX,
  useBookPaneRatios,
} from '../hooks/useBookPaneRatios';
import { usePdfAlignedLiveEdition } from '../hooks/usePdfAlignedLiveEdition';
import {
  resolveChecklistKeyFromTarget,
  resolveInitialWorkspaceTarget,
  resolveTargetFromCompiledPage,
  resolveWorkspaceTargetFromNodeId,
  serializeWorkspaceNodeParam,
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
import {
  BookUnifiedReaderStage,
  type BookReaderToolbarState,
  type BookUnifiedReaderStageHandle,
} from './BookUnifiedReaderStage';
import { BookViewerReader } from './BookViewerReader';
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

function isSameWorkspaceTarget(
  a: BookWorkspaceTarget,
  b: BookWorkspaceTarget,
): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'front_matter' && b.kind === 'front_matter') {
    return a.pageKey === b.pageKey;
  }
  if (a.kind === 'article' && b.kind === 'article') {
    return a.nodeId === b.nodeId && a.articleId === b.articleId;
  }
  if (a.kind === 'chapter' && b.kind === 'chapter') {
    return a.chapterId === b.chapterId && a.volumeId === b.volumeId;
  }
  if (a.kind === 'lineage_node' && b.kind === 'lineage_node') {
    return a.nodeId === b.nodeId;
  }
  if (
    (a.kind === 'lineage_tree' && b.kind === 'lineage_tree') ||
    (a.kind === 'lineage_table' && b.kind === 'lineage_table')
  ) {
    return a.nodeId === b.nodeId;
  }
  return true;
}

/**
 * 画布优先三区谱书工作台（ADR-0196）：
 * - 顶部唯一 48px 极简工具栏（谱书切换 / 翻页与视图控制 / 全书设置 / 属性栏开关 / 制作与导出）；
 * - 左侧常驻九段书目大纲（可拖拽缩放与折叠，带条件异常/同步提醒条）；
 * - 中央全天候实时书页画布（核心视觉主角，翻页双向联动大纲与右侧检查器）；
 * - 右侧属性检查器（稳定宽度不抖动；谱文解耦为轻量编排属性卡 + 前往谱文库编辑回环）。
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
  const [previewTargetPage, setPreviewTargetPage] = useState<number | null>(
    null,
  );
  const [previewTargetSeq, setPreviewTargetSeq] = useState(0);
  const [activePreviewPages, setActivePreviewPages] = useState<number[]>([1]);
  const [readerToolbarState, setReaderToolbarState] =
    useState<BookReaderToolbarState>({
      currentPageNumber: 1,
      totalPages: 0,
      zoomPct: 100,
      fitMode: 'page',
      spreadMode: false,
      showProofWatermark: false,
      isFullscreen: false,
      sidebarOpen: false,
    });

  const stageHandleRef = useRef<BookUnifiedReaderStageHandle | null>(null);
  const lastUrlBookRef = useRef<string | undefined>(undefined);
  const programmaticJumpUntilRef = useRef<number>(0);
  const lastActivePagesKeyRef = useRef<string>('');
  const lastRestoredNodeKeyRef = useRef<string>('');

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
    if (search.mode === 'edit' || search.panel === 'cover' || search.panel === 'layout') {
      setMobilePane('edit');
    } else if (search.mode === 'preview') {
      setMobilePane('preview');
    }
    if (
      search.target ||
      search.panel === 'cover' ||
      search.panel === 'layout'
    ) {
      setSelectedTarget(resolveInitialWorkspaceTarget(search));
    }
  }, [search.mode, search.target, search.panel]);

  // 兼容旧链接 ?step=editions：自动打开「制作谱书」弹窗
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
          ...(search.node ? { node: search.node } : {}),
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
    search.node,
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

  const pageRanges = useMemo(() => {
    if (!activeBook || !liveEdition) return {};
    return computeCatalogPageRanges(liveEdition.pages, activeBook.sections);
  }, [activeBook, liveEdition]);

  // 1-based 物理页索引映射（不受 startPageNo 偏移影响，确保点击左侧条目精准跳到中央画布对应页）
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

  const jumpPreviewSilently = useCallback((pageNo: number) => {
    programmaticJumpUntilRef.current = Date.now() + 350;
    setPreviewTargetPage(pageNo);
    setPreviewTargetSeq((s) => s + 1);
  }, []);

  const handleJumpToPage = useCallback(
    (pageNo: number) => {
      jumpPreviewSilently(pageNo);
      setMobilePane('preview');
    },
    [jumpPreviewSilently],
  );

  // 中央画布翻页 → 反向联动大纲高亮与右侧检查器上下文（ADR-0196）
  const handleActivePagesChange = useCallback(
    (pages1Based: number[]) => {
      const nextPagesKey = pages1Based.join(',');
      const prevPagesKey = lastActivePagesKeyRef.current;
      lastActivePagesKeyRef.current = nextPagesKey;
      setActivePreviewPages(pages1Based);
      if (Date.now() < programmaticJumpUntilRef.current) return;
      // 仅在可见物理页实际变化时才覆写右侧检查器目标，避免切换「无目录 / 隐藏检索表」触发重编译时把右侧设置面板踢回邻页
      if (prevPagesKey === nextPagesKey) return;
      // 若 URL 携带待恢复的 ?node=<nodeId>（如从谱文库返回），在原位跳转完成前不让初始第 1 页回调覆盖目标
      if (
        search.node &&
        (!activeBook ||
          lastRestoredNodeKeyRef.current !== `${activeBook.id}:${search.node}`)
      ) {
        return;
      }
      if (!activeBook || !liveEdition?.pages?.length || pages1Based.length === 0) {
        return;
      }
      const leadPage = liveEdition.pages[pages1Based[0] - 1];
      if (!leadPage) return;
      const derived = resolveTargetFromCompiledPage(leadPage, activeBook);
      if (!derived) return;
      setSelectedTarget((prev) =>
        isSameWorkspaceTarget(prev, derived) ? prev : derived,
      );
    },
    [activeBook, liveEdition, search.node],
  );

  // 响应 ?node=<nodeId>（从谱文库点「返回《书名》」或刷新页面时，三栏同步恢复至对应谱文节点，ADR-0196）
  useEffect(() => {
    if (!activeBook || !search.node) return;
    const restoreKey = `${activeBook.id}:${search.node}`;
    if (lastRestoredNodeKeyRef.current === restoreKey) return;
    const resolved = resolveWorkspaceTargetFromNodeId(activeBook, search.node);
    if (!resolved) {
      lastRestoredNodeKeyRef.current = restoreKey;
      return;
    }
    setSelectedTarget(resolved);
    const startPage = physicalPageRanges[search.node]?.start;
    if (typeof startPage === 'number' && startPage >= 1) {
      lastRestoredNodeKeyRef.current = restoreKey;
      jumpPreviewSilently(startPage);
    }
  }, [activeBook, search.node, physicalPageRanges, jumpPreviewSilently]);

  const handleSelectTarget = (
    nextTarget: BookWorkspaceTarget,
    physicalPage?: number,
  ) => {
    setSelectedTarget(nextTarget);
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
          target: serializeWorkspaceTargetParam(nextTarget),
          node: nextNodeParam,
        },
        { replace: true },
      );
    }
  };

  const handleOpenGlobalSettings = () => {
    const nextTarget: BookWorkspaceTarget = { kind: 'global' };
    setSelectedTarget(nextTarget);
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

  const handleMobilePaneChange = (pane: 'outline' | 'edit' | 'preview') => {
    setMobilePane(pane);
    if (activeBook && (pane === 'edit' || pane === 'preview')) {
      const nextMode: BookWorkspaceViewMode = pane;
      onSearchChange(
        {
          book: activeBook.id,
          mode: nextMode,
          target: serializeWorkspaceTargetParam(selectedTarget),
          node: serializeWorkspaceNodeParam(selectedTarget),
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

  return (
    <div
      data-testid="book-workbench-unified"
      className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden"
    >
      {/* 唯一 48px 极简顶栏（ADR-0196） */}
      <BookWorkspaceTopBar
        book={activeBook}
        books={books}
        onSelectBook={(bookId) => selectBook(activeProjectId, bookId)}
        saveState={saveState}
        onRetrySave={() => retryBookSave(activeProjectId, activeBook.id)}
        onResetSave={() => {
          resetBookSave(activeProjectId, activeBook.id);
          void invalidateBooksList(queryClient, activeProjectId);
        }}
        publishedEditionSeq={publishedEditionSeq}
        readerState={{ ...readerToolbarState, totalPages }}
        onJumpToPageNumber={(pageNo) => {
          stageHandleRef.current?.jumpToPageNumber(pageNo);
        }}
        onZoomIn={() => stageHandleRef.current?.zoomIn()}
        onZoomOut={() => stageHandleRef.current?.zoomOut()}
        onToggleFitMode={() => stageHandleRef.current?.toggleFitMode()}
        onToggleSpreadMode={() => stageHandleRef.current?.toggleSpreadMode()}
        onToggleProofWatermark={() =>
          stageHandleRef.current?.toggleProofWatermark()
        }
        onOpenSearch={() => stageHandleRef.current?.openSearch()}
        onToggleFullscreen={() => stageHandleRef.current?.toggleFullscreen()}
        isGlobalSettingsActive={selectedTarget.kind === 'global'}
        onOpenGlobalSettings={handleOpenGlobalSettings}
        onOpenBuildModal={openBuildModal}
      />

      <BookWorkspaceMobileBar
        mobilePane={mobilePane}
        totalPages={totalPages}
        onSelectPane={handleMobilePaneChange}
      />

      {/* 三区比例布局（默认 4:4:2：左谱书内容区 / 中效果预览区 / 右常驻属性设置区，ADR-0196 v2） */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex overflow-hidden"
      >
        {/* 左栏：谱书内容区（九段书目大纲，默认 40%，范围 20%–55% 且 ≥260px） */}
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
          } lg:flex lg:flex-none lg:shrink-0 lg:w-[var(--book-checklist-basis)] lg:min-w-[var(--book-checklist-min)] min-w-0 h-full min-h-0 flex-col`}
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
            hideGlobalActions
          />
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
            ariaLabel="拖动调整谱书内容区宽度，双击恢复 4:4:2 默认比例"
            title="拖动调整谱书内容区宽度，双击恢复 4:4:2 默认比例"
          />
        )}

        {/* 中央核心舞台：效果预览区（默认 40%，保底 25% 且 ≥320px） */}
        <div
          data-testid="book-live-preview-pane"
          className={`${
            mobilePane === 'preview' ? 'flex w-full flex-1' : 'hidden'
          } lg:flex lg:flex-1 lg:min-w-[320px] min-w-0 h-full min-h-0 flex-col overflow-hidden`}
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
            hideTopBar
            stageHandleRef={stageHandleRef}
            onToolbarStateChange={setReaderToolbarState}
            defaultSpreadMode={false}
            defaultProofWatermark={false}
            targetPageNumber={previewTargetPage}
            targetPageSeq={previewTargetSeq}
            onActivePagesChange={handleActivePagesChange}
          />
        </div>

        <BookPreviewResizeHandle
          width={rightWidthPx}
          minWidth={rightMinPx}
          maxWidth={rightMaxPx}
          isResizing={isResizingRight}
          onMouseDown={startResizingRight}
          onDoubleClick={resetRatios}
          testId="book-edit-pane-resize-handle"
          ariaLabel="拖动调整属性设置区宽度，双击恢复 4:4:2 默认比例"
          title="拖动调整属性设置区宽度，双击恢复 4:4:2 默认比例"
        />

        {/* 右栏：常驻上下文属性设置区（默认 20%，范围 15%–35% 且 ≥240px） */}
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
            canWrite={canWrite}
            canEditFamilyLayout={capabilities.canEditFamilyLayout}
            dispatchCatalogCommand={dispatchCatalogCommand}
            onSelectTarget={handleSelectTarget}
            onRequestAddArticle={(volumeId, chapter) =>
              setChapterArticleModal({ volumeId, chapter })
            }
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
