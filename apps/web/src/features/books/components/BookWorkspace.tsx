import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { BookMarked, BookOpen, LayoutTemplate, Plus, RotateCw } from 'lucide-react';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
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
import {
  countBookCatalogNodes,
  getPreviousBookStep,
  resolveBookWorkspaceStep,
  type BookWorkspaceSearch,
  type BookWorkspaceStep,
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
import type { BookEdition } from '../types';
import { BookCatalogStep } from './BookCatalogStep';
import { BookEditionsStep, type GenerateEditionOptions } from './BookEditionsStep';
import { BookMetaModal } from './BookMetaModal';
import { BookStepNav } from './BookStepNav';
import { BookViewerReader } from './BookViewerReader';

export interface BookWorkspaceProps {
  search: BookWorkspaceSearch;
  onSearchChange: (
    next: BookWorkspaceSearch,
    options?: { replace?: boolean },
  ) => void;
}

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
    dispatchCatalogCommand,
    generateEdition,
    updateBookMeta,
  } = useBookActions(activeProjectId);
  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(activeProjectId);
  const canAccessSettings = resolveProjectCapabilities(
    activeProject?.myRole,
  ).canAccessSettings;

  const [isFrontMatterModalOpen, setIsFrontMatterModalOpen] = useState(false);

  const selectedBookId =
    selectedBookIdByProject[activeProjectId] || books[0]?.id || '';

  const lastUrlBookRef = useRef<string | undefined>(undefined);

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

  // URL 与选中谱书/步骤双向同步（ADR-0099）：
  // - 浏览器前进/后退或直达链接改变 book 时，以 URL 为准同步到选中状态；
  // - 侧栏切换谱书或缺失步骤时，回写规范化的 step/book 到 URL，避免刷新丢失。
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
      targetBookId = storeValid ? storeBook : validUrlBook || books[0]?.id || '';
      if (targetBookId && storeBook !== targetBookId) {
        selectBook(activeProjectId, targetBookId);
      }
    }
    if (!targetBookId) return;
    if (search.book !== targetBookId || search.step !== activeStep) {
      onSearchChange(
        { step: activeStep, book: targetBookId },
        { replace: true },
      );
    }
  }, [
    activeProjectId,
    books,
    search.book,
    search.step,
    selectedBookIdByProject,
    activeStep,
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

  const pageRanges = useMemo(() => {
    if (!activeBook || !liveEdition) return {};
    return computeCatalogPageRanges(liveEdition.pages, activeBook.sections);
  }, [activeBook, liveEdition]);

  const catalogNodeCount = useMemo(
    () => countBookCatalogNodes(activeBook?.sections),
    [activeBook?.sections],
  );

  const handleStepChange = (step: BookWorkspaceStep) => {
    if (!activeBook) return;
    onSearchChange({ step, book: activeBook.id });
  };

  const handleGoPrev = () => {
    const prev = getPreviousBookStep(activeStep);
    if (prev) handleStepChange(prev);
  };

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
            {!canWrite && (
              <p className="text-[13px] text-muted-foreground leading-relaxed">
                暂无已发布的谱书版本。
              </p>
            )}
          </div>
          {canWrite && (
            <Button asChild className="yp-touch-target gap-1.5">
              <Link
                to="/projects/$projectId/books/new"
                params={{ projectId: activeProjectId }}
                data-testid="empty-create-book-link"
              >
                <Plus size={15} /> 新建谱书
              </Link>
            </Button>
          )}
        </div>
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

  const stepCompleted: Record<BookWorkspaceStep, boolean> = {
    catalog: catalogNodeCount > 0,
    editions: bookEditions.length > 0,
  };

  const renderSaveStatus = () => {
    if (saveState.status === 'idle') {
      return (
        <span className="text-[12px] text-muted-foreground">
          自动保存已开启
        </span>
      );
    }
    if (saveState.status === 'saving') {
      return (
        <span
          role="status"
          aria-live="polite"
          className="text-[12px] text-muted-foreground"
        >
          保存中…
        </span>
      );
    }
    if (saveState.status === 'error') {
      return (
        <span
          role="status"
          aria-live="polite"
          title={saveState.error}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-destructive"
        >
          <span className="max-w-[220px] truncate">
            保存失败{saveState.error ? `：${saveState.error}` : ''}
          </span>
          <button
            type="button"
            onClick={() => retryBookSave(activeProjectId, activeBook.id)}
            className="yp-touch-target inline-flex items-center gap-1 h-6 px-2 rounded border border-destructive/40 hover:bg-destructive/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RotateCw size={11} /> 重试
          </button>
          <button
            type="button"
            onClick={() => {
              resetBookSave(activeProjectId, activeBook.id);
              void invalidateBooksList(queryClient, activeProjectId);
            }}
            className="yp-touch-target inline-flex items-center gap-1 h-6 px-2 rounded border border-border hover:bg-muted cursor-pointer text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            重新加载
          </button>
        </span>
      );
    }
    return (
      <span
        role="status"
        aria-live="polite"
        className="text-[12px] font-medium text-emerald-700 dark:text-emerald-400"
      >
        已保存 {saveState.savedAt}
      </span>
    );
  };

  return (
    <div className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden">
      <BookStepNav
        activeStep={activeStep}
        stepCompleted={stepCompleted}
        onSelectStep={handleStepChange}
        rightSlot={
          <>
            <button
              type="button"
              onClick={() => setIsFrontMatterModalOpen(true)}
              data-testid="book-front-matter-shortcut"
              className="yp-touch-target h-7 px-2 rounded-md border border-border/80 bg-background hover:bg-accent text-[12px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BookMarked size={13} aria-hidden="true" />
              <span>封面扉页</span>
            </button>
            {canAccessSettings && (
              <Link
                to="/projects/$projectId/settings"
                params={{ projectId: activeProjectId }}
                search={{ focus: 'layout' }}
                data-testid="book-family-layout-shortcut"
                className="yp-touch-target h-7 px-2 rounded-md border border-border/80 bg-background hover:bg-accent text-[12px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                <LayoutTemplate size={13} aria-hidden="true" />
                <span>家族版式设置</span>
              </Link>
            )}
            <span className="text-[12px] text-muted-foreground/80 tabular-nums hidden md:inline shrink-0">
              共 {totalPages} 页
            </span>
            <div data-testid="book-save-status">{renderSaveStatus()}</div>
          </>
        }
      />

      {activeStep === 'catalog' && (
        <BookCatalogStep
          key={activeBook.id}
          projectId={activeProjectId}
          book={activeBook}
          auditIssues={catalogAuditIssues}
          pageRanges={pageRanges}
          generationWords={activeProject?.generationWords ?? []}
          graphIndexByChart={graphIndexByChart}
          dispatchCatalogCommand={dispatchCatalogCommand}
          lineageTree={lineageTree}
          personsByChart={personsByChart}
          articleTree={articleTree}
          articlesByKey={articlesByKey}
        />
      )}

      {activeStep === 'editions' && (
        <BookEditionsStep
          book={activeBook}
          resolvedHall={resolvedHall}
          currentFamilyLayout={familyLayoutRecord?.layoutConfig}
          auditIssues={catalogAuditIssues}
          onGenerateNewEdition={handleGenerateEdition}
          onPrevStep={handleGoPrev}
        />
      )}

      <BookMetaModal
        open={isFrontMatterModalOpen}
        mode="edit"
        initialValue={{
          bookName: activeBook.bookName,
          headerName: activeBook.headerName,
          hallName: activeBook.hallName,
          volumeNo: activeBook.volumeNo,
          editor: activeBook.editor,
          compilationDate: activeBook.compilationDate,
          startPageNo: activeBook.startPageNo,
          publishingMeta: activeBook.layoutConfig.publishingMeta,
        }}
        layoutConfig={activeBook.layoutConfig}
        rawPublishingMeta={activeBook.publishingMeta}
        familyLayout={familyLayoutRecord?.layoutConfig}
        resolvedHall={resolvedHall}
        qrImageDataUrl={bookQrCode?.resolvedDataUrl}
        qrUrl={bookQrCode?.qrUrl}
        onClose={() => setIsFrontMatterModalOpen(false)}
        onSubmit={async (values) => {
          try {
            await updateBookMeta(activeBook.id, values);
            toast.success('已更新本册封面扉页与卷册信息');
            setIsFrontMatterModalOpen(false);
          } catch (err) {
            toast.error(`保存失败：${errorMessage(err)}`);
          }
        }}
      />

    </div>
  );
};
