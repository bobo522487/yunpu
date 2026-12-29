import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useEditor } from '@tiptap/react';
import { toast } from 'sonner';
import '../styles/puwen-prose.css';
import {
  extractArticleWritingModeOverride,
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
import {
  ArticleHeaderControls,
  type FlowEditorFontPreset,
} from './ArticleHeaderControls';
import { FlowArticleStage } from './FlowArticleStage';
import {
  loadPagelessBackground,
  loadPagelessWidth,
  savePagelessBackground,
  savePagelessWidth,
  type PagelessBackgroundId,
  type PagelessWidthId,
} from '../domain/pagelessPrefs';
import type { ArticleDocument } from '../types';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { createPersonMentionView } from './personMentionViewRegistry';
import type { MentionCandidate } from '../domain/personMention';
import { useProjectId } from '../../../hooks/useProjectId';
import { useArticleStore } from '../../../store/useArticleStore';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { useProjectMembersQuery } from '../../dashboard/queries';
import { useAuthStore } from '../../auth/useAuthStore';
import { articleAssetUrl } from '../api';
import { useArticleActions } from '../queries';
import {
  extractArticleMetrics,
  persistableContentJson,
} from '../domain/articleContentCodec';
import {
  downloadArticleHtml,
  downloadArticleMarkdown,
} from '../domain/articleExport';
import {
  ensureArticleWebfontsLoaded,
  stripInlineTypographyStyles,
} from '../domain/articleFormatting';
import type { BookLayoutConfig, BookRecord } from '../../books/types';
import { resolveBookHeaderMeta } from '../../books/domain/bookResolution';
import {
  buildSyntheticDefaultBook,
  compileTypesetSlice,
  downloadTypesetSlicePdf,
} from '../../books/domain/typesetSliceCompiler';
import { openTypesetSliceInNewTab } from '../../../store/useTypesetSlicePreviewStore';
import { resolveArticleSheetSpec } from '../domain/articleBookLayout';
import {
  isEditorComposing,
  shouldSyncExternalArticleContent,
} from '../domain/imeGuard';

const TOOLBAR_COLLAPSED_KEY = 'yunpu:article-toolbar-collapsed';
const FONT_PRESET_KEY = 'yunpu:article-editor-font-preset';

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

function flattenMentionCandidates(
  projectId: string | undefined,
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
  toolbarTrailingSlot,
  headerActionsHost,
  readOnly = false,
  onCommitMeta,
  onEditMeta,
  onDuplicateArticle,
  onDeleteArticle,
}) => {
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

  const inheritedWritingMode: ArticleWritingMode =
    resolveDefaultArticleDirection(bookLayout);

  const [selectionTick, setSelectionTick] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [contextMenu, setContextMenu] =
    useState<ArticleContextMenuState | null>(null);
  const [imageLibraryOpen, setImageLibraryOpen] = useState(false);

  // Collapsed by default (NocoDB pure-white flow mode); expand trigger exposes data-testid="word-toolbar-expand-btn"
  const [toolbarCollapsed, setToolbarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(TOOLBAR_COLLAPSED_KEY) !== '0';
    } catch {
      return true;
    }
  });

  const handleToggleToolbarCollapsed = useCallback((collapsed: boolean) => {
    setToolbarCollapsed(collapsed);
    try {
      window.localStorage.setItem(
        TOOLBAR_COLLAPSED_KEY,
        collapsed ? '1' : '0',
      );
    } catch {
      // ignore storage errors in restricted environments
    }
  }, []);

  const [pagelessWidth, setPagelessWidth] = useState<PagelessWidthId>(() =>
    loadPagelessWidth(typeof window !== 'undefined' ? window.localStorage : null),
  );
  const fullWidth = pagelessWidth === 'full';

  const handleChangePagelessWidth = useCallback((next: PagelessWidthId) => {
    setPagelessWidth(next);
    savePagelessWidth(
      typeof window !== 'undefined' ? window.localStorage : null,
      next,
    );
  }, []);

  const handleToggleFullWidth = useCallback(() => {
    setPagelessWidth((prev) => {
      const next: PagelessWidthId = prev === 'full' ? 'standard' : 'full';
      savePagelessWidth(
        typeof window !== 'undefined' ? window.localStorage : null,
        next,
      );
      return next;
    });
  }, []);

  const [pagelessBackground, setPagelessBackground] =
    useState<PagelessBackgroundId>(() =>
      loadPagelessBackground(
        typeof window !== 'undefined' ? window.localStorage : null,
      ),
    );

  const handleChangePagelessBackground = useCallback(
    (next: PagelessBackgroundId) => {
      setPagelessBackground(next);
      savePagelessBackground(
        typeof window !== 'undefined' ? window.localStorage : null,
        next,
      );
    },
    [],
  );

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

  const extensions = useMemo(() => {
    return createArticleExtensions({
      withFigureView: true,
      withPagination: false,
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
  }, []);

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
          class: 'min-h-[52vh] outline-none',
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
      setIsSaving(false);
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
    setIsSaving(false);
  }, [
    activeScopeKey,
    article.contentJson,
    article.id,
    editor,
    hasPendingArticleEdit,
  ]);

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

  const { hallName: resolvedHallName } = resolveBookHeaderMeta({
    bookName,
    volumeNo,
    familyName,
    hallName,
  });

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
      if (
        !activeProjectId ||
        !editor ||
        isPreview ||
        selectedAssets.length === 0
      ) {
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
      const atDocEnd =
        editor.state.selection.to >= editor.state.doc.content.size - 2;
      const nodesToInsert = atDocEnd
        ? [...imageNodes, { type: 'paragraph' }]
        : imageNodes;
      editor.chain().focus().insertContent(nodesToInsert).run();
    },
    [activeProjectId, editor, isPreview],
  );

  const handleExportMarkdown = useCallback(() => {
    downloadArticleMarkdown({
      title: article.title || '未命名谱文',
      subtitle: article.subtitle,
      author: article.author,
      contentJson: editor ? editor.getJSON() : article.contentJson,
    });
    toast.success('已导出 Markdown 文档');
  }, [article.title, article.subtitle, article.author, article.contentJson, editor]);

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
    sheetSpec?.layoutConfig,
  ).lineHeight;

  const headerControls = (
    <ArticleHeaderControls
      editor={editor}
      articleId={article.id}
      wordCount={liveWordCount}
      updatedAt={formattedUpdatedAt}
      readOnly={readOnly}
      defaultLineHeight={defaultLineHeight}
      writingModeOverride={writingModeOverride}
      inheritedWritingMode={inheritedWritingMode}
      onChangeWritingModeOverride={handleChangeWritingModeOverride}
      onConvertScript={handleConvertScript}
      onOpenImageLibrary={() => setImageLibraryOpen(true)}
      toolbarExpanded={!toolbarCollapsed}
      onToggleToolbarExpanded={() =>
        handleToggleToolbarCollapsed(!toolbarCollapsed)
      }
      fontPreset={fontPreset}
      onChangeFontPreset={handleChangeFontPreset}
      fullWidth={fullWidth}
      onToggleFullWidth={handleToggleFullWidth}
      pagelessWidth={pagelessWidth}
      onChangePagelessWidth={handleChangePagelessWidth}
      pagelessBackground={pagelessBackground}
      onChangePagelessBackground={handleChangePagelessBackground}
      activeBookId={activeBookId}
      switchableBooks={switchableBooks}
      onSelectReferenceBook={onSelectReferenceBook}
      onPreviewTypeset={handleOpenSlicePreview}
      onPrintPdf={() => void handlePrint()}
      pdfExporting={pdfExporting}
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

      {/* Optional classic formatting ribbon (collapsed by default for NocoDB pure-white flow writing) */}
      {!readOnly && !toolbarCollapsed && (
        <WordToolbar
          editor={editor}
          isPreview={isPreview}
          defaultLineHeight={defaultLineHeight}
          writingModeOverride={writingModeOverride}
          inheritedWritingMode={inheritedWritingMode}
          onChangeWritingModeOverride={handleChangeWritingModeOverride}
          onConvertScript={handleConvertScript}
          onOpenImageLibrary={() => setImageLibraryOpen(true)}
          onCollapseToolbar={() => handleToggleToolbarCollapsed(true)}
        />
      )}

      {/* Pure-White NocoDB Flow Writing Stage */}
      <FlowArticleStage
        editor={editor}
        title={article.title}
        updatedByName={updatedByName}
        updatedAt={formattedUpdatedAt}
        isSaving={isSaving}
        readOnly={readOnly}
        isPreview={isPreview}
        fullWidth={fullWidth}
        pagelessWidth={pagelessWidth}
        pagelessBackground={pagelessBackground}
        fontPreset={fontPreset}
        contextMenu={contextMenu}
        onDismissContextMenu={() => setContextMenu(null)}
        onOpenContextMenu={setContextMenu}
        onCommitMeta={onCommitMeta}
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