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
import { Maximize2, Minus, Plus } from 'lucide-react';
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
import { WordEditorStage } from './WordEditorStage';
import { ArticleOutlineSidebar } from './ArticleOutlineSidebar';
import { ArticlePageSetupDialog } from './ArticlePageSetupDialog';
import { useWordPaginationSync } from './useWordPaginationSync';
import {
  resolveEffectiveArticlePageSetup,
  resolvePagelessBackgroundPresetId,
  resolveStandaloneArticleSheetSpec,
  saveDefaultArticlePageSetup,
  type ArticlePageSetup,
} from '../domain/articlePageSetup';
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
import {
  getArticleSheetSpecKey,
  resolveArticleSheetSpec,
} from '../domain/articleBookLayout';
import {
  isEditorComposing,
  shouldSyncExternalArticleContent,
} from '../domain/imeGuard';

const FONT_PRESET_KEY = 'yunpu:article-editor-font-preset';
const OUTLINE_OPEN_KEY = 'yunpu:article-outline-open';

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
  const effectiveWritingMode: ArticleWritingMode =
    writingModeOverride ?? inheritedWritingMode;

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

  const [zoom, setZoom] = useState(1);
  const [paginatedPageCount, setPaginatedPageCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectionTick, setSelectionTick] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [contextMenu, setContextMenu] =
    useState<ArticleContextMenuState | null>(null);
  const [imageLibraryOpen, setImageLibraryOpen] = useState(false);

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

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hasPendingSaveRef = useRef(false);
  const activeProjectId = useProjectId();
  const activeProjectIdRef = useRef(activeProjectId ?? '');
  activeProjectIdRef.current = activeProjectId ?? '';
  const activeScopeKey = `${activeProjectId || ''}::${article.id}`;
  const activeScopeKeyRef = useRef(activeScopeKey);
  const activeArticleIdRef = useRef(article.id);
  const lastSyncedExternalRef = useRef<{
    scopeKey: string;
    contentJson: unknown;
  }>({
    scopeKey: activeScopeKey,
    contentJson: article.contentJson,
  });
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

  const extensions = useMemo(() => {
    return createArticleExtensions({
      withFigureView: true,
      withPagination: isPagesMode,
      sheetSpec: standaloneSheetSpec,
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
    // Rebuild cleanly when pages/pageless mode or standalone sheet geometry changes (ADR-0219 / ADR-0220)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPagesMode, standaloneSheetSpecKey]);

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
          class: isPagesMode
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
              setSelectionTick((tick) => tick + 1);
            });
            return false;
          },
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (isSyncingContentRef.current || readOnly) return;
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
      onTransaction: ({ editor: ed, transaction }) => {
        if (isEditorComposing(ed, isEditorComposingRef.current)) return;
        if (
          !transaction.docChanged &&
          !transaction.selectionSet &&
          !transaction.storedMarksSet
        ) {
          return;
        }
        setSelectionTick((tick) => tick + 1);
      },
    },
    [extensions],
  );
  editorInstanceRef.current = editor;

  // Ensure .article-word-prose class tracks pages vs pageless mode cleanly (ADR-0219 guardrail)
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (!isPagesMode) {
      editor.view.dom.classList.remove('article-word-prose', 'is-vertical');
    } else {
      editor.view.dom.classList.add('article-word-prose');
    }
  }, [editor, isPagesMode]);

  useWordPaginationSync({
    editor: isPagesMode ? editor : null,
    articleId: article.id,
    writingMode: effectiveWritingMode,
    setPaginatedPageCount,
    setCurrentPage,
    sheetSpec: standaloneSheetSpec,
  });

  // Switch document content & pageSetup cleanly when user switches article OR project
  useLayoutEffect(() => {
    if (!editor) return;
    if (activeScopeKeyRef.current !== activeScopeKey) {
      flushArticleEditRef.current();
      activeArticleIdRef.current = article.id;
      activeScopeKeyRef.current = activeScopeKey;
      lastSyncedExternalRef.current = {
        scopeKey: activeScopeKey,
        contentJson: article.contentJson,
      };
      isSyncingContentRef.current = true;
      const content = article.contentJson ?? {
        type: 'doc',
        content: [{ type: 'paragraph' }],
      };
      editor.commands.setContent(content, false);
      isSyncingContentRef.current = false;
      hasPendingSaveRef.current = false;
      setIsSaving(false);
      setCurrentPage(1);
      setPageSetup(
        resolveEffectiveArticlePageSetup(
          article.contentJson,
          typeof window !== 'undefined' ? window.localStorage : null,
        ),
      );
    }
  }, [activeScopeKey, article.id, article.contentJson, editor]);

  // Reload editor when store content changes externally (e.g. revision restore) without switching article
  useEffect(() => {
    if (!editor) return;
    if (activeScopeKeyRef.current !== activeScopeKey) return;
    if (!article.contentJson) return;
    if (
      lastSyncedExternalRef.current.scopeKey === activeScopeKey &&
      lastSyncedExternalRef.current.contentJson === article.contentJson
    ) {
      return;
    }

    const editorJson = persistableContentJson(editor.getJSON());
    if (
      !shouldSyncExternalArticleContent({
        hasPendingEdit:
          hasPendingSaveRef.current || hasPendingArticleEdit(article.id),
        isComposing: isEditorComposing(editor, isEditorComposingRef.current),
        editorJson,
        externalJson: article.contentJson,
      })
    ) {
      return;
    }

    lastSyncedExternalRef.current = {
      scopeKey: activeScopeKey,
      contentJson: article.contentJson,
    };
    isSyncingContentRef.current = true;
    editor.commands.setContent(article.contentJson, false);
    isSyncingContentRef.current = false;
    hasPendingSaveRef.current = false;
    setIsSaving(false);
    setPageSetup(
      resolveEffectiveArticlePageSetup(
        article.contentJson,
        typeof window !== 'undefined' ? window.localStorage : null,
      ),
    );
  }, [
    activeScopeKey,
    article.contentJson,
    article.id,
    editor,
    hasPendingArticleEdit,
  ]);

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

  const handleCanvasScroll = useCallback(() => {
    if (!isPagesMode) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const stride =
      (standaloneSheetSpec.pageHeight + standaloneSheetSpec.pageGap) * zoom;
    if (stride <= 0) return;
    const nextPage = Math.max(
      1,
      Math.min(
        paginatedPageCount,
        Math.floor((container.scrollTop + stride * 0.35) / stride) + 1,
      ),
    );
    setCurrentPage(nextPage);
  }, [
    isPagesMode,
    standaloneSheetSpec.pageHeight,
    standaloneSheetSpec.pageGap,
    zoom,
    paginatedPageCount,
  ]);

  const handleFitWidth = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const available = Math.max(240, container.clientWidth - 64);
    const nextZoom = Math.min(
      2,
      Math.max(0.5, Number((available / standaloneSheetSpec.pageWidth).toFixed(2))),
    );
    setZoom(nextZoom);
  }, [standaloneSheetSpec.pageWidth]);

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
      fontPreset={fontPreset}
      onChangeFontPreset={handleChangeFontPreset}
      fullWidth={
        pageSetup.mode === 'pageless' && pageSetup.pagelessWidth === 'full'
      }
      onToggleFullWidth={handleToggleFullWidth}
      onOpenPageSetup={() => setPageSetupOpen(true)}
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
      data-page-mode={pageSetup.mode}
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
              hallName={resolvedHallName}
              articleTitle={article.title || '未命名谱文'}
              sheetSpec={standaloneSheetSpec}
              showBanxinOverlay={false}
              pageColor={pageSetup.pageColor}
              contextMenu={contextMenu}
              onDismissContextMenu={() => setContextMenu(null)}
              onOpenContextMenu={setContextMenu}
              onCanvasScroll={handleCanvasScroll}
            />

            {/* Bottom-right lightweight zoom & page indicator pill (pages mode only) */}
            <div
              data-no-print="true"
              data-testid="article-pages-zoom-pill"
              className={`absolute bottom-4 z-20 flex items-center gap-1 rounded-full border border-border bg-white/95 dark:bg-card/95 px-2 py-1 text-[11.5px] shadow-[var(--shadow-popover)] backdrop-blur-xs select-none transition-[right] duration-150 ${
                outlineOpen ? 'right-[256px]' : 'right-4'
              }`}
            >
              <span className="px-1.5 text-muted-foreground tabular-nums">
                {currentPage} / {paginatedPageCount}
              </span>
              <div className="h-3.5 w-px bg-border" aria-hidden="true" />
              <button
                type="button"
                aria-label="缩小"
                title="缩小"
                onClick={() =>
                  setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))
                }
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
              >
                <Minus size={12.5} />
              </button>
              <button
                type="button"
                title="恢复 100%"
                onClick={() => setZoom(1)}
                className="min-w-[40px] cursor-pointer text-center font-medium tabular-nums text-foreground hover:text-primary"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="放大"
                title="放大"
                onClick={() =>
                  setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))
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

        {outlineOpen && (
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
