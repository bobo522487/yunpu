import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import '../styles/puwen-prose.css';
import {
  resolveBookProseTypography,
  resolveDefaultArticleDirection,
} from '@yunpu/shared';
import { ArticleImageLibraryModal } from './ArticleImageLibraryModal';
import { ArticleContextMenu } from './ArticleContextMenu';
import { ArticleZoomPill } from './ArticleZoomPill';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import { WordToolbar } from './WordToolbar';
import {
  ArticleHeaderControls,
  type FlowEditorFontPreset,
} from './ArticleHeaderControls';
import { FlowArticleStage } from './FlowArticleStage';
import { WordEditorStage } from './WordEditorStage';
import { ArticleOutlineSidebar } from './ArticleOutlineSidebar';
import { ArticlePageSetupDialog } from './ArticlePageSetupDialog';
import {
  buildArticlePrintPageCss,
  resolveEffectiveArticlePageSetup,
  resolvePagelessBackgroundPresetId,
  resolveStandaloneArticleSheetSpec,
  saveDefaultArticlePageSetup,
  type ArticlePageSetup,
} from '../domain/articlePageSetup';
import type { ArticleDocument } from '../types';
import { useProjectId } from '../../../hooks/useProjectId';
import { useArticleStore } from '../../../store/useArticleStore';
import { useProjectMembersQuery } from '../../dashboard/queries';
import { useAuthStore } from '../../auth/useAuthStore';
import { extractArticleMetrics } from '../domain/articleContentCodec';
import {
  downloadArticleHtml,
  downloadArticleMarkdown,
} from '../domain/articleExport';
import type { BookLayoutConfig, BookRecord } from '../../books/types';
import {
  getArticleSheetSpecKey,
  resolveArticleSheetSpec,
} from '../domain/articleBookLayout';
import {
  useArticleEditorSession,
  type ArticleEditorZoomConfig,
} from '../hooks/useArticleEditorSession';

const FONT_PRESET_KEY = 'yunpu:article-editor-font-preset';
const OUTLINE_OPEN_KEY = 'yunpu:article-outline-open';

const STANDALONE_ZOOM_CONFIG: ArticleEditorZoomConfig = {
  defaultZoom: 1,
  minZoom: 0.5,
  maxZoom: 2,
};

