import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useEditor } from '@tiptap/react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import '../styles/puwen-prose.css';
import { ArticleUtilityRail } from './ArticleUtilityRail';
import {
  BINDING_LABELS,
  PAPER_SIZE_SHORT_LABELS,
} from '../../books/bookFormat';
import { ArticleStatusBar } from './ArticleStatusBar';
import type { MediaAssetDto } from '@yunpu/shared';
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
import type { BookRecord } from '../../books/types';
import {
  buildSyntheticDefaultBook,
  compileTypesetSlice,
  downloadTypesetSlicePdf,
} from '../../books/domain/typesetSliceCompiler';
import { useNavigate } from '@tanstack/react-router';
import { useTypesetSlicePreviewStore } from '../../../store/useTypesetSlicePreviewStore';
import type { BookLayoutConfig } from '../../books/types';
import {
  getArticleSheetSpecKey,
  resolveArticleSheetSpec,
} from '../domain/articleBookLayout';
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
  readOnly = false,
}) => {
  const [currentPage, setCurrentPage] = useState<number>(1);

  const viewMode = useArticleStore((s) => s.viewMode);
  const setPrintHandler = useArticleStore((s) => s.setPrintHandler);
  const isPreview = readOnly || viewMode === 'preview';
  const [writingMode, setWritingMode] = useState<ArticleWritingMode>(() =>
    article.contentJson?.attrs?.writingMode === 'vertical'
      ? 'vertical'
      : 'horizontal',
  );
  const writingModeRef = useRef<ArticleWritingMode>(writingMode);
  writingModeRef.current = writingMode;
  const [paginatedPageCount, setPaginatedPageCount] = useState(1);
  const [selectionTick, setSelectionTick] = useState(0);

  const editorRootRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [wordIoError, setWordIoError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ArticleContextMenuState | null>(null);
  const [imageLibraryOpen, setImageLibraryOpen] = useState(false);
  const [pendingTemplateApply, setPendingTemplateApply] = useState<{
    name: string;
    html: string;
  } | null>(null);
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

  const sheetSpec = useMemo(
    () => resolveArticleSheetSpec(bookLayout),
    [bookLayout],
  );
  const sheetSpecKey = getArticleSheetSpecKey(sheetSpec);
  const sheetSpecRef = useRef(sheetSpec);
  sheetSpecRef.current = sheetSpec;

  const extensions = useMemo(() => {
    void sheetSpecKey;
    return createArticleExtensions({
      withFigureView: true,
      withPagination: true,
      sheetSpec: sheetSpecRef.current,
      getProjectId: () => activeProjectIdRef.current,
      getPeople: () => mentionPeopleRef.current,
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

  const resolvedBookName =
    bookName?.trim() ||
    (familyName
      ? familyName.endsWith('谱')
        ? familyName
        : `${familyName}族谱`
      : '家族族谱');
  const resolvedVolumeNo = volumeNo?.trim() || '卷一';
  const resolvedHallName = hallName || '家族堂号';

  const navigate = useNavigate();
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
        book: bookOverride ?? effectiveSliceBook,
        resolvedHall: resolvedHallName,
      });
    },
    [activeProjectId, article, editor, effectiveSliceBook, resolvedHallName],
  );

  const handleOpenSlicePreview = useCallback(() => {
    flushArticleEditRef.current();
    const slice = buildArticleSlice();
    useTypesetSlicePreviewStore.getState().openSlice({
      slice,
      returnTo: '/articles',
      availableBooks: projectBooks,
      selectedBookId: activeBookId ?? effectiveSliceBook.id,
      onSelectBook: projectBooks && projectBooks.length > 0
        ? (bookId: string) => {
            onSelectReferenceBook?.(bookId);
            const nextBook = projectBooks.find((b) => b.id === bookId);
            return nextBook ? buildArticleSlice(nextBook) : null;
          }
        : undefined,
    });
    void navigate({ to: '/book-reader/slice' });
  }, [
    buildArticleSlice,
    projectBooks,
    activeBookId,
    effectiveSliceBook.id,
    onSelectReferenceBook,
    navigate,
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
    const nextMode: ArticleWritingMode =
      article.contentJson?.attrs?.writingMode === 'vertical'
        ? 'vertical'
        : 'horizontal';
    setWritingMode(nextMode);
  }, [article.id, article.contentJson?.attrs?.writingMode]);

  useWordPaginationSync({
    editor,
    articleId: article.id,
    writingMode,
    isEditorComposingRef,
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
  });

  const liveWordCount = useMemo(() => {
    void selectionTick;
    if (editor) {
      return extractArticleMetrics(editor.getJSON()).wordCount;
    }
    return article.wordCount;
  }, [editor, article.wordCount, selectionTick]);

  const handleChangeWritingMode = useCallback(
    (nextMode: ArticleWritingMode) => {
      if (nextMode === writingModeRef.current) return;
      setWritingMode(nextMode);
      writingModeRef.current = nextMode;
      if (editor && !editor.isDestroyed) {
        editor.commands.setWritingMode(nextMode);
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

  const handleApplyTemplateHtml = useCallback(
    (templateName: string, html: string) => {
      if (!editor || isPreview) return;
      const plainText = editor.getText().trim();
      if (plainText.length > 0) {
        setPendingTemplateApply({ name: templateName, html });
        return;
      }
      editor.commands.setContent(html, true);
      setWordIoError(null);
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

  const seedContext = useMemo(
    () => ({
      familyName,
      hallName,
    }),
    [familyName, hallName],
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
{/* Top Word Formatting Toolbar (Edit mode only) */}
      {!readOnly && (
      <WordToolbar
        editor={editor}
        isPreview={isPreview}
        writingMode={writingMode}
        onChangeWritingMode={handleChangeWritingMode}
        onConvertScript={handleConvertScript}
        onOpenImageLibrary={() => setImageLibraryOpen(true)}
        onPreviewTypeset={handleOpenSlicePreview}
        onPrint={handlePrint}
        pdfExporting={pdfExporting}
      />
      )}



      {/* Unified True-WYSIWYG Paginated Canvas (Edit === Preview === Print PDF) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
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
          contextMenu={contextMenu}
          onDismissContextMenu={() => setContextMenu(null)}
          onOpenContextMenu={setContextMenu}
          onCanvasScroll={handleCanvasScroll}
        />
{!readOnly && (
        <ArticleUtilityRail
          isPreview={isPreview}
          seedContext={seedContext}
          onApplyTemplateHtml={handleApplyTemplateHtml}
          getCurrentHtml={() => editor?.getHTML() ?? ''}
          currentArticleTitle={article.title}
        />
        )}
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
        errorMessage={wordIoError}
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

      <ConfirmDialog
        open={Boolean(pendingTemplateApply)}
        onOpenChange={(open) => {
          if (!open) setPendingTemplateApply(null);
        }}
        title="套用谱文模板"
        desc={`当前谱文已有内容，确定套用「${pendingTemplateApply?.name ?? ''}」模板并替换现有正文吗？`}
        cancelBtnText="取消"
        confirmText="确定套用"
        handleConfirm={() => {
          if (pendingTemplateApply && editor && !isPreview) {
            editor.commands.setContent(pendingTemplateApply.html, true);
            setWordIoError(null);
          }
          setPendingTemplateApply(null);
        }}
      />
    </div>
  );
};