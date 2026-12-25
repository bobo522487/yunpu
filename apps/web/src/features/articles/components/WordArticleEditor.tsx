import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useEditor } from '@tiptap/react';
import { ChevronDown } from 'lucide-react';
import '../styles/puwen-prose.css';
import {
  BINDING_LABELS,
  PAPER_SIZE_SHORT_LABELS,
} from '../../books/bookFormat';
import { ArticleStatusBar } from './ArticleStatusBar';
import {
  extractArticleWritingModeOverride,
  resolveArticleWritingDirection,
  resolveBookProseTypography,
  resolveDefaultArticleDirection,
  type ArticleWritingModeOverride,
  type MediaAssetDto,
} from '@yunpu/shared';
import { ArticleImageLibraryModal } from './ArticleImageLibraryModal';
import { extractAssetFileName } from '../domain/articleAssetUtils';
import {
  ArticleContextMenu,
  type ArticleContextMenuState,
} from './ArticleContextMenu';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import {
  convertEditorChineseScript,
  type ChineseScriptTarget,
} from '../domain/chineseScript';
import { WordToolbar } from './WordToolbar';
import { WordEditorStage } from './WordEditorStage';
import { useWordPaginationSync } from './useWordPaginationSync';
import { useWordArticleViewport } from './useWordArticleViewport';
import type { ArticleDocument } from '../types';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import {
  ARTICLE_INJECTED_HEADER_REFRESH_META,
  type ArticleInjectedHeaderState,
} from '../extensions/ArticleInjectedHeader';
import { createPersonMentionView } from './personMentionViewRegistry';
import type { MentionCandidate } from '../domain/personMention';
import { useProjectId } from '../../../hooks/useProjectId';
import { useArticleStore } from '../../../store/useArticleStore';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { articleAssetUrl } from '../api';
import { useArticleActions } from '../queries';
import { extractArticleMetrics, persistableContentJson } from '../domain/articleContentCodec';
import {
  ensureArticleWebfontsLoaded,
  stripInlineTypographyStyles,
} from '../domain/articleFormatting';
import { toast } from 'sonner';
import type { BookLayoutConfig, BookRecord } from '../../books/types';
import type { BanxinSide } from '../../books/domain/bookFlipReaderModel';
import {
  EDITOR_CSS_PX_PER_MM,
  PDF_TYPOGRAPHY_PT,
  ptToPx,
} from '../../books/domain/bookTypesettingSpec';
import { resolveBookHeaderMeta } from '../../books/domain/bookResolution';
import {
  buildSyntheticDefaultBook,
  compileTypesetSlice,
  downloadTypesetSlicePdf,
} from '../../books/domain/typesetSliceCompiler';
import { openTypesetSliceInNewTab } from '../../../store/useTypesetSlicePreviewStore';
import {
  getArticleSheetSpecKey,
  resolveArticlePageBanxinSide,
  resolveArticleSheetSpec,
} from '../domain/articleBookLayout';
import type { ZoomFitMode } from '../domain/articleZoom';
import {
  isEditorComposing,
  shouldSyncExternalArticleContent,
} from '../domain/imeGuard';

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
  defaultFitMode?: ZoomFitMode;
  startPageNo?: number;
  initialBanxinSide?: BanxinSide;
  toolbarTrailingSlot?: React.ReactNode;
  readOnly?: boolean;
  onUpdateArticle?: (
    updates: Partial<
      Pick<
        ArticleDocument,
        'title' | 'subtitle' | 'author' | 'contentJson' | 'citations' | 'status'
      >
    >
  ) => void;
}

function flattenMentionCandidates(
  projectId: string | undefined,
  personsByChart: Record<string, Array<{ id: string; displayName: string }>>,
  graphIndexByChart: Record<string, { projectionByPerson: ReadonlyMap<string, { generation: number }> }>,
): MentionCandidate[] {
  if (!projectId) return [];
  const prefix = `${projectId}::`;
  const result: MentionCandidate[] = [];
  for (const [key, persons] of Object.entries(personsByChart)) {
    if (!key.startsWith(prefix)) continue;
    const chartId = key.slice(prefix.length);
    const projectionByPerson = graphIndexByChart[key]?.projectionByPerson;
    for (const person of persons) {
      const gen = projectionByPerson?.get(person.id)?.generation;
      result.push({
        personId: person.id,
        chartId,
        name: person.displayName || '未命名',
        generation: typeof gen === 'number' ? gen + 1 : 1,
      });
    }
  }
  return result;
}

