import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, Eye, ListChecks, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { downloadBlob } from '../../../lib/browserFileActions';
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
import { generateCompiledPagesPdfBlob } from '../domain/bookPdfGenerator';
import { useBookPreviewPaneWidth } from '../hooks/useBookPreviewPaneWidth';
import {
  resolveBookWorkspaceStep,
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
import type { BookEdition, BookMetaInput } from '../types';
import { BookBasicInfoModal } from './BookBasicInfoModal';
import { BookContentChecklist } from './BookContentChecklist';
import { type GenerateEditionOptions } from './BookEditionsStep';
import { BookPreviewResizeHandle } from './BookPreviewResizeHandle';
import { BookPublishModal } from './BookPublishModal';
import { BookUnifiedReaderStage } from './BookUnifiedReaderStage';
import { BookViewerReader } from './BookViewerReader';
import { BookWorkspaceTopBar } from './BookWorkspaceTopBar';

export interface BookWorkspaceProps {
  search: BookWorkspaceSearch;
  onSearchChange: (
    next: BookWorkspaceSearch,
    options?: { replace?: boolean },
  ) => void;
}

/**
 * 一体化谱书成书工作台（ADR-0173）：
 * - 顶栏收口为 3 个清晰入口：外观与排版 / 下载 PDF / 发布给族人；
 * - 左栏极简内容清单（一键同步全族内容 + 点击联动跳页）+ 右栏实时翻书预览；
 * - 聚焦式「发布给族人」弹窗收纳历史版本与印前检查。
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
  const [publishModalAdvanced, setPublishModalAdvanced] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadProgressText, setDownloadProgressText] = useState('');
  const [mobilePane, setMobilePane] = useState<'checklist' | 'preview'>(
    'preview',
  );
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

  const hasPublishedEdition = useMemo(
    () => bookEditions.some((e) => Boolean(e.publishedAt)),
    [bookEditions],
  );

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
      onSearchChange({ book: targetBookId }, { replace: true });
    }
  }, [
    activeProjectId,
    books,
    search.book,
    selectedBookIdByProject,
    selectBook,
    onSearchChange,
  ]);

  const catalogAuditIssues = useMemo(() => {
    if (!activeBook) return [];
    return auditBookArticles(activeProjectId, activeBook, articlesByKey);
  }, [activeProjectId, activeBook, articlesByKey]);

  const resolvedHall = activeProject?.hallName || '';

  // Real-time deterministic book compilation (SSOT with Preview & Export PDF)
  const liveEdition = useMemo(() => {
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

  const {
    splitContainerRef,
    width: previewWidth,
    bounds: previewBounds,
    isResizing: isResizingPreview,
    startResizing: startResizingPreview,
    resetWidth: resetPreviewWidth,
  } = useBookPreviewPaneWidth(
    activeBookId,
    liveEdition?.layoutSnapshot?.paperSize ??
      activeBook?.layoutConfig?.paperSize,
  );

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
            ? `已新建谱书「${values.bookName}」，自动收入 ${assembled.addedArticlesCount} 篇谱文、${assembled.addedLineagesCount} 个谱系`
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
      toast.info('当前谱书已包含家族全部谱文与谱系');
      return;
    }
    replaceBookSections(activeBook.id, res.sections);
    toast.success(
      `已同步新增 ${res.addedArticlesCount} 篇谱文、${res.addedLineagesCount} 个谱系`,
    );
  };

  const handleJumpToPage = (pageNo: number) => {
    setPreviewTargetPage(pageNo);
    setPreviewTargetSeq((s) => s + 1);
    setMobilePane('preview');
  };

  const handleQuickDownloadDigitalPdf = async () => {
    if (!activeBook || !liveEdition || downloadingPdf) return;
    const pages = liveEdition.pages ?? [];
    if (pages.length === 0) {
      toast.warning('当前谱书暂无可导出的页面');
      return;
    }
    setDownloadingPdf(true);
    setDownloadProgressText('准备导出…');
    try {
      const { blob } = await generateCompiledPagesPdfBlob(activeBook, pages, {
        layoutSnapshot: liveEdition.layoutSnapshot ?? activeBook.layoutConfig,
        resolvedHall,
        mode: 'print',
        onProgress: (current, total) => {
          setDownloadProgressText(`生成中 ${current}/${total}`);
        },
      });
      downloadBlob(blob, `${activeBook.bookName}-电子版.pdf`);
      toast.success('已开始下载电子版 PDF，可直接发微信群或手机阅读');
    } catch (err) {
      toast.error(`导出 PDF 失败：${errorMessage(err)}`);
    } finally {
      setDownloadingPdf(false);
      setDownloadProgressText('');
    }
  };

  const openPublishModal = (advanced = false) => {
    setPublishModalAdvanced(advanced);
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
      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="max-w-md text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl border border-border bg-[var(--surface-subtle)] flex items-center justify-center text-primary">
            <BookOpen size={22} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-[18px] font-bold text-foreground">
              {canWrite ? '还没有创建谱书' : '暂无可阅览谱书版本'}
            </h2>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              {canWrite
                ? '点击下方按钮创建第一本谱书，系统会自动装入家族已有的谱系与谱文，几秒即可预览成书。'
                : '暂无已发布的谱书版本。'}
            </p>
          </div>
          {canWrite && (
            <Button
              type="button"
              data-testid="empty-create-book-btn"
              onClick={() => {
                setCreateBookError(null);
                setCreateModalOpen(true);
              }}
              className="yp-touch-target gap-1.5"
            >
              <Plus size={15} /> 新建谱书
            </Button>
          )}
        </div>

        {canWrite && (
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
        )}
      </div>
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
      <BookWorkspaceTopBar
        projectId={activeProjectId}
        bookId={activeBook.id}
        bookName={activeBook.bookName}
        volumeNo={activeBook.volumeNo}
        totalPages={totalPages}
        saveState={saveState}
        hasPublishedEdition={hasPublishedEdition}
        downloadingPdf={downloadingPdf}
        downloadProgressText={downloadProgressText}
        onRetrySave={() => retryBookSave(activeProjectId, activeBook.id)}
        onResetSave={() => {
          resetBookSave(activeProjectId, activeBook.id);
          void invalidateBooksList(queryClient, activeProjectId);
        }}
        onQuickDownloadDigitalPdf={() => void handleQuickDownloadDigitalPdf()}
        onOpenPublishModal={openPublishModal}
      />

      {/* 小屏双视图切换条 */}
      <div className="lg:hidden flex items-center gap-1 px-3 py-1.5 border-b border-border/70 bg-[var(--surface-subtle)] shrink-0">
        <button
          type="button"
          onClick={() => setMobilePane('checklist')}
          className={`flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'checklist'
              ? 'bg-card text-primary shadow-2xs border border-primary/25'
              : 'text-muted-foreground'
          }`}
        >
          <ListChecks size={13} />
          <span>谱书内容</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className={`flex-1 h-8 rounded-md text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'preview'
              ? 'bg-card text-primary shadow-2xs border border-primary/25'
              : 'text-muted-foreground'
          }`}
        >
          <Eye size={13} />
          <span>翻书预览（{totalPages}页）</span>
        </button>
      </div>

      {/* 主体：左栏自适应谱书内容清单 + 可拖拽分割线 + 右栏刚好贴合双页展开的实时翻书预览 */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex overflow-hidden"
      >
        <div
          className={`${
            mobilePane === 'checklist' ? 'flex w-full' : 'hidden'
          } lg:flex flex-1 min-w-0 lg:min-w-[300px] h-full min-h-0 flex-col`}
        >
          <BookContentChecklist
            projectId={activeProjectId}
            book={activeBook}
            auditIssues={catalogAuditIssues}
            compiledPages={liveEdition.pages ?? []}
            pageRanges={pageRanges}
            physicalPageRanges={physicalPageRanges}
            activePreviewPages={activePreviewPages}
            lineageTree={lineageTree}
            personsByChart={personsByChart}
            graphIndexByChart={graphIndexByChart}
            articleTree={articleTree}
            articlesByKey={articlesByKey}
            dispatchCatalogCommand={dispatchCatalogCommand}
            onSyncAllFamilyContent={handleSyncAllFamilyContent}
            onJumpToPage={handleJumpToPage}
          />
        </div>

        <BookPreviewResizeHandle
          width={previewWidth}
          minWidth={previewBounds.minWidth}
          maxWidth={previewBounds.maxWidth}
          isResizing={isResizingPreview}
          onMouseDown={startResizingPreview}
          onDoubleClick={resetPreviewWidth}
        />

        <div
          data-testid="book-live-preview-pane"
          style={
            {
              '--book-preview-width': `${previewWidth}px`,
            } as React.CSSProperties
          }
          className={`${
            mobilePane === 'preview' ? 'flex w-full flex-1' : 'hidden'
          } lg:flex lg:flex-none lg:shrink-0 lg:w-[var(--book-preview-width)] min-w-0 h-full min-h-0 flex-col overflow-hidden`}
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
            defaultProofWatermark={false}
            targetPageNumber={previewTargetPage}
            targetPageSeq={previewTargetSeq}
            onActivePagesChange={setActivePreviewPages}
          />
        </div>
      </div>

      {/* 聚焦式「发布给族人」弹窗（含折叠历史版本与印前检查） */}
      <BookPublishModal
        open={publishModalOpen}
        initialShowAdvanced={publishModalAdvanced}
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
