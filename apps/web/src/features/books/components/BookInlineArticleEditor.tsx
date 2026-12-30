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
  Check,
  Loader2,
  Maximize2,
  Minus,
  Plus,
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
import { WordToolbar } from '../../articles/components/WordToolbar';
import { ArticleOutlineSidebar } from '../../articles/components/ArticleOutlineSidebar';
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
  onOpenLaunchPreview?: () => void;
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
}) => {
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [outlineTick, setOutlineTick] = useState(0);
  const [zoom, setZoom] = useState(0.88);
  const [paginatedPageCount, setPaginatedPageCount] = useState(1);
  const [, setCurrentPage] = useState(1);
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
  } = useArticleActions(projectId);
  const noteArticleEditRef = useRef(noteArticleEdit);
  noteArticleEditRef.current = noteArticleEdit;
  const flushArticleEditRef = useRef(flushArticleEdit);
  flushArticleEditRef.current = flushArticleEdit;
  const hasPendingArticleEditRef = useRef(hasPendingArticleEdit);
  hasPendingArticleEditRef.current = hasPendingArticleEdit;

  const mentionPeopleRef = useRef<MentionCandidate[]>([]);
  mentionPeopleRef.current = flattenMentionCandidates(
    projectId,
    personsByChart,
    graphIndexByChart,
  );

  const sheetSpec = useMemo(
    () => resolveArticleSheetSpec(layout, initialBanxinSide),
    [layout, initialBanxinSide],
  );
  const sheetSpecKey = useMemo(
    () => getArticleSheetSpecKey(sheetSpec),
    [sheetSpec],
  );
  const headerMeta = useMemo(
    () =>
      resolveBookHeaderMeta({
        bookName: book.bookName,
        volumeNo: book.volumeNo,
        hallName: resolvedHall,
      }),
    [book.bookName, book.volumeNo, resolvedHall],
  );

  useEffect(() => {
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
      withPagination: true,
      sheetSpec,
      getProjectId: () => activeProjectIdRef.current,
      getPeople: () => mentionPeopleRef.current,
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
      editable: true,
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
      onSelectionUpdate: () => {
        setOutlineTick((n) => n + 1);
      },
      onUpdate: ({ editor: ed }) => {
        setOutlineTick((n) => n + 1);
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
          hasPendingSaveRef.current ||
          hasPendingArticleEditRef.current(article.id),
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
    setOutlineTick((n) => n + 1);
  }, [article.id, article.contentJson, activeScopeKey, editor]);

  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dom.classList.add('article-word-prose');
  }, [editor]);

  useWordPaginationSync({
    editor,
    articleId: article.id,
    writingMode: effectiveWritingMode,
    setPaginatedPageCount,
    setCurrentPage,
    sheetSpec,
  });

  const handleCanvasScroll = useCallback(() => {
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
  }, [sheetSpec.pageHeight, sheetSpec.pageGap, zoom, paginatedPageCount]);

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

  const handleToggleOutline = useCallback(() => {
    setOutlineOpen((prev) => !prev);
  }, []);

  const handleFitWidth = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const available = Math.max(240, container.clientWidth - 64);
    const nextZoom = Math.min(
      1.6,
      Math.max(0.5, Number((available / sheetSpec.pageWidth).toFixed(2))),
    );
    setZoom(nextZoom);
  }, [sheetSpec.pageWidth]);

  const defaultLineHeight = resolveBookProseTypography(
    sheetSpec.layoutConfig,
  ).lineHeight;

  const saveStatusSlot = (
    <span
      data-testid="book-article-save-status"
      className="inline-flex items-center gap-1 px-1.5 text-[11.5px] text-muted-foreground whitespace-nowrap shrink-0"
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
  );

  return (
    <div
      data-testid="book-inline-article-editor"
      data-view-mode="paginated"
      className="flex flex-1 flex-col h-full min-h-0 min-w-0 overflow-hidden bg-card"
    >
      {/* Always-visible single-row minimalist toolbar (ADR-0220 parity) */}
      <WordToolbar
        editor={editor}
        isPreview={false}
        defaultLineHeight={defaultLineHeight}
        writingModeOverride={writingModeOverride}
        inheritedWritingMode={inheritedWritingMode}
        onChangeWritingModeOverride={handleChangeWritingModeOverride}
        onConvertScript={handleConvertScript}
        onOpenImageLibrary={() => setImageLibraryOpen(true)}
        showOutlineToggle
        outlineOpen={outlineOpen}
        onToggleOutline={handleToggleOutline}
        toolbarTrailingSlot={saveStatusSlot}
      />

      {/* Stage: Paginated live editing + floating zoom pill + right-side floating outline drawer */}
      <div className="relative flex flex-1 min-h-0 min-w-0 overflow-hidden">
        <div className="relative flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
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

          {/* Bottom-right minimalist floating zoom pill */}
          <div
            data-no-print="true"
            data-testid="article-pages-zoom-pill"
            className={`absolute bottom-4 z-20 flex items-center gap-1 rounded-full border border-border bg-white/95 dark:bg-card/95 px-2 py-1 text-[11.5px] shadow-[var(--shadow-popover)] backdrop-blur-xs select-none transition-[right] duration-150 ${
              outlineOpen ? 'right-[256px]' : 'right-4'
            }`}
          >
            <button
              type="button"
              aria-label="缩小"
              title="缩小"
              onClick={() =>
                setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))
              }
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
            >
              <Minus size={12.5} />
            </button>
            <button
              type="button"
              title="恢复默认缩放"
              onClick={() => setZoom(0.88)}
              className="min-w-[40px] cursor-pointer text-center font-medium tabular-nums text-foreground hover:text-primary"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="放大"
              title="放大"
              onClick={() =>
                setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))
              }
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
            >
              <Plus size={12.5} />
            </button>
            <button
              type="button"
              aria-label="适合宽度"
              title="适合宽度"
              onClick={handleFitWidth}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
            >
              <Maximize2 size={12} />
            </button>
          </div>
        </div>

        {outlineOpen && (
          <ArticleOutlineSidebar
            editor={editor}
            revisionTick={outlineTick}
            scrollContainerRef={scrollContainerRef}
            onClose={handleToggleOutline}
          />
        )}
      </div>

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
