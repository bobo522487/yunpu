import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useEditor } from '@tiptap/react';
import {
  BookOpen,
  Check,
  FileText,
  Loader2,
  Minus,
  PanelTop,
  Plus,
  ScrollText,
} from 'lucide-react';
import '../../articles/styles/puwen-prose.css';
import {
  extractArticleWritingModeOverride,
  resolveBookProseTypography,
  resolveDefaultArticleDirection,
  type ArticleWritingModeOverride,
  type MediaAssetDto,
} from '@yunpu/shared';
import type { BanxinSide } from '@/lib/banxinTypography';
import type { ArticleDocument } from '../../articles/types';
import type { ArticleWritingMode } from '../../articles/extensions/ArticleDocument';
import { createArticleExtensions } from '../../articles/extensions/createArticleExtensions';
import {
  getArticleSheetSpecKey,
  resolveArticleSheetSpec,
} from '../../articles/domain/articleBookLayout';
import {
  ensureArticleWebfontsLoaded,
  stripInlineTypographyStyles,
} from '../../articles/domain/articleFormatting';
import { extractAssetFileName } from '../../articles/domain/articleAssetUtils';
import {
  convertEditorChineseScript,
  type ChineseScriptTarget,
} from '../../articles/domain/chineseScript';
import {
  isEditorComposing,
  shouldSyncExternalArticleContent,
} from '../../articles/domain/imeGuard';
import { persistableContentJson } from '../../articles/domain/articleContentCodec';
import type { MentionCandidate } from '../../articles/domain/personMention';
import { createPersonMentionView } from '../../articles/components/personMentionViewRegistry';
import { WordEditorStage } from '../../articles/components/WordEditorStage';
import { FlowArticleStage } from '../../articles/components/FlowArticleStage';
import { WordToolbar } from '../../articles/components/WordToolbar';
import {
  ArticleContextMenu,
  type ArticleContextMenuState,
} from '../../articles/components/ArticleContextMenu';
import { ArticleImageLibraryModal } from '../../articles/components/ArticleImageLibraryModal';
import { useWordPaginationSync } from '../../articles/components/useWordPaginationSync';
import { useArticleActions } from '../../articles/queries';
import { articleAssetUrl } from '../../articles/api';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { resolveBookHeaderMeta } from '../domain/bookResolution';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord } from '../types';

export type BookArticleViewMode = 'paginated' | 'pageless';

export interface BookInlineArticleEditorProps {
  projectId: string;
  article: ArticleDocument;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  startPageNo: number;
  initialBanxinSide: BanxinSide;
  onOpenLaunchPreview: () => void;
}

