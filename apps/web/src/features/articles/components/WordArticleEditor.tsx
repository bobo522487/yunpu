import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import '../styles/puwen-prose.css';
import { ArticleUtilityRail } from './ArticleUtilityRail';
import { ArticleStatusBar } from './ArticleStatusBar';
import type { MediaAssetDto } from '@yunpu/shared';
import { ArticleBubbleMenu } from './ArticleBubbleMenu';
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
import type { ArticleDocument } from '../types';
import {
  createArticleExtensions,
  PAGINATED_SHEET_SPEC,
} from '../extensions/createArticleExtensions';
import { BanxinPageOverlay } from './BanxinPageOverlay';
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
import {
  computeVerticalStackedPageCount,
  computeVerticalStageHeight,
  VERTICAL_PAGE_STRIDE,
  VERTICAL_PAGE_TOP_INSET,
} from '../domain/articleVerticalLayout';
import { printPaginatedStageVector } from '../domain/articlePdfExport';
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
  hallName,
  readOnly = false,
}) => {
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [fitMode, setFitMode] = useState<ZoomFitMode>('custom');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState<boolean>(false);
  const zoom = zoomPercent / 100;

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

  const extensions = useMemo(
    () =>
      createArticleExtensions({
        withFigureView: true,
        withPagination: true,
        getProjectId: () => activeProjectIdRef.current,
        getPeople: () => mentionPeopleRef.current,
        mentionView: createPersonMentionView(() =>
          mentionPeopleRef.current.map((p) => ({
            id: p.personId,
            name: p.name,
          })),
        ),
      }),
    [],
  );

  const editor = useEditor(
    {
      extensions,
      content: article.contentJson ?? {
        type: 'doc',
        content: [{ type: 'paragraph' }],
      },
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
      });
      return;
    }
    window.print();
  }, [article.title, paginatedPageCount]);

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

  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const isVert = writingMode === 'vertical';
    editor.view.dom.classList.toggle('is-vertical', isVert);
    // In vertical mode, CSS Multi-column along the vertical-rl inline axis handles
    // native top-to-bottom A4 pagination; disable PaginationPlus float spacers so
    // they do not conflict with vertical-rl columns (ADR-0067 rev3).
    const cmds = editor.commands as unknown as {
      enablePagination?: () => boolean;
      disablePagination?: () => boolean;
    };
    if (isVert) {
      cmds.disablePagination?.();
    } else {
      cmds.enablePagination?.();
    }
  }, [editor, writingMode]);

  // Sync live top-to-bottom page count (PaginationPlus in horizontal, multi-column scrollHeight in vertical)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const root = editor.view.dom;

    if (writingMode === 'vertical') {
      let rafId = 0;
      const syncVertical = () => {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          if (editor.isDestroyed) return;
          const count = computeVerticalStackedPageCount(root.scrollHeight);
          setPaginatedPageCount(count);
          setCurrentPage((prev) => Math.min(prev, count));
        });
      };
      syncVertical();
      const mutationObserver = new MutationObserver(syncVertical);
      mutationObserver.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      const resizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(syncVertical)
          : null;
      resizeObserver?.observe(root);
      editor.on('update', syncVertical);
      return () => {
        cancelAnimationFrame(rafId);
        mutationObserver.disconnect();
        resizeObserver?.disconnect();
        editor.off('update', syncVertical);
      };
    }

    let rafId = 0;
    let lastObservedHeight = 0;
    let refreshCount = 0;
    const triggerPaginationReflow = () => {
      if (editor.isDestroyed || isEditorComposingRef.current) return;
      const tr = editor.state.tr.setMeta('paginationSync', Date.now());
      tr.setMeta('addToHistory', false);
      editor.view.dispatch(tr);
    };
    const syncHorizontal = () => {
      const count = Math.max(1, root.querySelectorAll('.rm-page-break').length);
      setPaginatedPageCount(count);
      setCurrentPage((prev) => Math.min(prev, count));
    };
    const scheduleHeightCheck = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        syncHorizontal();
        const nextHeight = Math.round(root.scrollHeight);
        if (nextHeight !== lastObservedHeight && refreshCount < 12) {
          lastObservedHeight = nextHeight;
          refreshCount += 1;
          triggerPaginationReflow();
        }
      });
    };
    syncHorizontal();
    // Kick an initial post-layout reflow for long articles after setContent / mount
    scheduleHeightCheck();
    const observer = new MutationObserver(syncHorizontal);
    observer.observe(root, { childList: true, subtree: true });
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            refreshCount = 0;
            scheduleHeightCheck();
          })
        : null;
    resizeObserver?.observe(root);
    const onMediaLoad = (event: Event) => {
      if ((event.target as HTMLElement | null)?.tagName === 'IMG') {
        refreshCount = 0;
        scheduleHeightCheck();
      }
    };
    root.addEventListener('load', onMediaLoad, true);
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        refreshCount = 0;
        scheduleHeightCheck();
      });
    }
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      resizeObserver?.disconnect();
      root.removeEventListener('load', onMediaLoad, true);
    };
  }, [editor, article.id, writingMode]);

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
    setCurrentPage(
      computeCurrentPageFromScroll(el.scrollTop, zoomPercent, paginatedPageCount),
    );
  }, [zoomPercent, paginatedPageCount]);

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
      {!readOnly && (
      <WordToolbar
        editor={editor}
        isPreview={isPreview}
        writingMode={writingMode}
        onChangeWritingMode={handleChangeWritingMode}
        onConvertScript={handleConvertScript}
        onOpenImageLibrary={() => setImageLibraryOpen(true)}
        onPrint={handlePrint}
      />
      )}

      {/* Unified True-WYSIWYG Paginated Canvas (Edit === Preview === Print PDF) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div
          ref={scrollContainerRef}
          onScroll={handleCanvasScroll}
          className="flex-1 min-h-0 min-w-0 overflow-auto bg-[var(--surface-subtle)] py-7 px-4 sm:px-8 flex flex-col"
        >
          {/* Unified Top-to-Bottom Paginated Book Sheets (720x1020px per page, both horizontal & vertical) */}
          <div
            style={{
              width: `${Math.round(PAGINATED_SHEET_SPEC.pageWidth * zoom)}px`,
              maxWidth: '100%',
            }}
            className="mx-auto transition-[width] duration-150 shrink-0"
          >
            <div
              ref={stageRef}
              data-article-paper="true"
              data-writing-mode={writingMode}
              style={{
                ...(zoom !== 1 ? { zoom } : {}),
                width: `${PAGINATED_SHEET_SPEC.pageWidth}px`,
                ...(writingMode === 'vertical'
                  ? { minHeight: `${computeVerticalStageHeight(paginatedPageCount)}px` }
                  : {}),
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
              onContextMenu={readOnly ? undefined : (e) => {
                e.preventDefault();
                setContextMenu({ x: e.clientX, y: e.clientY });
              }}
            >
              {writingMode === 'vertical' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 z-0 select-none"
                  style={{ width: `${PAGINATED_SHEET_SPEC.pageWidth}px` }}
                >
                  {Array.from({ length: paginatedPageCount }, (_, idx) => (
                    <div
                      key={idx + 1}
                      data-vertical-sheet={idx + 1}
                      style={{
                        position: 'absolute',
                        top: `${idx * VERTICAL_PAGE_STRIDE}px`,
                        left: 0,
                        width: `${PAGINATED_SHEET_SPEC.pageWidth}px`,
                        height: `${PAGINATED_SHEET_SPEC.pageHeight}px`,
                      }}
                      className="bg-white dark:bg-card border border-[var(--border)] box-border"
                    />
                  ))}
                </div>
              )}
              <BanxinPageOverlay
                pageCount={paginatedPageCount}
                bookName={resolvedBookName}
                volumeNo="卷一"
                articleTitle={article.title || '未命名谱文'}
                hallName={resolvedHallName}
              />
              {!readOnly && <ArticleBubbleMenu editor={editor} isPreview={isPreview} />}
              <div
                className="relative z-10"
                style={
                  writingMode === 'vertical'
                    ? {
                        paddingTop: `${VERTICAL_PAGE_TOP_INSET}px`,
                        paddingLeft: `${PAGINATED_SHEET_SPEC.marginLeft}px`,
                        paddingRight: `${PAGINATED_SHEET_SPEC.marginRight}px`,
                      }
                    : undefined
                }
              >
                <EditorContent editor={editor} />
              </div>
            </div>
          </div>
        </div>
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