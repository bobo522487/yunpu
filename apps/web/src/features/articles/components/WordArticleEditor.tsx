import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import '../styles/puwen-prose.css';
import { ArticleUtilityRail } from './ArticleUtilityRail';
import { ArticleStatusBar } from './ArticleStatusBar';
import type { MediaAssetDto } from '@yunpu/shared';
import { ArticleBubbleMenu } from './ArticleBubbleMenu';
import {
  ArticleImageLibraryModal,
  extractAssetFileName,
} from './ArticleImageLibraryModal';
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
import type { ArticleDocument } from '../types';
import {
  createArticleExtensions,
  PAGINATED_SHEET_SPEC,
} from '../extensions/createArticleExtensions';
import { BanxinPageOverlay } from './BanxinPageOverlay';
import { createPersonMentionView } from './PersonMentionView';
import type { MentionCandidate } from '../domain/personMention';
import { useProjectId } from '../../../hooks/useProjectId';
import { useArticleStore } from '../../../store/useArticleStore';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { articleAssetUrl } from '../api';
import { useArticleActions } from '../queries';
import { extractArticleMetrics, persistableContentJson } from '../domain/articleContentCodec';
import { printPaginatedStageVector } from '../domain/articlePdfExport';
import {
  computeCurrentVerticalPageFromScroll,
  computeVerticalPageCount,
  computeVerticalStageWidth,
  measureVerticalContentSpan,
} from '../domain/articleVerticalLayout';
import {
  clampZoomPercent,
  computeCurrentPageFromScroll,
  computeFitZoomPercent,
  type ZoomFitMode,
} from '../domain/articleZoom';
import {
  isEditorComposing,
  shouldSyncExternalArticleContent,
} from '../domain/imeGuard';

