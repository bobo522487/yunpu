import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import '../styles/puwen-prose.css';
import {
  resolveBookProseTypography,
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
import { ArticleRevisionModal } from './ArticleRevisionModal';
import { useArticleActions } from '../queries';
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
import { extractArticleMetrics } from '../domain/articleContentCodec';
import {
  downloadArticleHtml,
  downloadArticleMarkdown,
} from '../domain/articleExport';
import type { BookLayoutConfig } from '../../books/types';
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
  bookName?: string;
  volumeNo?: string;
  bookLayout?: BookLayoutConfig | null;
  toolbarTrailingSlot?: React.ReactNode;
  headerActionsHost?: HTMLDivElement | null;
  readOnly?: boolean;
  onEditMeta?: () => void;
  onDuplicateArticle?: () => void;
  onDeleteArticle?: () => void;
}

export const WordArticleEditor: React.FC<WordArticleEditorProps> = ({
  article,
  bookName,
  volumeNo,
  bookLayout,
  toolbarTrailingSlot,
  headerActionsHost,
  readOnly = false,
  onEditMeta,
  onDuplicateArticle,
  onDeleteArticle,
}) => {
  const viewMode = useArticleStore((s) => s.viewMode);
  const setViewMode = useArticleStore((s) => s.setViewMode);
  const setPrintHandler = useArticleStore((s) => s.setPrintHandler);
  const activeProjectId = useProjectId();
  const saveStatus = useArticleStore((s) => s.saveStatus);
  const lastSavedAt = useArticleStore((s) => s.lastSavedAt);
  const { retryArticleSave } = useArticleActions(activeProjectId ?? '');
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);
  const isPreview = readOnly || viewMode === 'preview';

  const inheritedWritingMode: ArticleWritingMode = 'horizontal';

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
    recoverableDraft,
    handleRestoreLocalDraft,
    handleDiscardLocalDraft,
    contextMenu,
    setContextMenu,
    imageLibraryOpen,
    setImageLibraryOpen,
    flushPendingEdits,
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

  const persistPageSetup = useCallback(
    (next: ArticlePageSetup) => {
      setPageSetup(next);
      if (editor && !editor.isDestroyed && !readOnly) {
        editor.commands.setPageSetup(next);
      }
      if (next.mode !== 'pages' && writingModeOverride === 'vertical') {
        handleChangeWritingModeOverride('horizontal');
      }
    },
    [editor, handleChangeWritingModeOverride, readOnly, writingModeOverride],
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

  const formattedUpdatedAt = useMemo(
    () => formatReadableTimestamp(lastSavedAt ?? article.updatedAt),
    [lastSavedAt, article.updatedAt],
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
      saveStatus={saveStatus}
      onRetrySave={() => retryArticleSave(article.id)}
      onOpenRevisions={() => setRevisionModalOpen(true)}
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
          writingMode={effectiveWritingMode}
          writingModeOverride={writingModeOverride}
          allowVerticalWritingMode={isPagesMode}
          onChangeWritingModeOverride={handleChangeWritingModeOverride}
          onConvertScript={handleConvertScript}
          onOpenImageLibrary={() => setImageLibraryOpen(true)}
          showOutlineToggle
          outlineOpen={outlineOpen}
          onToggleOutline={handleToggleOutline}
        />
      )}

      {/* 非阻塞本地未同步草稿恢复横幅（ADR-0247） */}
      {!readOnly && !isPreview && recoverableDraft && (
        <div
          data-no-print="true"
          data-testid="article-local-draft-banner"
          className="flex items-center justify-between gap-3 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-[12px] text-amber-900 dark:text-amber-200 shrink-0"
        >
          <span className="min-w-0 truncate">
            {recoverableDraft.isVersionBehind
              ? `检测到本地未同步草稿（${formatReadableTimestamp(recoverableDraft.draft.savedAt)} · ${recoverableDraft.draft.wordCount} 字），但云端已有更新版本`
              : `检测到上次未同步的本地草稿（${formatReadableTimestamp(recoverableDraft.draft.savedAt)} · ${recoverableDraft.draft.wordCount} 字）`}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="article-local-draft-restore-btn"
              onClick={() => handleRestoreLocalDraft(article)}
              className="rounded-md bg-amber-600 px-2.5 py-1 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90 cursor-pointer"
            >
              {recoverableDraft.isVersionBehind ? '对比处理' : '恢复并同步'}
            </button>
            <button
              type="button"
              data-testid="article-local-draft-discard-btn"
              onClick={handleDiscardLocalDraft}
              className="rounded-md border border-amber-600/30 px-2 py-1 text-[11.5px] text-amber-900 dark:text-amber-200 transition-colors hover:bg-amber-500/15 cursor-pointer"
            >
              丢弃
            </button>
          </div>
        </div>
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

      {activeProjectId && revisionModalOpen && (
        <ArticleRevisionModal
          open={revisionModalOpen}
          onClose={() => setRevisionModalOpen(false)}
          projectId={activeProjectId}
          article={article}
          readOnly={readOnly}
          onFlushPendingSave={flushPendingEdits}
        />
      )}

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