export const WordArticleEditor: React.FC<WordArticleEditorProps> = ({
  article,
  familyName,
  bookName,
  volumeNo,
  hallName,
  bookLayout,
  activeBook,
  projectBooks,
  activeBookId,
  switchableBooks,
  onSelectReferenceBook,
  defaultFitMode,
  startPageNo = 1,
  initialBanxinSide,
  toolbarTrailingSlot,
  readOnly = false,
}) => {
  const [currentPage, setCurrentPage] = useState<number>(1);

  const viewMode = useArticleStore((s) => s.viewMode);
  const setPrintHandler = useArticleStore((s) => s.setPrintHandler);
  const isPreview = readOnly || viewMode === 'preview';
  const [writingModeOverride, setWritingModeOverride] =
    useState<ArticleWritingModeOverride>(() =>
      extractArticleWritingModeOverride(article.contentJson),
    );
  const writingModeOverrideRef =
    useRef<ArticleWritingModeOverride>(writingModeOverride);
  writingModeOverrideRef.current = writingModeOverride;
  const inheritedWritingMode: ArticleWritingMode = resolveDefaultArticleDirection(
    bookLayout,
  );
  const writingMode: ArticleWritingMode = resolveArticleWritingDirection(
    bookLayout,
    writingModeOverride,
  );
  const [paginatedPageCount, setPaginatedPageCount] = useState(1);
  const [selectionTick, setSelectionTick] = useState(0);

  const editorRootRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [contextMenu, setContextMenu] = useState<ArticleContextMenuState | null>(null);
  const [imageLibraryOpen, setImageLibraryOpen] = useState(false);
  const [toolbarCollapsed, setToolbarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('yunpu:article-toolbar-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const handleToggleToolbarCollapsed = useCallback((collapsed: boolean) => {
    setToolbarCollapsed(collapsed);
    try {
      window.localStorage.setItem('yunpu:article-toolbar-collapsed', collapsed ? '1' : '0');
    } catch {
      // ignore storage errors in restricted environments
    }
  }, []);
  const hasPendingSaveRef = useRef(false);

  const activeProjectId = useProjectId();
  const activeProjectIdRef = useRef(activeProjectId ?? '');
  activeProjectIdRef.current = activeProjectId ?? '';
  const activeScopeKey = `${activeProjectId || ''}::${article.id}`;
  const activeScopeKeyRef = useRef(activeScopeKey);
  const activeArticleIdRef = useRef(article.id);
  const isSyncingContentRef = useRef(false);
  const isEditorComposingRef = useRef(false);
  const pendingUpdateAfterCompositionRef = useRef(false);
  const editorInstanceRef = useRef<ReturnType<typeof useEditor>>(null);

  const { personsByChart, graphIndexByChart } = useProjectLineageSnapshot(
    activeProjectId ?? '',
  );
  const {
    noteArticleEdit,
    flushArticleEdit,
    hasPendingArticleEdit,
  } = useArticleActions(activeProjectId ?? '');
  const noteArticleEditRef = useRef(noteArticleEdit);
  noteArticleEditRef.current = noteArticleEdit;
  const flushArticleEditRef = useRef(flushArticleEdit);
  flushArticleEditRef.current = flushArticleEdit;

  const mentionPeopleRef = useRef<MentionCandidate[]>([]);
  mentionPeopleRef.current = flattenMentionCandidates(
    activeProjectId,
    personsByChart,
    graphIndexByChart,
  );

  const baseSheetSpec = useMemo(
    () => resolveArticleSheetSpec(bookLayout),
    [bookLayout],
  );
  const sheetSpec = useMemo(() => {
    if (!initialBanxinSide) return baseSheetSpec;
    const defaultOddSide = resolveArticlePageBanxinSide(
      1,
      baseSheetSpec.bindingStyle,
    );
    if (initialBanxinSide === defaultOddSide) return baseSheetSpec;
    return {
      ...baseSheetSpec,
      oddExtraMarginLeft: baseSheetSpec.evenExtraMarginLeft,
      oddExtraMarginRight: baseSheetSpec.evenExtraMarginRight,
      evenExtraMarginLeft: baseSheetSpec.oddExtraMarginLeft,
      evenExtraMarginRight: baseSheetSpec.oddExtraMarginRight,
    };
  }, [baseSheetSpec, initialBanxinSide]);
  const sheetSpecKey = `${getArticleSheetSpecKey(sheetSpec)}|${initialBanxinSide ?? ''}`;
  const sheetSpecRef = useRef(sheetSpec);
  sheetSpecRef.current = sheetSpec;

  const docAuthor = article.author?.trim() || '';
  const bookEditor = activeBook?.editor?.trim() || '';
  const displayedAuthor =
    docAuthor && docAuthor !== bookEditor ? docAuthor : '';
  const isModernCenter = sheetSpec.layoutConfig.lineageStyle === 'modern_double';
  const injectedHeaderState = useMemo<ArticleInjectedHeaderState>(
    () => ({
      title: article.title,
      author: displayedAuthor,
      writingMode,
      isModernCenter,
      authorFontPx: ptToPx(PDF_TYPOGRAPHY_PT.article.author, EDITOR_CSS_PX_PER_MM),
    }),
    [article.title, displayedAuthor, writingMode, isModernCenter],
  );
  const injectedHeaderRef = useRef<ArticleInjectedHeaderState | null>(
    injectedHeaderState,
  );
  injectedHeaderRef.current = injectedHeaderState;

  const extensions = useMemo(() => {
    void sheetSpecKey;
    return createArticleExtensions({
      withFigureView: true,
      withPagination: true,
      sheetSpec: sheetSpecRef.current,
      getProjectId: () => activeProjectIdRef.current,
      getPeople: () => mentionPeopleRef.current,
      getInjectedHeader: () => injectedHeaderRef.current,
      mentionView: createPersonMentionView(() =>
        mentionPeopleRef.current.map((p) => ({
          id: p.personId,
          name: p.name,
        })),
      ),
    });
  }, [sheetSpecKey]);

  const initialEditorContent =
    editorInstanceRef.current &&
    !editorInstanceRef.current.isDestroyed &&
    activeScopeKeyRef.current === activeScopeKey
      ? editorInstanceRef.current.getJSON()
      : (article.contentJson ?? {
          type: 'doc',
          content: [{ type: 'paragraph' }],
        });

  const editor = useEditor(
    {
      extensions,
      content: initialEditorContent,
      editable: !isPreview,
      editorProps: {
        attributes: {
          class: 'article-word-prose min-h-[820px]',
        },
        transformPastedHTML: (html) => stripInlineTypographyStyles(html),
        handleDOMEvents: {
          compositionstart: () => {
            isEditorComposingRef.current = true;
            return false;
          },
          compositionend: () => {
            isEditorComposingRef.current = false;
            requestAnimationFrame(() => {
              const ed = editorInstanceRef.current;
              if (!ed || ed.isDestroyed) return;
              if (pendingUpdateAfterCompositionRef.current) {
                pendingUpdateAfterCompositionRef.current = false;
                if (!isSyncingContentRef.current) {
                  hasPendingSaveRef.current = true;
                  noteArticleEditRef.current(
                    activeArticleIdRef.current,
                    () => ed.getJSON(),
                    () => {
                      hasPendingSaveRef.current = false;
                    },
                  );
                }
              }
              setSelectionTick((tick) => tick + 1);
            });
            return false;
          },
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (isSyncingContentRef.current || readOnly) return;
        // 中文等 IME 输入法组合态期间暂缓触发自动保存与 React 状态更新，待 compositionend 统一落盘
        if (isEditorComposing(ed, isEditorComposingRef.current)) {
          pendingUpdateAfterCompositionRef.current = true;
          return;
        }
        hasPendingSaveRef.current = true;
        noteArticleEditRef.current(
          activeArticleIdRef.current,
          () => ed.getJSON(),
          () => {
            hasPendingSaveRef.current = false;
          },
        );
      },
      onSelectionUpdate: ({ editor: ed }) => {
        if (isEditorComposing(ed, isEditorComposingRef.current)) return;
        setSelectionTick((tick) => tick + 1);
      },
      onTransaction: ({ editor: ed }) => {
        if (isEditorComposing(ed, isEditorComposingRef.current)) return;
        setSelectionTick((tick) => tick + 1);
      },
    },
    [extensions],
  );
  editorInstanceRef.current = editor;

  // Switch document content cleanly when user switches article OR project
  useLayoutEffect(() => {
    if (!editor) return;
    if (activeScopeKeyRef.current !== activeScopeKey) {
      flushArticleEditRef.current();
      activeArticleIdRef.current = article.id;
      activeScopeKeyRef.current = activeScopeKey;
      isSyncingContentRef.current = true;
      const content = article.contentJson ?? {
        type: 'doc',
        content: [{ type: 'paragraph' }],
      };
      editor.commands.setContent(content, false);
      isSyncingContentRef.current = false;
      hasPendingSaveRef.current = false;
      setCurrentPage(1);
    }
  }, [activeScopeKey, article.id, article.contentJson, editor]);

  // Reload editor when store content changes externally (e.g. revision restore) without switching article
  useEffect(() => {
    if (!editor) return;
    if (activeScopeKeyRef.current !== activeScopeKey) return;
    if (!article.contentJson) return;

    const editorJson = persistableContentJson(editor.getJSON());
    if (
      !shouldSyncExternalArticleContent({
        hasPendingEdit: hasPendingArticleEdit(article.id),
        isComposing: isEditorComposing(editor, isEditorComposingRef.current),
        editorJson,
        externalJson: article.contentJson,
      })
    ) {
      return;
    }

    isSyncingContentRef.current = true;
    editor.commands.setContent(article.contentJson, false);
    isSyncingContentRef.current = false;
    hasPendingSaveRef.current = false;
  }, [activeScopeKey, article.contentJson, article.id, editor, hasPendingArticleEdit]);

  // Keep editable flag synced with preview mode
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!isPreview);
  }, [editor, isPreview]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (isEditorComposing(editor, isEditorComposingRef.current)) return;
    const tr = editor.state.tr.setMeta(
      ARTICLE_INJECTED_HEADER_REFRESH_META,
      Date.now(),
    );
    tr.setMeta('addToHistory', false);
    editor.view.dispatch(tr);
  }, [editor, injectedHeaderState]);

  useEffect(() => {
    if (!editor) return;
    if (isEditorComposing(editor, isEditorComposingRef.current)) return;
    const tr = editor.state.tr.setMeta('personMentionRefresh', Date.now());
    tr.setMeta('addToHistory', false);
    editor.view.dispatch(tr);
  }, [editor, personsByChart]);

  useEffect(() => {
    const onBeforeUnload = () => {
      if (hasPendingSaveRef.current) {
        flushArticleEditRef.current();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(() => {
    ensureArticleWebfontsLoaded();
  }, []);

  useEffect(() => {
    return () => {
      flushArticleEditRef.current();
    };
  }, []);

  const {
    bookName: resolvedBookName,
    volumeNo: resolvedVolumeNo,
    hallName: resolvedHallName,
  } = resolveBookHeaderMeta({ bookName, volumeNo, familyName, hallName });

  const [pdfExporting, setPdfExporting] = useState(false);

  const effectiveSliceBook = useMemo<BookRecord>(() => {
    if (activeBook) return activeBook;
    return buildSyntheticDefaultBook({
      projectId: activeProjectId || '',
      familyName,
      hallName,
      layoutOverride: bookLayout ?? undefined,
    });
  }, [activeBook, activeProjectId, familyName, hallName, bookLayout]);

  const buildArticleSlice = useCallback(
    (bookOverride?: BookRecord) => {
      const liveHtml = editor ? editor.getHTML() : undefined;
      return compileTypesetSlice({
        kind: 'article',
        projectId: activeProjectId || '',
        article,
        liveHtml,
        writingModeOverride: writingModeOverrideRef.current,
        book: bookOverride ?? effectiveSliceBook,
        resolvedHall: resolvedHallName,
      });
    },
    [activeProjectId, article, editor, effectiveSliceBook, resolvedHallName],
  );

  const handleOpenSlicePreview = useCallback(() => {
    flushArticleEditRef.current();
    const liveHtml = editor ? editor.getHTML() : undefined;
    const slice = buildArticleSlice();
    openTypesetSliceInNewTab({
      slice,
      availableBooks: projectBooks,
      selectedBookId: activeBookId ?? effectiveSliceBook.id,
      recompileInput: {
        kind: 'article',
        projectId: activeProjectId || '',
        article,
        liveHtml,
        writingModeOverride: writingModeOverrideRef.current,
        resolvedHall: resolvedHallName,
      },
    });
  }, [
    editor,
    buildArticleSlice,
    projectBooks,
    activeBookId,
    effectiveSliceBook.id,
    activeProjectId,
    article,
    resolvedHallName,
  ]);

  const handlePrint = useCallback(async () => {
    if (pdfExporting) return;
    flushArticleEditRef.current();
    setPdfExporting(true);
    try {
      const slice = buildArticleSlice();
      const result = await downloadTypesetSlicePdf(slice, { mode: 'proof' });
      toast.success(`已导出谱文 PDF（共 ${result.pageCount} 页）`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        toast.error(
          `PDF 导出失败：${err instanceof Error ? err.message : '未知错误'}`,
        );
      }
    } finally {
      setPdfExporting(false);
    }
  }, [pdfExporting, buildArticleSlice]);

  // Register print action in AppHeader (same row as 编辑 / 预览)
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
      flushArticleEditRef.current();
    }
  }, [isPreview]);

  useEffect(() => {
    const nextOverride = extractArticleWritingModeOverride(article.contentJson);
    setWritingModeOverride(nextOverride);
  }, [
    article.id,
    article.contentJson?.attrs?.writingMode,
    article.contentJson?.attrs?.writingModeOverride,
  ]);

  useWordPaginationSync({
    editor,
    articleId: article.id,
    writingMode,
    setPaginatedPageCount,
    setCurrentPage,
    sheetSpec,
  });

  const {
    zoomPercent,
    zoom,
    fitMode,
    fallbackFullscreen,
    effectiveFullscreen,
    handleToggleFullscreen,
    handleChangeZoomPercent,
    handleSelectFitMode,
    handleCanvasScroll,
  } = useWordArticleViewport({
    editorRootRef,
    scrollContainerRef,
    paginatedPageCount,
    setCurrentPage,
    sheetSpec,
    defaultFitMode,
  });

  const liveWordCount = useMemo(() => {
    void selectionTick;
    if (editor) {
      return extractArticleMetrics(editor.getJSON()).wordCount;
    }
    return article.wordCount;
  }, [editor, article.wordCount, selectionTick]);

  const handleChangeWritingModeOverride = useCallback(
    (nextOverride: ArticleWritingModeOverride) => {
      if (nextOverride === writingModeOverrideRef.current) return;
      setWritingModeOverride(nextOverride);
      writingModeOverrideRef.current = nextOverride;
      if (editor && !editor.isDestroyed) {
        editor.commands.setWritingModeOverride(nextOverride);
      }
    },
    [editor],
  );

  const handleConvertScript = useCallback(
    (target: ChineseScriptTarget) => {
      if (!editor || isPreview) return;
      convertEditorChineseScript(editor, target);
    },
    [editor, isPreview],
  );

  const handleInsertLibraryAssets = useCallback(
    (selectedAssets: MediaAssetDto[]) => {
      if (!activeProjectId || !editor || isPreview || selectedAssets.length === 0) {
        return;
      }
      const imageNodes = selectedAssets.map((asset) => {
        const fileName = extractAssetFileName(asset.objectKey);
        const label = asset.title || fileName;
        return {
          type: 'imagePlus',
          attrs: {
            assetId: fileName,
            src: articleAssetUrl(activeProjectId, fileName),
            alt: label,
            caption: '',
            width: '60%',
            alignment: 'center',
          },
        };
      });
      // Append a trailing paragraph when inserting near the end of the doc so
      // `.image-plus-wrapper` is never a bare lastElementOfEditor node (ADR-0133).
      const atDocEnd = editor.state.selection.to >= editor.state.doc.content.size - 2;
      const nodesToInsert = atDocEnd
        ? [...imageNodes, { type: 'paragraph' }]
        : imageNodes;
      editor.chain().focus().insertContent(nodesToInsert).run();
    },
    [activeProjectId, editor, isPreview],
  );

  return (
    <div
      ref={editorRootRef}
      className={
        fallbackFullscreen
          ? 'fixed inset-0 z-50 flex flex-col overflow-hidden bg-background'
          : 'flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-background'
      }
      data-testid="word-article-editor"
    >
{/* Top Word Formatting Toolbar (Edit mode only, collapsible for distraction-free writing) */}
      {!readOnly && !toolbarCollapsed && (
      <WordToolbar
        editor={editor}
        isPreview={isPreview}
        defaultLineHeight={resolveBookProseTypography(sheetSpec?.layoutConfig).lineHeight}
        writingModeOverride={writingModeOverride}
        inheritedWritingMode={inheritedWritingMode}
        onChangeWritingModeOverride={handleChangeWritingModeOverride}
        onConvertScript={handleConvertScript}
        onOpenImageLibrary={() => setImageLibraryOpen(true)}
        onPreviewTypeset={handleOpenSlicePreview}
        onPrint={handlePrint}
        toolbarTrailingSlot={toolbarTrailingSlot}
        onCollapseToolbar={() => handleToggleToolbarCollapsed(true)}
        pdfExporting={pdfExporting}
      />
      )}

      {/* Unified True-WYSIWYG Paginated Canvas (Edit === Preview === Print PDF) */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {!readOnly && !isPreview && toolbarCollapsed && (
          <div className="absolute top-2.5 right-4 z-20 flex items-center gap-1.5 select-none">
            {toolbarTrailingSlot}
            <button
              type="button"
              data-no-print="true"
              data-testid="word-toolbar-expand-btn"
              title="展开工具栏"
              aria-label="展开工具栏"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleToolbarCollapsed(false)}
              className="h-7 px-2.5 rounded-full border border-border/90 bg-card/90 backdrop-blur-sm text-foreground/85 hover:text-foreground hover:bg-card shadow-sm flex items-center gap-1 text-[12px] font-medium transition-colors cursor-pointer"
            >
              <ChevronDown size={14} />
              <span>展开工具栏</span>
            </button>
          </div>
        )}
        <WordEditorStage
          editor={editor}
          scrollContainerRef={scrollContainerRef}
          stageRef={stageRef}
          zoom={zoom}
          writingMode={writingMode}
          paginatedPageCount={paginatedPageCount}
          isPreview={isPreview}
          readOnly={readOnly}
          bookName={resolvedBookName}
          volumeNo={resolvedVolumeNo}
          hallName={resolvedHallName}
          articleTitle={article.title}
          sheetSpec={sheetSpec}
          startPageNo={startPageNo}
          initialBanxinSide={initialBanxinSide}
          contextMenu={contextMenu}
          onDismissContextMenu={() => setContextMenu(null)}
          onOpenContextMenu={setContextMenu}
          onCanvasScroll={handleCanvasScroll}
        />
      </div>

      {/* Word / WPS-Style Bottom Status & Zoom Bar */}
      <ArticleStatusBar
        currentPage={currentPage}
        pageCount={paginatedPageCount}
        wordCount={liveWordCount}
        zoomPercent={zoomPercent}
        fitMode={fitMode}
        isFullscreen={effectiveFullscreen}
        layoutBadge={{
          bookName: resolvedBookName,
          paperSizeLabel:
            PAPER_SIZE_SHORT_LABELS[sheetSpec.paperSize] ?? sheetSpec.paperSize,
          paperWidthMm: sheetSpec.paperWidthMm,
          paperHeightMm: sheetSpec.paperHeightMm,
          bindingLabel:
            BINDING_LABELS[sheetSpec.bindingStyle] ?? sheetSpec.bindingStyle,
          marginsMm: sheetSpec.marginsMm,
          activeBookId,
          switchableBooks,
          onSelectBook: onSelectReferenceBook,
        }}
        onChangeZoomPercent={handleChangeZoomPercent}
        onSelectFitMode={handleSelectFitMode}
        onToggleFullscreen={() => void handleToggleFullscreen()}
      />

{!readOnly && (<>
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
      </>)}

    </div>
  );
};