interface WordArticleEditorProps {
  article: ArticleDocument;
  familyName?: string;
  hallName?: string;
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
  hallName,
}) => {
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [fitMode, setFitMode] = useState<ZoomFitMode>('custom');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState<boolean>(false);
  const zoom = zoomPercent / 100;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const viewMode = useArticleStore((s) => s.viewMode);
  const setPrintHandler = useArticleStore((s) => s.setPrintHandler);
  const isPreview = viewMode === 'preview';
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
  const latestDocJsonRef = useRef<JSONContent | undefined>(article.contentJson);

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

  const extensions = useMemo(
    () =>
      createArticleExtensions({
        withFigureView: true,
        withPagination: writingMode === 'horizontal',
        getProjectId: () => activeProjectIdRef.current,
        getPeople: () => mentionPeopleRef.current,
        mentionView: createPersonMentionView(() =>
          mentionPeopleRef.current.map((p) => ({
            id: p.personId,
            name: p.name,
          })),
        ),
      }),
    [writingMode],
  );

  const editor = useEditor(
    {
      extensions,
      content: latestDocJsonRef.current ?? article.contentJson ?? {
        type: 'doc',
        content: [{ type: 'paragraph' }],
      },
      editable: !isPreview,
      editorProps: {
        attributes: {
          class: 'article-word-prose min-h-[820px]',
        },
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
        if (isSyncingContentRef.current) return;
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
      latestDocJsonRef.current = content;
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
    return () => {
      flushArticleEditRef.current();
    };
  }, []);

  const resolvedBookName = familyName
    ? familyName.endsWith('谱')
      ? familyName
      : `${familyName}族谱`
    : '家族族谱';
  const resolvedHallName = hallName || '家族堂号';

  const handlePrint = useCallback(() => {
    flushArticleEditRef.current();
    if (stageRef.current) {
      printPaginatedStageVector({
        stageEl: stageRef.current,
        pageCount: paginatedPageCount,
        title: article.title,
        writingMode,
      });
      return;
    }
    window.print();
  }, [article.title, paginatedPageCount, writingMode]);

  // Register print action in AppHeader (same row as 编辑 / 预览)
  useEffect(() => {
    setPrintHandler(handlePrint);
    return () => setPrintHandler(null);
  }, [handlePrint, setPrintHandler]);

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
  }, [article.id]);

  useLayoutEffect(() => {
    if (!editor) return;
    editor.view.dom.classList.toggle('is-vertical', writingMode === 'vertical');
  }, [editor, writingMode]);

  // Sync live page count (horizontal: tiptap-pagination-plus; vertical: scrollWidth / 582px)
  useEffect(() => {
    if (!editor) return;
    const root = editor.view.dom;
    const syncCount = () => {
      if (writingMode === 'vertical') {
        const contentSpan = measureVerticalContentSpan(root, zoomRef.current);
        const count = computeVerticalPageCount(contentSpan);
        setPaginatedPageCount(count);
        setCurrentPage((prev) => Math.min(prev, count));
        return;
      }
      const count = Math.max(1, root.querySelectorAll('.rm-page-break').length);
      setPaginatedPageCount(count);
      setCurrentPage((prev) => Math.min(prev, count));
    };
    syncCount();
    const mutationObserver = new MutationObserver(syncCount);
    mutationObserver.observe(root, { childList: true, subtree: true, characterData: true });
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCount) : null;
    resizeObserver?.observe(root);
    return () => {
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, [editor, article.id, writingMode]);

  // In vertical mode, scroll to the rightmost edge on entry so Page 1 (top-right) is immediately visible
  useEffect(() => {
    if (writingMode !== 'vertical') return;
    const el = scrollContainerRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollLeft = el.scrollWidth;
    });
  }, [writingMode, article.id]);

  // Keep fitMode synced when viewport resizes
  const recomputeFitZoom = useCallback(
    (mode: Exclude<ZoomFitMode, 'custom'>) => {
      const el = scrollContainerRef.current;
      if (!el) return;
      const next = computeFitZoomPercent(mode, {
        width: el.clientWidth,
        height: el.clientHeight,
      });
      setZoomPercent(next);
    },
    [],
  );

  useEffect(() => {
    if (fitMode === 'custom') return;
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      recomputeFitZoom(fitMode);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitMode, recomputeFitZoom]);

  // Sync browser native fullscreen state
  useEffect(() => {
    const onFullscreenChange = () => {
      const active = document.fullscreenElement === editorRootRef.current;
      setIsFullscreen(active);
      if (active) setFallbackFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  // ESC exits fallback fullscreen
  useEffect(() => {
    if (!fallbackFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFallbackFullscreen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [fallbackFullscreen]);

  const handleToggleFullscreen = useCallback(async () => {
    const root = editorRootRef.current;
    if (!root) return;

    if (document.fullscreenElement === root) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsFullscreen(false);
      }
      return;
    }

    if (fallbackFullscreen) {
      setFallbackFullscreen(false);
      return;
    }

    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen();
        return;
      } catch {
        // Fall through to viewport fixed-inset fullscreen
      }
    }
    setFallbackFullscreen(true);
  }, [fallbackFullscreen]);

  const handleChangeZoomPercent = useCallback((nextPercent: number) => {
    setFitMode('custom');
    setZoomPercent(clampZoomPercent(nextPercent));
  }, []);

  const handleSelectFitMode = useCallback(
    (mode: Exclude<ZoomFitMode, 'custom'>) => {
      setFitMode(mode);
      recomputeFitZoom(mode);
    },
    [recomputeFitZoom],
  );

  const handleCanvasScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (writingMode === 'vertical') {
      setCurrentPage(
        computeCurrentVerticalPageFromScroll({
          scrollLeft: el.scrollLeft,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          zoomPercent,
          pageCount: paginatedPageCount,
        }),
      );
      return;
    }
    setCurrentPage(
      computeCurrentPageFromScroll(el.scrollTop, zoomPercent, paginatedPageCount),
    );
  }, [writingMode, zoomPercent, paginatedPageCount]);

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
      if (editor && !editor.isDestroyed) {
        editor.commands.setWritingMode(nextMode);
        latestDocJsonRef.current = editor.getJSON();
      }
      setWritingMode(nextMode);
      writingModeRef.current = nextMode;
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
      const nodes = selectedAssets.map((asset) => {
        const fileName = extractAssetFileName(asset.objectKey);
        const label = asset.title || fileName;
        return {
          type: 'imagePlus',
          attrs: {
            assetId: fileName,
            src: articleAssetUrl(activeProjectId, fileName),
            alt: label,
            caption: label,
            width: '80%',
            alignment: 'center',
          },
        };
      });
      editor.chain().focus().insertContent(nodes).run();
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

  const effectiveFullscreen = isFullscreen || fallbackFullscreen;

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
      <WordToolbar
        editor={editor}
        isPreview={isPreview}
        writingMode={writingMode}
        onChangeWritingMode={handleChangeWritingMode}
        onConvertScript={handleConvertScript}
        onOpenImageLibrary={() => setImageLibraryOpen(true)}
      />

      {/* Unified True-WYSIWYG Paginated Canvas (Edit === Preview === Print PDF) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div
          ref={scrollContainerRef}
          onScroll={handleCanvasScroll}
          className="flex-1 min-h-0 min-w-0 overflow-auto bg-[var(--surface-subtle)] py-7 px-4 sm:px-8 flex flex-col"
        >
          {/* Paginated Book Sheet Stage: horizontal PaginationPlus OR vertical-rl ancient scroll */}
          {(() => {
            const stageWidth =
              writingMode === 'vertical'
                ? computeVerticalStageWidth(paginatedPageCount)
                : PAGINATED_SHEET_SPEC.pageWidth;
            return (
              <div
                style={{
                  width: `${Math.round(stageWidth * zoom)}px`,
                  maxWidth: writingMode === 'vertical' ? 'none' : '100%',
                }}
                className="mx-auto transition-[width] duration-150 shrink-0"
              >
                <div
                  ref={stageRef}
                  data-article-paper="true"
                  data-writing-mode={writingMode}
                  style={{
                    ...(zoom !== 1 ? { zoom } : {}),
                    width: `${stageWidth}px`,
                  }}
                  className={`puwen-paginated-stage relative mx-auto ${
                    isPreview ? 'cursor-default' : 'cursor-text'
                  }`}
                  onClick={() => {
                    if (contextMenu) setContextMenu(null);
                    if (!isPreview && editor && !editor.isFocused) {
                      editor.commands.focus();
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ x: e.clientX, y: e.clientY });
                  }}
                >
                  <BanxinPageOverlay
                    pageCount={paginatedPageCount}
                    bookName={resolvedBookName}
                    volumeNo="卷一"
                    articleTitle={article.title || '未命名谱文'}
                    hallName={resolvedHallName}
                    writingMode={writingMode}
                  />
                  <ArticleBubbleMenu editor={editor} isPreview={isPreview} />
                  <EditorContent editor={editor} />
                </div>
              </div>
            );
          })()}
        </div>
        <ArticleUtilityRail
          isPreview={isPreview}
          seedContext={seedContext}
          onApplyTemplateHtml={handleApplyTemplateHtml}
          getCurrentHtml={() => editor?.getHTML() ?? ''}
          currentArticleTitle={article.title}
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
        errorMessage={wordIoError}
        onChangeZoomPercent={handleChangeZoomPercent}
        onSelectFitMode={handleSelectFitMode}
        onToggleFullscreen={() => void handleToggleFullscreen()}
      />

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