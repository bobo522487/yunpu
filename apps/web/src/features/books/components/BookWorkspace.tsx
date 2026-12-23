import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { BookOpen, LayoutTemplate, Plus, RotateCw, Settings } from 'lucide-react';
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
import type { BookEdition, BookMetaInput } from '../types';
import { BookBasicInfoModal } from './BookBasicInfoModal';
import { BookCatalogStep } from './BookCatalogStep';
import { BookEditionsStep, type GenerateEditionOptions } from './BookEditionsStep';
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

  const { createBook, dispatchCatalogCommand, generateEdition } =
    useBookActions(activeProjectId);
  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(activeProjectId);
  const canAccessSettings = resolveProjectCapabilities(
    activeProject?.myRole,
  ).canAccessSettings;

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creatingBook, setCreatingBook] = useState(false);
  const [createBookError, setCreateBookError] = useState<string | null>(null);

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

  // URL 与选中谱书/步骤双向同步（ADR-0099）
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

  const handleEmptyCreateBook = async (values: BookMetaInput) => {
    setCreatingBook(true);
    setCreateBookError(null);
    try {
      const createdId = await createBook(values);
      if (createdId) {
        selectBook(activeProjectId, createdId);
        toast.success(`已新建谱书「${values.bookName}」`);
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
            <Link
              to="/projects/$projectId/books/$bookId/settings"
              params={{ projectId: activeProjectId, bookId: activeBook.id }}
              data-testid="book-settings-shortcut"
              className="yp-touch-target h-7 px-2 rounded-md border border-border/80 bg-background hover:bg-accent text-[12px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Settings size={13} aria-hidden="true" />
              <span>谱书设置</span>
            </Link>
            {canAccessSettings && (
              <Link
                to="/projects/$projectId/settings"
                params={{ projectId: activeProjectId }}
                search={{ section: 'settings' }}
                data-testid="book-family-layout-shortcut"
                className="yp-touch-target h-7 px-2 rounded-md border border-border/80 bg-background hover:bg-accent text-[12px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                <LayoutTemplate size={13} aria-hidden="true" />
                <span>家族设置</span>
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
    </div>
  );
};