function formatReadableTimestamp(raw?: string): string {
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface WordArticleEditorProps {
  article: ArticleDocument;
  familyName?: string;
  bookName?: string;
  volumeNo?: string;
  hallName?: string;
  bookLayout?: BookLayoutConfig | null;
  activeBook?: BookRecord | null;
  projectBooks?: readonly BookRecord[];
  activeBookId?: string;
  switchableBooks?: ReadonlyArray<{
    id: string;
    bookName: string;
    paperSizeLabel: string;
  }>;
  onSelectReferenceBook?: (bookId: string) => void;
  toolbarTrailingSlot?: React.ReactNode;
  headerActionsHost?: HTMLDivElement | null;
  readOnly?: boolean;
  onCommitMeta?: (updates: {
    title?: string;
    subtitle?: string;
    author?: string;
  }) => void;
  onEditMeta?: () => void;
  onDuplicateArticle?: () => void;
  onDeleteArticle?: () => void;
  onUpdateArticle?: (
    updates: Partial<
      Pick<
        ArticleDocument,
        'title' | 'subtitle' | 'author' | 'contentJson' | 'citations' | 'status'
      >
    >,
  ) => void;
}

export const WordArticleEditor: React.FC<WordArticleEditorProps> = ({
  article,
  bookName,
  volumeNo,
  bookLayout,
  toolbarTrailingSlot,
  headerActionsHost,
  readOnly = false,
  onCommitMeta,
  onEditMeta,
  onDuplicateArticle,
  onDeleteArticle,
}) => {
  const viewMode = useArticleStore((s) => s.viewMode);
  const setViewMode = useArticleStore((s) => s.setViewMode);
  const setPrintHandler = useArticleStore((s) => s.setPrintHandler);
  const isPreview = readOnly || viewMode === 'preview';
  const activeProjectId = useProjectId();

  const inheritedWritingMode: ArticleWritingMode =
    resolveDefaultArticleDirection(bookLayout);

  const [pageSetup, setPageSetup] = useState<ArticlePageSetup>(() =>
    resolveEffectiveArticlePageSetup(
      article.contentJson,
      typeof window !== 'undefined' ? window.localStorage : null,
    ),
  );
  const [pageSetupOpen, setPageSetupOpen] = useState(false);

  const [outlineOpen, setOutlineOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(OUTLINE_OPEN_KEY) === '1';
    } catch {
      return false;
    }
  });

  const handleToggleOutline = useCallback(() => {
    setOutlineOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(OUTLINE_OPEN_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const [fontPreset, setFontPreset] = useState<FlowEditorFontPreset>(() => {
    try {
      const saved = window.localStorage.getItem(FONT_PRESET_KEY);
      if (saved === 'serif' || saved === 'kai' || saved === 'default') {
        return saved;
      }
      return 'default';
    } catch {
      return 'default';
    }
  });

  const handleChangeFontPreset = useCallback((preset: FlowEditorFontPreset) => {
    setFontPreset(preset);
    try {
      window.localStorage.setItem(FONT_PRESET_KEY, preset);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Book sheet spec is used strictly for Preview/PDF slice export & default line height
  const bookSheetSpec = useMemo(
    () => resolveArticleSheetSpec(bookLayout),
    [bookLayout],
  );

  // Standalone sheet spec drives pages mode inside WordArticleEditor (strictly isolated from book typesetting)
  const standaloneSheetSpec = useMemo(
    () => resolveStandaloneArticleSheetSpec(pageSetup, bookLayout),
    [pageSetup, bookLayout],
  );
  const standaloneSheetSpecKey = useMemo(
    () => getArticleSheetSpecKey(standaloneSheetSpec),
    [standaloneSheetSpec],
  );

  const isPagesMode = pageSetup.mode === 'pages';

  const syncPageSetupFromContent = useCallback(
    (contentJson: ArticleDocument['contentJson']) => {
      setPageSetup(
        resolveEffectiveArticlePageSetup(
          contentJson,
          typeof window !== 'undefined' ? window.localStorage : null,
        ),
      );
    },
    [],
  );

  const {
    editor,
    scrollContainerRef,
    stageRef,
    writingModeOverride,
    effectiveWritingMode,
    zoom,
    setZoom,
    paginatedPageCount,
    currentPage,
    selectionTick,
    isSaving,
    contextMenu,
    setContextMenu,
    imageLibraryOpen,
    setImageLibraryOpen,
    flushPendingEdits,
    flushIfPending,
    handleCanvasScroll,
    handleFitWidth,
    handleResetZoom,
    handleChangeWritingModeOverride,
    handleConvertScript,
    handleInsertLibraryAssets,
  } = useArticleEditorSession({
    projectId: activeProjectId,
    article,
    isPagesMode,
    sheetSpec: standaloneSheetSpec,
    sheetSpecKey: standaloneSheetSpecKey,
    inheritedWritingMode,
    readOnly,
    isPreview,
    zoomConfig: STANDALONE_ZOOM_CONFIG,
    onArticleScopeSwitched: () => syncPageSetupFromContent(article.contentJson),
    onExternalContentSynced: syncPageSetupFromContent,
  });

  useEffect(() => {
    const onBeforeUnload = () => {
      flushIfPending();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [flushIfPending]);

  const persistPageSetup = useCallback(
    (next: ArticlePageSetup) => {
      setPageSetup(next);
      if (editor && !editor.isDestroyed && !readOnly) {
        editor.commands.setPageSetup(next);
      }
    },
    [editor, readOnly],
  );

  const handleConfirmPageSetup = useCallback(
    (next: ArticlePageSetup) => {
      persistPageSetup(next);
    },
    [persistPageSetup],
  );

  const handleSetDefaultPageSetup = useCallback((next: ArticlePageSetup) => {
    saveDefaultArticlePageSetup(
      typeof window !== 'undefined' ? window.localStorage : null,
      next,
    );
    toast.success('已设为默认页面设置');
  }, []);

  const handleToggleFullWidth = useCallback(() => {
    const nextWidth = pageSetup.pagelessWidth === 'full' ? 'standard' : 'full';
    const next: ArticlePageSetup = {
      ...pageSetup,
      mode: 'pageless',
      pagelessWidth: nextWidth,
    };
    persistPageSetup(next);
  }, [pageSetup, persistPageSetup]);

  const handleEnterPreview = useCallback(() => {
    flushPendingEdits();
    setViewMode('preview');
  }, [flushPendingEdits, setViewMode]);

  const handleExitPreview = useCallback(() => {
    setViewMode('edit');
  }, [setViewMode]);

  const handlePrint = useCallback(() => {
    flushPendingEdits();
    window.print();
  }, [flushPendingEdits]);

  useEffect(() => {
    return () => {
      setViewMode('edit');
    };
  }, [setViewMode]);

  // Dynamically inject @media print { @page ... } strictly from this article's own pageSetup (ADR-0223 Q5)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const styleId = 'yunpu-article-print-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.setAttribute('data-testid', 'article-print-page-style');
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildArticlePrintPageCss(pageSetup);
    return () => {
      styleEl?.remove();
    };
  }, [pageSetup]);

  useEffect(() => {
    if (readOnly) {
      setPrintHandler(null);
      return () => setPrintHandler(null);
    }
    setPrintHandler(handlePrint);
    return () => setPrintHandler(null);
  }, [handlePrint, setPrintHandler, readOnly]);

  useEffect(() => {
    if (isPreview) {
      flushPendingEdits();
    }
  }, [isPreview, flushPendingEdits]);

  const liveWordCount = useMemo(() => {
    void selectionTick;
    if (editor) {
      return extractArticleMetrics(editor.getJSON()).wordCount;
    }
    return article.wordCount;
  }, [editor, article.wordCount, selectionTick]);

  const authUser = useAuthStore((s) => s.user);
  const { data: projectMembersData } = useProjectMembersQuery(activeProjectId, {
    enabled: Boolean(activeProjectId && article.updatedBy),
  });

  const updatedByName = useMemo(() => {
    const updaterId = article.updatedBy?.trim();
    if (updaterId) {
      const matched = projectMembersData?.items?.find(
        (m) => m.userId === updaterId,
      );
      if (matched?.name?.trim()) return matched.name.trim();
      if (matched?.email?.trim()) return matched.email.trim();
      if (authUser && authUser.id === updaterId) {
        return authUser.name?.trim() || authUser.email?.trim() || '当前用户';
      }
    }
    return authUser?.name?.trim() || '家族编委会';
  }, [article.updatedBy, projectMembersData?.items, authUser]);

  const formattedUpdatedAt = useMemo(
    () => formatReadableTimestamp(article.updatedAt),
    [article.updatedAt],
  );

  const handleExportMarkdown = useCallback(() => {
    downloadArticleMarkdown({
      title: article.title || '未命名谱文',
      subtitle: article.subtitle,
      author: article.author,
      contentJson: editor ? editor.getJSON() : article.contentJson,
    });
    toast.success('已导出 Markdown 文档');
  }, [
    article.title,
    article.subtitle,
    article.author,
    article.contentJson,
    editor,
  ]);

  const handleExportHtml = useCallback(() => {
    downloadArticleHtml({
      title: article.title || '未命名谱文',
      subtitle: article.subtitle,
      author: article.author,
      bodyHtml: editor ? editor.getHTML() : '',
    });
    toast.success('已导出 HTML 文档');
  }, [article.title, article.subtitle, article.author, editor]);

  const defaultLineHeight = resolveBookProseTypography(
    bookSheetSpec?.layoutConfig,
  ).lineHeight;

  const pagelessBgPreset = resolvePagelessBackgroundPresetId(
    pageSetup.pagelessBackgroundColor,
  );

  const headerControls = (
    <ArticleHeaderControls
      articleId={article.id}
      wordCount={liveWordCount}
      updatedAt={formattedUpdatedAt}
      readOnly={readOnly}
      isPreview={isPreview}
      fontPreset={fontPreset}
      onChangeFontPreset={handleChangeFontPreset}
      fullWidth={
        pageSetup.mode === 'pageless' && pageSetup.pagelessWidth === 'full'
      }
      onToggleFullWidth={handleToggleFullWidth}
      onOpenPageSetup={() => setPageSetupOpen(true)}
      onPreview={handleEnterPreview}
      onExitPreview={handleExitPreview}
      onPrint={handlePrint}
      onExportMarkdown={handleExportMarkdown}
      onExportHtml={handleExportHtml}
      onEditMeta={onEditMeta}
      onDuplicate={onDuplicateArticle}
      onDelete={onDeleteArticle}
      isSaving={isSaving}
      trailingSlot={toolbarTrailingSlot}
    />
  );

  return (
    <div
      className="flex flex-1 flex-col h-full min-w-0 overflow-hidden bg-card"
      data-testid="word-article-editor"
      data-page-mode={pageSetup.mode}
      data-preview-mode={isPreview ? 'true' : 'false'}
    >
      {/* Portal controls into WorkspaceFrame top bar when host is mounted; fallback inline bar otherwise */}
      {headerActionsHost ? (
        createPortal(headerControls, headerActionsHost)
      ) : (
        <div
          data-no-print="true"
          className="flex h-11 shrink-0 items-center justify-end border-b border-border bg-card px-3"
        >
          {headerControls}
        </div>
      )}

      {/* Always-visible Google Docs single-row minimalist toolbar (ADR-0220) */}
      {!readOnly && !isPreview && (
        <WordToolbar
          editor={editor}
          isPreview={isPreview}
          defaultLineHeight={defaultLineHeight}
          writingModeOverride={writingModeOverride}
          inheritedWritingMode={inheritedWritingMode}
          onChangeWritingModeOverride={handleChangeWritingModeOverride}
          onConvertScript={handleConvertScript}
          onOpenImageLibrary={() => setImageLibraryOpen(true)}
          showOutlineToggle
          outlineOpen={outlineOpen}
          onToggleOutline={handleToggleOutline}
        />
      )}

      {/* Main Editor Body: Pages/Pageless stage + optional right drawer Document Outline */}
      <div className="relative flex flex-1 min-h-0 min-w-0 overflow-hidden">
        {isPagesMode ? (
          <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
            <WordEditorStage
              editor={editor}
              scrollContainerRef={scrollContainerRef}
              stageRef={stageRef}
              zoom={zoom}
              writingMode={effectiveWritingMode}
              paginatedPageCount={paginatedPageCount}
              isPreview={isPreview}
              readOnly={readOnly}
              bookName={bookName ?? ''}
              volumeNo={volumeNo}
              hallName=""
              articleTitle={article.title || '未命名谱文'}
              sheetSpec={standaloneSheetSpec}
              showBanxinOverlay={false}
              pageColor={pageSetup.pageColor}
              contextMenu={contextMenu}
              onDismissContextMenu={() => setContextMenu(null)}
              onOpenContextMenu={setContextMenu}
              onCanvasScroll={handleCanvasScroll}
            />

            <ArticleZoomPill
              zoom={zoom}
              minZoom={STANDALONE_ZOOM_CONFIG.minZoom}
              maxZoom={STANDALONE_ZOOM_CONFIG.maxZoom}
              resetTitle="恢复 100%"
              outlineOpen={outlineOpen}
              pageIndicator={{
                currentPage,
                pageCount: paginatedPageCount,
              }}
              onChangeZoom={setZoom}
              onResetZoom={handleResetZoom}
              onFitWidth={handleFitWidth}
            />
          </div>
        ) : (
          <FlowArticleStage
            editor={editor}
            scrollContainerRef={scrollContainerRef}
            title={article.title}
            updatedByName={updatedByName}
            updatedAt={formattedUpdatedAt}
            isSaving={isSaving}
            readOnly={readOnly}
            isPreview={isPreview}
            fullWidth={pageSetup.pagelessWidth === 'full'}
            pagelessWidth={pageSetup.pagelessWidth}
            pagelessBackground={
              pagelessBgPreset === 'custom' ? 'white' : pagelessBgPreset
            }
            backgroundColor={pageSetup.pagelessBackgroundColor}
            fontPreset={fontPreset}
            contextMenu={contextMenu}
            onDismissContextMenu={() => setContextMenu(null)}
            onOpenContextMenu={setContextMenu}
            onCommitMeta={onCommitMeta}
          />
        )}

        {!isPreview && outlineOpen && (
          <ArticleOutlineSidebar
            editor={editor}
            revisionTick={selectionTick}
            scrollContainerRef={scrollContainerRef}
            onClose={handleToggleOutline}
          />
        )}
      </div>

      <ArticlePageSetupDialog
        open={pageSetupOpen}
        value={pageSetup}
        onOpenChange={setPageSetupOpen}
        onConfirm={handleConfirmPageSetup}
        onSetDefault={handleSetDefaultPageSetup}
      />

      {!readOnly && (
        <>
          <ArticleContextMenu
            editor={editor}
            isPreview={isPreview}
            position={contextMenu}
            onClose={() => setContextMenu(null)}
          />

          <ArticleImageLibraryModal
            open={imageLibraryOpen}
            projectId={activeProjectId ?? ''}
            onClose={() => setImageLibraryOpen(false)}
            onInsertAssets={handleInsertLibraryAssets}
          />
        </>
      )}
    </div>
  );
};