function flattenMentionCandidates(
  projectId: string,
  personsByChart: Record<string, Array<{ id: string; displayName: string }>>,
  graphIndexByChart: Record<
    string,
    { projectionByPerson: ReadonlyMap<string, { generation: number }> }
  >,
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

/**
 * 谱书编辑器内嵌谱文实时编辑画布（ADR-0219）：
 * - 默认进入「分页模式」（复用 WordEditorStage + StablePaginationPlus + 版心/页眉覆层），
 *   继承当前谱书的纸张尺寸、页边距、字体字号、整书真实起始页码（startPageNo）与奇偶版心；
 * - 支持一键切换「不分页」速改宽表/大图或竖排长段，切换谱文时自动回归默认「分页模式」；
 * - 直接写回家族谱文库同一篇谱文（单一真相源），防抖自动保存并自动刷新整书目录与页码。
 */
export const BookInlineArticleEditor: React.FC<
  BookInlineArticleEditorProps
> = ({
  projectId,
  article,
  book,
  layout,
  resolvedHall,
  startPageNo,
  initialBanxinSide,
  onOpenLaunchPreview,
}) => {
  const [viewMode, setViewMode] = useState<BookArticleViewMode>('paginated');
  const [toolbarOpen, setToolbarOpen] = useState(true);
  const [zoom, setZoom] = useState(0.88);
  const [paginatedPageCount, setPaginatedPageCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [isSaving, setIsSaving] = useState(false);
  const [contextMenu, setContextMenu] =
    useState<ArticleContextMenuState | null>(null);
  const [imageLibraryOpen, setImageLibraryOpen] = useState(false);

  const [writingModeOverride, setWritingModeOverride] =
    useState<ArticleWritingModeOverride>(() =>
      extractArticleWritingModeOverride(article.contentJson),
    );
  const writingModeOverrideRef = useRef(writingModeOverride);
  writingModeOverrideRef.current = writingModeOverride;

  const inheritedWritingMode: ArticleWritingMode =
    resolveDefaultArticleDirection(layout);
  const effectiveWritingMode: ArticleWritingMode =
    writingModeOverride ?? inheritedWritingMode;

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeProjectIdRef = useRef(projectId);
  activeProjectIdRef.current = projectId;
  const activeArticleIdRef = useRef(article.id);
  const activeScopeKey = `${projectId}::${article.id}`;
  const activeScopeKeyRef = useRef(activeScopeKey);
  const isSyncingContentRef = useRef(false);
  const isEditorComposingRef = useRef(false);
  const pendingUpdateAfterCompositionRef = useRef(false);
  const hasPendingSaveRef = useRef(false);
  const editorInstanceRef = useRef<ReturnType<typeof useEditor>>(null);

  const { personsByChart, graphIndexByChart } =
    useProjectLineageSnapshot(projectId);
  const {
    noteArticleEdit,
    flushArticleEdit,
    hasPendingArticleEdit,
    updateArticleContent,
  } = useArticleActions(projectId);
  const noteArticleEditRef = useRef(noteArticleEdit);
  noteArticleEditRef.current = noteArticleEdit;
  const flushArticleEditRef = useRef(flushArticleEdit);
  flushArticleEditRef.current = flushArticleEdit;

  const mentionPeopleRef = useRef<MentionCandidate[]>([]);
  mentionPeopleRef.current = flattenMentionCandidates(
    projectId,
    personsByChart,
    graphIndexByChart,
  );

  const sheetSpec = useMemo(() => resolveArticleSheetSpec(layout), [layout]);
  const sheetSpecKey = useMemo(
    () => getArticleSheetSpecKey(sheetSpec),
    [sheetSpec],
  );
  const layoutOpts = useMemo(() => resolveBookLayoutOptions(layout), [layout]);
  const headerMeta = useMemo(
    () =>
      resolveBookHeaderMeta({
        bookName: book.bookName,
        volumeNo: book.volumeNo,
        hallName: resolvedHall,
      }),
    [book.bookName, book.volumeNo, resolvedHall],
  );

  const injectedHeaderRef = useRef({
    title: article.title || '未命名谱文',
    author: article.author || '',
    writingMode: effectiveWritingMode,
    isModernCenter: layout.bindingStyle === 'hardcover' && layoutOpts.headerStyle === 'style_1',
  });
  injectedHeaderRef.current = {
    title: article.title || '未命名谱文',
    author: article.author || '',
    writingMode: effectiveWritingMode,
    isModernCenter: layout.bindingStyle === 'hardcover' && layoutOpts.headerStyle === 'style_1',
  };

  // Reset to default paginated mode whenever user switches to another article
  useEffect(() => {
    setViewMode('paginated');
    setCurrentPage(1);
    setWritingModeOverride(
      extractArticleWritingModeOverride(article.contentJson),
    );
  }, [article.id]);

  useEffect(() => {
    void ensureArticleWebfontsLoaded();
  }, []);

  const extensions = useMemo(() => {
    return createArticleExtensions({
      withFigureView: true,
      withPagination: viewMode === 'paginated',
      sheetSpec,
      getProjectId: () => activeProjectIdRef.current,
      getPeople: () => mentionPeopleRef.current,
      getInjectedHeader: () => injectedHeaderRef.current,
      onOpenImageLibrary: () => setImageLibraryOpen(true),
      mentionView: createPersonMentionView(() =>
        mentionPeopleRef.current.map((p) => ({
          id: p.personId,
          name: p.name,
        })),
      ),
    });
    // Rebuild extensions cleanly when physical sheet geometry or paginated/pageless mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetSpecKey, viewMode]);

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
      editable: true,
      editorProps: {
        attributes: {
          class:
            viewMode === 'paginated'
              ? 'article-word-prose min-h-[820px]'
              : 'min-h-[52vh] outline-none',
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
                  setIsSaving(true);
                  noteArticleEditRef.current(
                    activeArticleIdRef.current,
                    () => ed.getJSON(),
                    () => {
                      hasPendingSaveRef.current = false;
                      setIsSaving(false);
                    },
                  );
                }
              }
            });
            return false;
          },
          blur: () => {
            if (hasPendingSaveRef.current) {
              flushArticleEditRef.current(activeArticleIdRef.current);
            }
            return false;
          },
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (isSyncingContentRef.current) return;
        if (isEditorComposing(ed, isEditorComposingRef.current)) {
          pendingUpdateAfterCompositionRef.current = true;
          return;
        }
        hasPendingSaveRef.current = true;
        setIsSaving(true);
        noteArticleEditRef.current(
          activeArticleIdRef.current,
          () => ed.getJSON(),
          () => {
            hasPendingSaveRef.current = false;
            setIsSaving(false);
          },
        );
      },
    },
    [extensions],
  );
  editorInstanceRef.current = editor;

  // Flush pending edits when switching articles or unmounting
  useEffect(() => {
    const prevArticleId = activeArticleIdRef.current;
    if (prevArticleId && prevArticleId !== article.id) {
      flushArticleEditRef.current(prevArticleId);
    }
    activeArticleIdRef.current = article.id;
    activeScopeKeyRef.current = activeScopeKey;
  }, [article.id, activeScopeKey]);

  useEffect(() => {
    return () => {
      flushArticleEditRef.current(activeArticleIdRef.current);
    };
  }, []);

  // Sync external article updates (e.g. switching article or metadata changes)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const currentJson = editor.getJSON();
    const nextContent = article.contentJson ?? {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    };

    if (
      !shouldSyncExternalArticleContent({
        hasPendingEdit:
          hasPendingSaveRef.current || hasPendingArticleEdit(article.id),
        isComposing: isEditorComposing(editor, isEditorComposingRef.current),
        editorJson: persistableContentJson(currentJson),
        externalJson: persistableContentJson(nextContent),
      })
    ) {
      return;
    }

    isSyncingContentRef.current = true;
    editor.commands.setContent(nextContent, false);
    isSyncingContentRef.current = false;
  }, [article.id, article.contentJson, activeScopeKey, editor, hasPendingArticleEdit]);

  // Sync .article-word-prose / .is-vertical classes and pagination plugin state
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const cmds = editor.commands as unknown as {
      enablePagination?: () => boolean;
      disablePagination?: () => boolean;
    };
    if (viewMode === 'pageless') {
      editor.view.dom.classList.remove('article-word-prose', 'is-vertical');
      cmds.disablePagination?.();
    } else {
      editor.view.dom.classList.add('article-word-prose');
      if (effectiveWritingMode === 'vertical') {
        editor.view.dom.classList.add('is-vertical');
        cmds.disablePagination?.();
      } else {
        editor.view.dom.classList.remove('is-vertical');
        cmds.enablePagination?.();
      }
    }
  }, [editor, viewMode, effectiveWritingMode]);

  useWordPaginationSync({
    editor: viewMode === 'paginated' ? editor : null,
    articleId: article.id,
    writingMode: effectiveWritingMode,
    setPaginatedPageCount,
    setCurrentPage,
    sheetSpec,
  });

  const handleCanvasScroll = useCallback(() => {
    if (viewMode !== 'paginated') return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const stride = (sheetSpec.pageHeight + sheetSpec.pageGap) * zoom;
    if (stride <= 0) return;
    const nextPage = Math.max(
      1,
      Math.min(
        paginatedPageCount,
        Math.floor((container.scrollTop + stride * 0.35) / stride) + 1,
      ),
    );
    setCurrentPage(nextPage);
  }, [viewMode, sheetSpec.pageHeight, sheetSpec.pageGap, zoom, paginatedPageCount]);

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
      if (!editor) return;
      convertEditorChineseScript(editor, target);
    },
    [editor],
  );

  const handleInsertLibraryAssets = useCallback(
    (selectedAssets: MediaAssetDto[]) => {
      if (!projectId || !editor || selectedAssets.length === 0) return;
      const imageNodes = selectedAssets.map((asset) => {
        const fileName = extractAssetFileName(asset.objectKey);
        const label = asset.title || fileName;
        return {
          type: 'imagePlus',
          attrs: {
            assetId: fileName,
            src: articleAssetUrl(projectId, fileName),
            alt: label,
            caption: '',
            width: '60%',
            alignment: 'center',
          },
        };
      });
      const atDocEnd =
        editor.state.selection.to >= editor.state.doc.content.size - 2;
      const nodesToInsert = atDocEnd
        ? [...imageNodes, { type: 'paragraph' }]
        : imageNodes;
      editor.chain().focus().insertContent(nodesToInsert).run();
    },
    [projectId, editor],
  );

  const handleCommitTitle = useCallback(
    (updates: { title?: string }) => {
      if (updates.title) {
        updateArticleContent(article.id, { title: updates.title });
      }
    },
    [article.id, updateArticleContent],
  );

  const defaultLineHeight = resolveBookProseTypography(
    sheetSpec.layoutConfig,
  ).lineHeight;

  return (
    <div
      data-testid="book-inline-article-editor"
      data-view-mode={viewMode}
      className="flex flex-1 flex-col h-full min-h-0 min-w-0 overflow-hidden bg-card"
    >
      {/* Compact top control bar: Paginated/Pageless toggle, page info, zoom, toolbar toggle, save state */}
      <div
        data-testid="book-inline-article-bar"
        className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-card px-3 text-[12px] select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            role="tablist"
            aria-label="谱文编辑视图模式"
            className="inline-flex items-center rounded-md bg-[var(--surface-subtle)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'paginated'}
              data-testid="book-article-mode-paginated"
              onClick={() => setViewMode('paginated')}
              className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-[11.5px] font-medium transition-colors ${
                viewMode === 'paginated'
                  ? 'bg-card text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <FileText size={12.5} />
              <span>分页</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'pageless'}
              data-testid="book-article-mode-pageless"
              onClick={() => setViewMode('pageless')}
              className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-[11.5px] font-medium transition-colors ${
                viewMode === 'pageless'
                  ? 'bg-card text-primary shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ScrollText size={12.5} />
              <span>不分页</span>
            </button>
          </div>

          {viewMode === 'paginated' && (
            <span
              data-testid="book-article-page-indicator"
              className="hidden sm:inline-flex items-center gap-1 text-[11.5px] text-muted-foreground tabular-nums truncate"
            >
              <span>
                第 {currentPage} / {paginatedPageCount} 页
              </span>
              <span aria-hidden="true">·</span>
              <span>整书 P.{startPageNo} 起</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {viewMode === 'paginated' && (
            <div className="hidden md:inline-flex items-center gap-0.5 rounded-md border border-border/70 bg-background px-1 py-0.5">
              <button
                type="button"
                aria-label="缩小"
                title="缩小"
                onClick={() =>
                  setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))
                }
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
              >
                <Minus size={12} />
              </button>
              <button
                type="button"
                title="恢复默认缩放"
                onClick={() => setZoom(0.88)}
                className="px-1 text-[11px] font-medium tabular-nums text-foreground hover:text-primary cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="放大"
                title="放大"
                onClick={() =>
                  setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))
                }
                className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
              >
                <Plus size={12} />
              </button>
            </div>
          )}

          <button
            type="button"
            aria-label={toolbarOpen ? '收起格式栏' : '展开格式栏'}
            aria-pressed={toolbarOpen}
            title={toolbarOpen ? '收起格式栏' : '展开格式栏'}
            data-testid="book-article-toolbar-toggle-btn"
            onClick={() => setToolbarOpen((v) => !v)}
            className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors ${
              toolbarOpen
                ? 'bg-[var(--surface-active)] text-primary'
                : 'text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground'
            }`}
          >
            <PanelTop size={14} />
          </button>

          <span
            data-testid="book-article-save-status"
            className="inline-flex items-center gap-1 px-1.5 text-[11.5px] text-muted-foreground"
          >
            {isSaving ? (
              <>
                <Loader2 size={12} className="animate-spin text-primary" />
                <span>保存中…</span>
              </>
            ) : (
              <>
                <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                <span>已保存</span>
              </>
            )}
          </span>

          <button
            type="button"
            title="成书预览"
            onClick={onOpenLaunchPreview}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border/80 bg-background px-2 text-[11.5px] font-medium text-foreground transition-colors hover:bg-[var(--surface-hover)]"
          >
            <BookOpen size={12.5} />
            <span className="hidden sm:inline">成书预览</span>
          </button>
        </div>
      </div>

      {/* Collapsible formatting toolbar */}
      {toolbarOpen && (
        <WordToolbar
          editor={editor}
          isPreview={false}
          defaultLineHeight={defaultLineHeight}
          writingModeOverride={writingModeOverride}
          inheritedWritingMode={inheritedWritingMode}
          onChangeWritingModeOverride={handleChangeWritingModeOverride}
          onConvertScript={handleConvertScript}
          onOpenImageLibrary={() => setImageLibraryOpen(true)}
          onCollapseToolbar={() => setToolbarOpen(false)}
        />
      )}

      {/* Stage: Paginated (default) or Pageless quick-edit */}
      {viewMode === 'paginated' ? (
        <WordEditorStage
          editor={editor}
          scrollContainerRef={scrollContainerRef}
          stageRef={stageRef}
          zoom={zoom}
          writingMode={effectiveWritingMode}
          paginatedPageCount={paginatedPageCount}
          isPreview={false}
          readOnly={false}
          bookName={headerMeta.bookName}
          volumeNo={headerMeta.volumeNo}
          hallName={headerMeta.hallName}
          articleTitle={article.title || '未命名谱文'}
          sheetSpec={sheetSpec}
          startPageNo={startPageNo}
          initialBanxinSide={initialBanxinSide}
          contextMenu={contextMenu}
          onDismissContextMenu={() => setContextMenu(null)}
          onOpenContextMenu={setContextMenu}
          onCanvasScroll={handleCanvasScroll}
        />
      ) : (
        <FlowArticleStage
          editor={editor}
          title={article.title}
          isSaving={isSaving}
          readOnly={false}
          isPreview={false}
          fullWidth={false}
          pagelessWidth="wide"
          pagelessBackground="white"
          fontPreset="default"
          contextMenu={contextMenu}
          onDismissContextMenu={() => setContextMenu(null)}
          onOpenContextMenu={setContextMenu}
          onCommitMeta={handleCommitTitle}
        />
      )}

      <ArticleContextMenu
        editor={editor}
        isPreview={false}
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      />

      <ArticleImageLibraryModal
        open={imageLibraryOpen}
        projectId={projectId}
        onClose={() => setImageLibraryOpen(false)}
        onInsertAssets={handleInsertLibraryAssets}
      />
    </div>
  );
};
