import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { createEmptyBookSections } from '@yunpu/shared';
import type { TreeItem } from '../../../components/common/Tree/types';
import { errorMessage } from '../../../lib/api';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { BookReaderToolbarState } from '../components/BookUnifiedReaderStage';
import { buildAutoAssembledBookSections } from '../domain/bookAutoAssemble';
import {
  resolveInitialWorkspaceTarget,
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
import type { useBookActions } from '../queries';
import type { BookMetaInput, BookRecord, CatalogChapterNode } from '../types';

type BookActionsHandle = ReturnType<typeof useBookActions>;

export interface UseBookWorkspaceStateParams {
  activeProjectId: string;
  activeBook: BookRecord | null;
  search: BookWorkspaceSearch;
  onSearchChange: (
    next: BookWorkspaceSearch,
    options?: { replace?: boolean },
  ) => void;
  createBook: BookActionsHandle['createBook'];
  selectBook: (projectId: string, bookId: string) => void;
  articleTree: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
}

/**
 * 谱书工作台 UI 状态、URL 视图同步、空态建书与快捷导航编排。
 * 将非编译、非发布类的状态从 BookWorkspace 抽离，保持主容器简洁易读。
 */
export function useBookWorkspaceState({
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
}: UseBookWorkspaceStateParams) {
  const activeStep = resolveBookWorkspaceStep(search.step);
  const [selectedTarget, setSelectedTarget] = useState<BookWorkspaceTarget>(
    () => resolveInitialWorkspaceTarget(search),
  );
  const [chapterArticleModal, setChapterArticleModal] = useState<{
    volumeId: string;
    chapter?: CatalogChapterNode;
  } | null>(null);
  const [quickLineageModalOpen, setQuickLineageModalOpen] = useState(false);
  const [focusedSubIndex, setFocusedSubIndex] = useState(0);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creatingBook, setCreatingBook] = useState(false);
  const [createBookError, setCreateBookError] = useState<string | null>(null);
  const [publishModalOpen, setPublishModalOpen] = useState(
    activeStep === 'editions',
  );
  const [launchPreviewOpen, setLaunchPreviewOpen] = useState(
    search.mode === 'launch',
  );
  const [mobilePane, setMobilePane] = useState<'outline' | 'edit' | 'preview'>(
    () => (resolveBookWorkspaceViewMode(search) === 'edit' ? 'edit' : 'preview'),
  );
  const [checklistCollapsed, setChecklistCollapsed] = useState(false);
  const [previewTargetPage, setPreviewTargetPage] = useState<number | null>(
    null,
  );
  const [previewTargetSeq, setPreviewTargetSeq] = useState(0);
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


  useEffect(() => {
    if (search.mode === 'launch') {
      setLaunchPreviewOpen(true);
    } else if (
      search.mode === 'edit' ||
      search.panel === 'cover' ||
      search.panel === 'layout'
    ) {
      setLaunchPreviewOpen(false);
      setMobilePane('edit');
    } else if (search.mode === 'preview') {
      setLaunchPreviewOpen(false);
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

  useEffect(() => {
    if (search.step === 'editions') setPublishModalOpen(true);
  }, [search.step]);

  const handleEmptyCreateBook = async (values: BookMetaInput) => {
    setCreatingBook(true);
    setCreateBookError(null);
    try {
      const assembled =
        values.autoAssemble === true
          ? buildAutoAssembledBookSections({
              projectId: activeProjectId,
              articleTree,
              articlesByKey,
              lineageTree,
              personsByChart,
              graphIndexByChart,
            })
          : null;
      const blankSections = createEmptyBookSections({
        enabledFixedPages: [],
      });
      const createdId = await createBook(
        assembled && assembled.totalAdded > 0
          ? { ...values, sections: assembled.sections }
          : { ...values, sections: blankSections },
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

  const jumpPreviewSilently = useCallback((pageNo: number) => {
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

  const handleOpenGlobalSettings = () => {
    setSelectedTarget({ kind: 'global' });
    setMobilePane('edit');
    if (activeBook) {
      onSearchChange(
        { book: activeBook.id, mode: 'edit', target: 'global' },
        { replace: true },
      );
    }
  };

  const handleOpenLaunchPreview = () => {
    setLaunchPreviewOpen(true);
    if (activeBook) {
      onSearchChange({ book: activeBook.id, mode: 'launch' }, { replace: true });
    }
  };

  const handleExitLaunchPreview = () => {
    setLaunchPreviewOpen(false);
    if (activeBook) {
      onSearchChange(
        {
          book: activeBook.id,
          mode: 'edit',
          target: serializeWorkspaceTargetParam(selectedTarget),
          node: serializeWorkspaceNodeParam(selectedTarget),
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

  const openBuildModal = () => setPublishModalOpen(true);

  return {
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
  };
}
