import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Check,
  ChevronRight,
  Plus,
  RotateCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { ApiError, errorMessage } from '../../../lib/api';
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
  findArticleNodeById,
  SECTION_META,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import {
  createCustomBookTemplate,
  loadCustomBookTemplates,
  saveCustomBookTemplates,
  type BookTemplatePreset,
} from '../domain/bookTemplates';
import {
  BOOK_STEP_META,
  BOOK_WORKSPACE_STEPS,
  countBookCatalogNodes,
  getNextBookStep,
  getPreviousBookStep,
  resolveBookWorkspaceStep,
  type BookWorkspaceSearch,
  type BookWorkspaceStep,
} from '../domain/bookWorkspaceStep';
import {
  bookSaveKey,
  invalidateBookEditions,
  invalidateBooksList,
  retryBookSave,
  useBookActions,
  useBookEditionsQuery,
  useBookSaveState,
  useBooksQuery,
  waitForBookSave,
} from '../queries';
import type {
  BookEdition,
  BookLayoutConfig,
  CatalogArticleNode,
  CatalogLineageNode,
  CatalogSectionCode,
} from '../types';
import {
  BookAssetPickerPanel,
  type AssetPickerSelectionMode,
  type AssetPickerTab,
} from './BookAssetPickerPanel';
import { BookCatalogWorkbench } from './BookCatalogWorkbench';
import { BookEditionsStep, type GenerateEditionOptions } from './BookEditionsStep';
import { BookLayoutStep } from './BookLayoutStep';
import { BookMetaModal } from './BookMetaModal';
import { BookViewerReader } from './BookViewerReader';
import { HelpTipButton } from './HelpTipButton';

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

  const [activeSection, setActiveSection] =
    useState<CatalogSectionCode>('preface');
  const [pickerTab, setPickerTab] = useState<AssetPickerTab>('article');
  const [selectionMode, setSelectionMode] =
    useState<AssetPickerSelectionMode | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditMetaModalOpen, setIsEditMetaModalOpen] = useState(false);
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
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

  useEffect(() => {
    setSelectionMode(null);
    setMobilePickerOpen(false);
  }, [activeBookId]);

  const catalogAuditIssues = useMemo(() => {
    if (!activeBook) return [];
    return auditBookArticles(activeProjectId, activeBook, articlesByKey);
  }, [activeProjectId, activeBook, articlesByKey]);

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
      generationWords: activeProject?.generationWords,
    });
  }, [
    activeProjectId,
    activeBook,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    projectSurname,
    activeProject?.generationWords,
  ]);

  const pageRanges = useMemo(() => {
    if (!activeBook || !liveEdition) return {};
    return computeCatalogPageRanges(liveEdition.pages, activeBook.sections);
  }, [activeBook, liveEdition]);

  const catalogNodeCount = useMemo(
    () => countBookCatalogNodes(activeBook?.sections),
    [activeBook?.sections],
  );

  const stepButtonRefs = useRef<
    Partial<Record<BookWorkspaceStep, HTMLButtonElement | null>>
  >({});

  const handleStepChange = (step: BookWorkspaceStep) => {
    if (!activeBook) return;
    setSelectionMode(null);
    setMobilePickerOpen(false);
    onSearchChange({ step, book: activeBook.id });
  };

  const handleStepKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const key = event.key;
    if (
      key !== 'ArrowRight' &&
      key !== 'ArrowLeft' &&
      key !== 'Home' &&
      key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const currentIndex = BOOK_WORKSPACE_STEPS.indexOf(activeStep);
    let nextIndex = currentIndex;
    if (key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % BOOK_WORKSPACE_STEPS.length;
    } else if (key === 'ArrowLeft') {
      nextIndex =
        (currentIndex - 1 + BOOK_WORKSPACE_STEPS.length) %
        BOOK_WORKSPACE_STEPS.length;
    } else if (key === 'Home') {
      nextIndex = 0;
    } else if (key === 'End') {
      nextIndex = BOOK_WORKSPACE_STEPS.length - 1;
    }
    const nextStep = BOOK_WORKSPACE_STEPS[nextIndex];
    if (!nextStep) return;
    handleStepChange(nextStep);
    stepButtonRefs.current[nextStep]?.focus();
  };

  const handleGoNext = () => {
    const next = getNextBookStep(activeStep);
    if (next) handleStepChange(next);
  };

  const handleGoPrev = () => {
    const prev = getPreviousBookStep(activeStep);
    if (prev) handleStepChange(prev);
  };

  const handleSelectSection = (section: CatalogSectionCode) => {
    setActiveSection(section);
    setPickerTab(section === 'body' ? 'lineage' : 'article');
    setSelectionMode(null);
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
    const finalSaveState = await waitForBookSave(
      activeProjectId,
      activeBook.id,
    );
    if (finalSaveState.status === 'error') {
      toast.error('当前修改保存失败，请先重试保存后再生成谱书版本');
      return null;
    }
    if (finalSaveState.status === 'saving' || finalSaveState.pending > 0) {
      toast.error('正在保存当前修改，请稍候再生成谱书版本');
      return null;
    }
    try {
      return await generateEdition(
        activeBook.id,
        {
          articlesByKey,
          lineageTree,
          personsByChart,
          graphIndexByChart,
          projectSurname: projectSurname || undefined,
          generationWords: activeProject?.generationWords,
        },
        options,
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'BOOK_EDITION_LIMIT_REACHED') {
        await invalidateBookEditions(
          queryClient,
          activeProjectId,
          activeBook.id,
        );
        toast.error('谱书版本已达 9 份上限，请先删除旧谱书版本后再生成');
      } else {
        toast.error(`生成谱书版本失败：${errorMessage(err)}`);
      }
      return null;
    }
  };

  const handleCatalogCommand = (command: BookCatalogCommand) => {
    if (!activeBook) return;
    const res = dispatchCatalogCommand(activeBook.id, command);
    if (res.blockedReason) {
      toast.error(res.blockedReason);
      return;
    }
    if (command.type === 'add_chapter') {
      toast.success('已新建编章，点击标题即可修改名称');
    } else if (
      command.type === 'remove_node' &&
      selectionMode?.nodeId === command.nodeId
    ) {
      setSelectionMode(null);
    }
  };

  const handlePickLineageMember: React.ComponentProps<
    typeof BookAssetPickerPanel
  >['onPickLineageMember'] = ({ chartId, chartName, person, generation }) => {
    if (!activeBook) return;
    const memberName = person.displayName || '未命名族人';

    if (selectionMode?.kind === 'replace_lineage_start') {
      handleCatalogCommand({
        type: 'update_lineage_ref',
        nodeId: selectionMode.nodeId,
        updates: {
          chartId,
          chartName,
          startMemberId: person.id,
          startMemberName: memberName,
        },
      });
      setSelectionMode(null);
      toast.success(`已将起始族人更新为 [${generation}世] ${memberName}`);
      return;
    }

    if (selectionMode?.kind === 'replace_lineage_end') {
      handleCatalogCommand({
        type: 'update_lineage_ref',
        nodeId: selectionMode.nodeId,
        updates: {
          endMemberId: person.id,
          endMemberName: memberName,
        },
      });
      setSelectionMode(null);
      toast.success(`已将结束族人更新为 [${generation}世] ${memberName}`);
      return;
    }

    const targetSection: CatalogSectionCode = activeSection;
    handleCatalogCommand({
      type: 'add_lineage_ref',
      sectionCode: targetSection,
      payload: {
        chartId,
        chartName,
        startMemberId: person.id,
        startMemberName: memberName,
        descendantScope: 'all',
        totalTitle: `${memberName}支系`,
        eyebrowTitle: `${chartName} · ${memberName}支`,
        indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
        diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
        shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
      },
    });
    toast.success(`已将「${memberName}」加入${SECTION_META[targetSection].title}`);
  };

  const handlePickArticle: React.ComponentProps<
    typeof BookAssetPickerPanel
  >['onPickArticle'] = ({ sourceArticleId, sourceTitle }) => {
    if (!activeBook) return;

    if (selectionMode?.kind === 'replace_article') {
      const targetNode = findArticleNodeById(
        activeBook.sections,
        selectionMode.nodeId,
      );
      handleCatalogCommand({
        type: 'update_article_ref',
        nodeId: selectionMode.nodeId,
        updates: {
          displayTitle: targetNode?.displayTitle || sourceTitle,
          sourceArticleId,
          sourceTitle,
        },
      });
      setSelectionMode(null);
      toast.success(`已替换引用谱文为「${sourceTitle}」`);
      return;
    }

    const targetSection: CatalogSectionCode = activeSection;
    handleCatalogCommand({
      type: 'add_articles',
      sectionCode: targetSection,
      articles: [{ sourceArticleId, sourceTitle }],
    });
    toast.success(`已将「${sourceTitle}」加入${SECTION_META[targetSection].title}`);
  };

  const handleRequestReplaceArticle = (node: CatalogArticleNode) => {
    setPickerTab('article');
    setSelectionMode({
      kind: 'replace_article',
      nodeId: node.id,
      label: `替换「${node.displayTitle}」的引用谱文`,
    });
  };

  const handlePickArticleFolder: NonNullable<
    React.ComponentProps<typeof BookAssetPickerPanel>['onPickArticleFolder']
  > = ({ folderName, articles }) => {
    if (!activeBook) return;
    const targetSection: CatalogSectionCode = activeSection;
    handleCatalogCommand({
      type: 'add_article_folder',
      sectionCode: targetSection,
      folderName,
      articles,
    });
    toast.success(
      `已将文件夹「${folderName}」作为编章加入${SECTION_META[targetSection].title}（共 ${articles.length} 篇）`,
    );
  };

  const handleRequestPickLineageStart = (node: CatalogLineageNode) => {
    setPickerTab('lineage');
    setSelectionMode({
      kind: 'replace_lineage_start',
      nodeId: node.id,
      label: `重新选择「${node.totalTitle}」的起始族人`,
    });
  };

  const handleRequestPickLineageEnd = (node: CatalogLineageNode) => {
    setPickerTab('lineage');
    setSelectionMode({
      kind: 'replace_lineage_end',
      nodeId: node.id,
      label: `选择「${node.totalTitle}」的结束族人`,
    });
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
                ? '创建谱书后，可按目录编排、设置版式、生成谱书三步完成编排，并导出高清印刷版 PDF。'
                : '当前家族尚未发布可供翻阅的谱书版本，请联系家族编辑者或所有者。'}
            </p>
          </div>
          {canWrite && (
            <>
              <Button
                onClick={() => setIsCreateModalOpen(true)}
                className="gap-1.5"
              >
                <Plus size={15} /> 新建谱书
              </Button>
              <BookMetaModal
                open={isCreateModalOpen}
                mode="create"
                initialValue={{
                  bookName: activeProject?.name
                    ? `${activeProject.name}家谱`
                    : '家族谱书',
                  hallName: activeProject?.hallName || '',
                }}
                onClose={() => setIsCreateModalOpen(false)}
                onSubmit={async (values) => {
                  try {
                    await createBook(values);
                    setIsCreateModalOpen(false);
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

  const resolvedHall = activeBook.hallName || activeProject?.hallName || '';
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
    if (!saveState || saveState.status === 'idle') {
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
            className="inline-flex items-center gap-1 h-6 px-2 rounded border border-destructive/40 hover:bg-destructive/10 cursor-pointer"
          >
            <RotateCw size={11} /> 重试
          </button>
          <button
            type="button"
            onClick={() => {
              useBookStore
                .getState()
                .resetBookSave(bookSaveKey(activeProjectId, activeBook.id));
              void invalidateBooksList(queryClient, activeProjectId);
            }}
            className="inline-flex items-center gap-1 h-6 px-2 rounded border border-border hover:bg-muted cursor-pointer text-foreground"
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
        <div className="shrink-0 max-w-full" data-testid="book-save-status">
          {renderSaveStatus()}
        </div>
      </header>

      {/* Persistent Three-Step Navigation */}
      <nav
        aria-label="谱书生成步骤"
        onKeyDown={handleStepKeyDown}
        className="min-h-11 px-4 border-b border-border bg-card flex items-center gap-1.5 overflow-x-auto shrink-0"
      >
        <ol className="flex items-center gap-1.5">
          {BOOK_WORKSPACE_STEPS.map((step, index) => {
            const meta = BOOK_STEP_META[step];
            const isActive = step === activeStep;
            const completed = stepCompleted[step];
            const helpKey =
              step === 'catalog'
                ? 'book-catalog'
                : step === 'layout'
                  ? 'book-layout'
                  : 'book-editions';
            return (
              <li key={step} className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center gap-1">
                  <button
                    ref={(node) => {
                      stepButtonRefs.current[step] = node;
                    }}
                    type="button"
                    onClick={() => handleStepChange(step)}
                    aria-current={isActive ? 'step' : undefined}
                    aria-label={`第${meta.order}步：${meta.label}${isActive ? '（当前步骤）' : completed ? '（已完成）' : '（未完成）'}`}
                    data-testid={`book-step-${step}`}
                    title={meta.description}
                    className={`yp-touch-target h-8 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[12px] font-bold shrink-0 ${
                        isActive
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : completed
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {completed && !isActive ? <Check size={11} /> : meta.order}
                    </span>
                    <span className="hidden sm:inline">{meta.shortLabel}</span>
                    <span>{meta.label}</span>
                  </button>
                  <HelpTipButton tipKey={helpKey} />
                </div>
                {index < BOOK_WORKSPACE_STEPS.length - 1 && (
                  <ChevronRight
                    size={14}
                    aria-hidden="true"
                    className="text-muted-foreground/50"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      {activeStep === 'catalog' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
              <BookCatalogWorkbench
                projectId={activeProjectId}
                book={activeBook}
                activeSection={activeSection}
                onSelectSection={handleSelectSection}
                auditIssues={catalogAuditIssues}
                pageRanges={pageRanges}
                generationWords={activeProject?.generationWords ?? []}
                graphIndexByChart={graphIndexByChart}
                onCommand={handleCatalogCommand}
                onEditBookMeta={() => setIsEditMetaModalOpen(true)}
                onToggleTitlePage={(enabled) =>
                  void toggleTitlePage(activeBook.id, enabled)
                }
                onRequestReplaceArticle={handleRequestReplaceArticle}
                onRequestPickLineageStart={handleRequestPickLineageStart}
                onRequestPickLineageEnd={handleRequestPickLineageEnd}
              />
            </main>

            <div className="hidden lg:flex shrink-0">
              <BookAssetPickerPanel
                projectId={activeProjectId}
                book={activeBook}
                activeSection={activeSection}
                activeSectionLabel={SECTION_META[activeSection].title}
                activeTab={pickerTab}
                onTabChange={setPickerTab}
                selectionMode={selectionMode}
                onCancelSelectionMode={() => setSelectionMode(null)}
                lineageTree={lineageTree}
                personsByChart={personsByChart}
                graphIndexByChart={graphIndexByChart}
                articleTree={articleTree}
                articlesByKey={articlesByKey}
                onPickLineageMember={handlePickLineageMember}
                onPickArticle={handlePickArticle}
                onPickArticleFolder={handlePickArticleFolder}
              />
            </div>
          </div>
          <div className="min-h-10 px-4 py-2 border-t border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-[12px] text-muted-foreground truncate hidden sm:inline">
              目录编排完成后，下一步设置版式并预览分页效果。
            </span>
            <div className="flex items-center gap-2 shrink-0 ml-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMobilePickerOpen(true)}
                className="yp-touch-target lg:hidden h-8 px-3 text-[12px]"
              >
                素材池
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleGoNext}
                className="yp-touch-target h-8 px-3 gap-1.5 text-[12px] shrink-0"
              >
                下一步：设置版式 <ChevronRight size={13} />
              </Button>
            </div>
          </div>
        </div>
      )}

      {activeStep === 'layout' && (
        <BookLayoutStep
          book={activeBook}
          edition={liveEdition}
          resolvedHall={resolvedHall}
          customTemplates={customTemplates}
          onLayoutPatch={handleLayoutPatch}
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

      {/* 窄屏素材池抽屉（W13）：复用可访问 ModalShell，桌面端隐藏 */}
      <ModalShell
        open={mobilePickerOpen}
        onClose={() => setMobilePickerOpen(false)}
        size="lg"
        zIndexClass="z-[88]"
        ariaLabel={`素材池 · ${SECTION_META[activeSection].title}`}
        className="max-h-[88vh]"
      >
        <ModalHeader
          title={`素材池 · ${SECTION_META[activeSection].title}`}
          onClose={() => setMobilePickerOpen(false)}
        />
        <div className="flex-1 min-h-0 flex h-[65vh] max-h-[65vh]">
          <BookAssetPickerPanel
            projectId={activeProjectId}
            book={activeBook}
            activeSection={activeSection}
            activeSectionLabel={SECTION_META[activeSection].title}
            activeTab={pickerTab}
            onTabChange={setPickerTab}
            selectionMode={selectionMode}
            onCancelSelectionMode={() => setSelectionMode(null)}
            lineageTree={lineageTree}
            personsByChart={personsByChart}
            graphIndexByChart={graphIndexByChart}
            articleTree={articleTree}
            articlesByKey={articlesByKey}
            className="w-full border-l-0 flex-1 min-h-0"
            onPickLineageMember={(payload) => {
              handlePickLineageMember(payload);
              setMobilePickerOpen(false);
            }}
            onPickArticle={(payload) => {
              handlePickArticle(payload);
              setMobilePickerOpen(false);
            }}
            onPickArticleFolder={(payload) => {
              handlePickArticleFolder(payload);
              setMobilePickerOpen(false);
            }}
          />
        </div>
      </ModalShell>

      {/* Edit Book Meta & Publishing Info Modal (封面与扉页编辑) */}
      <BookMetaModal
        open={isEditMetaModalOpen}
        mode="edit"
        initialValue={{
          bookName: activeBook.bookName,
          headerName: activeBook.headerName,
          hallName: activeBook.hallName || resolvedHall,
          volumeNo: activeBook.volumeNo,
          editor: activeBook.editor,
          publishingMeta: activeBook.layoutConfig.publishingMeta,
        }}
        onClose={() => setIsEditMetaModalOpen(false)}
        onSubmit={(input) => {
          void updateBookMeta(activeBook.id, input)
            .then(() => {
              setIsEditMetaModalOpen(false);
              toast.success('已更新封面与扉页编委信息');
            })
            .catch((err) => toast.error(`保存失败：${errorMessage(err)}`));
        }}
      />
    </div>
  );
};
