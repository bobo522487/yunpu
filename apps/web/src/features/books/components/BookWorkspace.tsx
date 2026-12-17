import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BookMarked, BookOpen, Plus, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import { useProjectArticlesSnapshot } from '../../articles/queries';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import {
  compileBookEdition,
  computeCatalogPageRanges,
} from '../bookCompiler';
import { generateProofHtmlDocument } from '../bookProofHtml';
import { auditBookArticles } from '../domain/bookArticleAudit';
import {
  createCustomBookTemplate,
  loadCustomBookTemplates,
  saveCustomBookTemplates,
  type BookTemplatePreset,
} from '../domain/bookTemplates';
import {
  countBookCatalogNodes,
  getNextBookStep,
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
  useBookEditionsQuery,
  useBookQrCodeQuery,
  useBookSaveState,
  useBooksQuery,
} from '../queries';
import type { BookEdition, BookLayoutConfig } from '../types';
import { BookCatalogStep } from './BookCatalogStep';
import { BookEditionsStep, type GenerateEditionOptions } from './BookEditionsStep';
import { BookLayoutStep } from './BookLayoutStep';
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
    useProjectLineageSnapshot(activeProjectId);

  const { data: books = [], isPending: booksLoading } =
    useBooksQuery(activeProjectId);
  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const selectBook = useBookStore((s) => s.selectBook);
  const queryClient = useQueryClient();

  const activeStep = resolveBookWorkspaceStep(search.step);

  const {
    updateLayoutConfig,
    updateBookMeta,
    dispatchCatalogCommand,
    toggleTitlePage,
    generateEdition,
    createBook,
  } = useBookActions(activeProjectId);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditMetaModalOpen, setIsEditMetaModalOpen] = useState(false);
  const [customTemplates, setCustomTemplates] = useState<BookTemplatePreset[]>(
    () => loadCustomBookTemplates(),
  );

  const selectedBookId =
    selectedBookIdByProject[activeProjectId] || books[0]?.id || '';

  const lastUrlBookRef = useRef<string | undefined>(undefined);

  const activeBook = useMemo(() => {
    const selected = books.find((b) => b.id === selectedBookId);
    if (selected) return selected;
    return books[0] || null;
  }, [books, selectedBookId]);

  const activeBookId = activeBook?.id ?? '';
  const { data: bookEditions = [] } = useBookEditionsQuery(
    activeProjectId,
    activeBookId,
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

  const handleGoNext = () => {
    const next = getNextBookStep(activeStep);
    if (next) handleStepChange(next);
  };

  const handleGoPrev = () => {
    const prev = getPreviousBookStep(activeStep);
    if (prev) handleStepChange(prev);
  };

  const handleLayoutPatch = (patch: Partial<BookLayoutConfig>) => {
    if (!activeBook) return;
    updateLayoutConfig(activeBook.id, patch);
  };

  const handleApplyTemplate = (template: BookTemplatePreset) => {
    if (!activeBook) return;
    updateLayoutConfig(activeBook.id, template.layoutPatch);
    toast.success(`已应用版式「${template.name}」`);
  };

  const handleSaveCurrentAsTemplate = (name: string) => {
    if (!activeBook) return;
    const nextItem = createCustomBookTemplate(name, activeBook.layoutConfig);
    setCustomTemplates((prev) => {
      const next = [nextItem, ...prev];
      saveCustomBookTemplates(next);
      return next;
    });
    toast.success(`已收藏版式「${nextItem.name}」，所有家族均可复用`);
  };

  const handleRenameCustomTemplate = (id: string, name: string) => {
    setCustomTemplates((prev) => {
      const next = prev.map((item) =>
        item.id === id ? { ...item, name } : item,
      );
      saveCustomBookTemplates(next);
      return next;
    });
  };

  const handleDeleteCustomTemplate = (id: string) => {
    setCustomTemplates((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveCustomBookTemplates(next);
      return next;
    });
  };

  const handlePrintPdf = () => {
    if (!activeBook || !liveEdition) return;
    const html = generateProofHtmlDocument(activeBook, liveEdition, 'print');
    const win = window.open('', '_blank', 'width=960,height=800');
    if (!win) {
      toast.error('浏览器拦截了打印窗口，请允许弹出窗口后重试');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 260);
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
            <>
              <Button
                onClick={() => setIsCreateModalOpen(true)}
                className="yp-touch-target gap-1.5"
              >
                <Plus size={15} /> 新建谱书
              </Button>
              <BookMetaModal
                open={isCreateModalOpen}
                mode="create"
                resolvedHall={resolvedHall}
                initialValue={{
                  bookName: activeProject?.name
                    ? `${activeProject.name}家谱`
                    : '家族谱书',
                  hallName: activeProject?.hallName || '',
                  ...(activeProject?.junwang
                    ? { publishingMeta: { junwang: activeProject.junwang } }
                    : {}),
                }}
                onClose={() => setIsCreateModalOpen(false)}
                onSubmit={async (values) => {
                  try {
                    const createdId = await createBook(values);
                    setIsCreateModalOpen(false);
                    if (createdId) {
                      onSearchChange(
                        { step: 'catalog', book: createdId },
                        { replace: true },
                      );
                    }
                  } catch (err) {
                    toast.error(`新建谱书失败：${errorMessage(err)}`);
                  }
                }}
              />
            </>
          )}
        </div>
      </div>
    );
  }
  const totalPages = liveEdition.pages?.length ?? 0;

  if (!canWrite) {
    const publishedEdition = bookEditions[0];
    if (!publishedEdition) {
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
        key={publishedEdition.id}
        book={activeBook}
        edition={publishedEdition}
        resolvedHall={resolvedHall}
      />
    );
  }

  const stepCompleted: Record<BookWorkspaceStep, boolean> = {
    catalog: catalogNodeCount > 0,
    layout: totalPages > 0,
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
      {/* Editorial Top Bar */}
      <header className="min-h-12 px-4 py-1.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-[15px] font-semibold text-foreground truncate">
            {activeBook.bookName}
          </h1>
          {activeBook.volumeNo && (
            <span className="text-[12px] font-medium px-2 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
              {activeBook.volumeNo}
            </span>
          )}
          {resolvedHall && (
            <span className="text-[12px] text-muted-foreground hidden sm:inline truncate">
              {resolvedHall}
            </span>
          )}
          <span className="text-[12px] text-muted-foreground/80 tabular-nums hidden md:inline shrink-0">
            · 共 {totalPages} 页
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0 max-w-full">
          <button
            type="button"
            onClick={() => setIsEditMetaModalOpen(true)}
            data-testid="book-edit-front-matter"
            className="yp-touch-target inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-border bg-background text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BookMarked size={13} />
            <span>封面与扉页</span>
          </button>
          <div data-testid="book-save-status">{renderSaveStatus()}</div>
        </div>
      </header>

      <BookStepNav
        activeStep={activeStep}
        stepCompleted={stepCompleted}
        onSelectStep={handleStepChange}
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
          onEditBookMeta={() => setIsEditMetaModalOpen(true)}
          onToggleTitlePage={(enabled) =>
            void toggleTitlePage(activeBook.id, enabled)
          }
          lineageTree={lineageTree}
          personsByChart={personsByChart}
          articleTree={articleTree}
          articlesByKey={articlesByKey}
          onNextStep={handleGoNext}
        />
      )}

      {activeStep === 'layout' && (
        <BookLayoutStep
          book={activeBook}
          edition={liveEdition}
          resolvedHall={resolvedHall}
          customTemplates={customTemplates}
          onLayoutPatch={handleLayoutPatch}
          onUpdateHeaderName={(headerName) => {
            void updateBookMeta(activeBook.id, { headerName }).catch((err) =>
              toast.error(`保存失败：${errorMessage(err)}`),
            );
          }}
          onApplyTemplate={handleApplyTemplate}
          onSaveCurrentAsTemplate={handleSaveCurrentAsTemplate}
          onRenameCustomTemplate={handleRenameCustomTemplate}
          onDeleteCustomTemplate={handleDeleteCustomTemplate}
          onPrintPdf={handlePrintPdf}
          onPrevStep={handleGoPrev}
          onNextStep={handleGoNext}
        />
      )}

      {activeStep === 'editions' && (
        <BookEditionsStep
          book={activeBook}
          auditIssues={catalogAuditIssues}
          onGenerateNewEdition={handleGenerateEdition}
          onPrevStep={handleGoPrev}
        />
      )}

      <BookMetaModal
        open={isEditMetaModalOpen}
        mode="edit"
        layoutConfig={activeBook.layoutConfig}
        resolvedHall={resolvedHall}
        qrImageDataUrl={bookQrCode?.resolvedDataUrl}
        qrUrl={bookQrCode?.qrUrl}
        initialValue={{
          bookName: activeBook.bookName,
          headerName: activeBook.headerName,
          hallName: activeBook.hallName,
          volumeNo: activeBook.volumeNo,
          editor: activeBook.editor,
          compilationDate: activeBook.compilationDate,
          publishingMeta: activeBook.layoutConfig.publishingMeta,
        }}
        onClose={() => setIsEditMetaModalOpen(false)}
        onSubmit={async (values) => {
          try {
            await updateBookMeta(activeBook.id, values);
            setIsEditMetaModalOpen(false);
            toast.success('已更新封面与扉页');
          } catch (err) {
            toast.error(`保存失败：${errorMessage(err)}`);
          }
        }}
      />
    </div>
  );
};
