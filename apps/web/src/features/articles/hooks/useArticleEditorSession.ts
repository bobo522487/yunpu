import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useEditor } from '@tiptap/react';
import {
  extractArticleWritingModeOverride,
  type ArticleWritingModeOverride,
  type MediaAssetDto,
} from '@yunpu/shared';
import type { ArticleDocument } from '../types';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { createPersonMentionView } from '../components/personMentionViewRegistry';
import type { ArticleContextMenuState } from '../components/ArticleContextMenu';
import { useWordPaginationSync } from '../components/useWordPaginationSync';
import type { MentionCandidate } from '../domain/personMention';
import type { ArticleSheetSpec } from '../domain/articleBookLayout';
import { persistableContentJson } from '../domain/articleContentCodec';
import {
  convertEditorChineseScript,
  type ChineseScriptTarget,
} from '../domain/chineseScript';
import {
  ensureArticleWebfontsLoaded,
  stripInlineTypographyStyles,
} from '../domain/articleFormatting';
import {
  isEditorComposing,
  shouldSyncExternalArticleContent,
} from '../domain/imeGuard';
import {
  buildLibraryImageNodes,
  computeFitWidthZoom,
  computeScrolledPage,
  createEmptyArticleDoc,
  flattenMentionCandidates,
} from '../domain/articleEditorSessionHelpers';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { useArticleActions } from '../queries';

export interface ArticleEditorZoomConfig {
  defaultZoom: number;
  minZoom: number;
  maxZoom: number;
  fitMinZoom?: number;
}

export interface UseArticleEditorSessionOptions {
  projectId: string | undefined;
  article: Pick<ArticleDocument, 'id' | 'contentJson'>;
  isPagesMode: boolean;
  sheetSpec: ArticleSheetSpec;
  sheetSpecKey: string;
  inheritedWritingMode: ArticleWritingMode;
  readOnly?: boolean;
  isPreview?: boolean;
  flushOnBlur?: boolean;
  zoomConfig: ArticleEditorZoomConfig;
  onArticleScopeSwitched?: () => void;
  onExternalContentSynced?: (
    contentJson: ArticleDocument['contentJson'],
  ) => void;
}

/**
 * 谱文编辑器统一会话深模块（ADR-0227 Candidate 02）：
 * 收口独立谱文编辑器（WordArticleEditor）与谱书内嵌编辑器（BookInlineArticleEditor）
 * 共享的 TipTap 生命周期、IME 组合态保护、外部同步防重入、切换/卸载刷盘、
 * 族人提及候选扁平化、分页滚动、繁简转换与素材插图命令。
 */
export function useArticleEditorSession({
  projectId,
  article,
  isPagesMode,
  sheetSpec,
  sheetSpecKey,
  inheritedWritingMode,
  readOnly = false,
  isPreview = false,
  flushOnBlur = false,
  zoomConfig,
  onArticleScopeSwitched,
  onExternalContentSynced,
}: UseArticleEditorSessionOptions) {
  const [writingModeOverride, setWritingModeOverride] =
    useState<ArticleWritingModeOverride>(() =>
      extractArticleWritingModeOverride(article.contentJson),
    );
  const writingModeOverrideRef =
    useRef<ArticleWritingModeOverride>(writingModeOverride);
  writingModeOverrideRef.current = writingModeOverride;

  const effectiveWritingMode: ArticleWritingMode = isPagesMode
    ? (writingModeOverride ?? inheritedWritingMode)
    : 'horizontal';

  const [zoom, setZoom] = useState(zoomConfig.defaultZoom);
  const [paginatedPageCount, setPaginatedPageCount] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectionTick, setSelectionTick] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [contextMenu, setContextMenu] =
    useState<ArticleContextMenuState | null>(null);
  const [imageLibraryOpen, setImageLibraryOpen] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hasPendingSaveRef = useRef(false);
  const activeProjectIdRef = useRef(projectId ?? '');
  activeProjectIdRef.current = projectId ?? '';
  const activeScopeKey = `${projectId || ''}::${article.id}`;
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
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const flushOnBlurRef = useRef(flushOnBlur);
  flushOnBlurRef.current = flushOnBlur;
  const onArticleScopeSwitchedRef = useRef(onArticleScopeSwitched);
  onArticleScopeSwitchedRef.current = onArticleScopeSwitched;
  const onExternalContentSyncedRef = useRef(onExternalContentSynced);
  onExternalContentSyncedRef.current = onExternalContentSynced;

  const { personsByChart, graphIndexByChart } = useProjectLineageSnapshot(
    projectId ?? '',
  );
  const { noteArticleEdit, flushArticleEdit, hasPendingArticleEdit } =
    useArticleActions(projectId ?? '');
  const noteArticleEditRef = useRef(noteArticleEdit);
  noteArticleEditRef.current = noteArticleEdit;
  const flushArticleEditRef = useRef(flushArticleEdit);
  flushArticleEditRef.current = flushArticleEdit;
  const hasPendingArticleEditRef = useRef(hasPendingArticleEdit);
  hasPendingArticleEditRef.current = hasPendingArticleEdit;

  const mentionPeople = flattenMentionCandidates(
    projectId,
    personsByChart,
    graphIndexByChart,
  );
  const mentionPeopleRef = useRef<MentionCandidate[]>([]);
  mentionPeopleRef.current = mentionPeople;
  const mentionSignature = mentionPeople
    .map((p) => `${p.personId}:${p.name}`)
    .join('|');
  const lastMentionSignatureRef = useRef(mentionSignature);

  const extensions = useMemo(() => {
    return createArticleExtensions({
      withFigureView: true,
      withPagination: isPagesMode,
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
    // Rebuild cleanly when pages/pageless mode or sheet geometry changes (ADR-0219 / ADR-0220)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPagesMode, sheetSpecKey]);

  const initialEditorContent =
    editorInstanceRef.current &&
    !editorInstanceRef.current.isDestroyed &&
    activeScopeKeyRef.current === activeScopeKey
      ? editorInstanceRef.current.getJSON()
      : (article.contentJson ?? createEmptyArticleDoc());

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
                if (!isSyncingContentRef.current && !readOnlyRef.current) {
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
          blur: () => {
            if (flushOnBlurRef.current && hasPendingSaveRef.current) {
              flushArticleEditRef.current(activeArticleIdRef.current);
            }
            return false;
          },
        },
      },
      onUpdate: ({ editor: ed }) => {
        if (isSyncingContentRef.current || readOnlyRef.current) return;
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

  // Keep .article-word-prose class synced with pages vs pageless mode (ADR-0219 guardrail)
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
    sheetSpec,
  });

  // Switch document cleanly when user switches article OR project
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (activeScopeKeyRef.current !== activeScopeKey) {
      flushArticleEditRef.current(activeArticleIdRef.current);
      activeArticleIdRef.current = article.id;
      activeScopeKeyRef.current = activeScopeKey;
      lastSyncedExternalRef.current = {
        scopeKey: activeScopeKey,
        contentJson: article.contentJson,
      };
      isSyncingContentRef.current = true;
      editor.commands.setContent(
        article.contentJson ?? createEmptyArticleDoc(),
        false,
      );
      isSyncingContentRef.current = false;
      hasPendingSaveRef.current = false;
      setIsSaving(false);
      setCurrentPage(1);
      setSelectionTick((tick) => tick + 1);
      onArticleScopeSwitchedRef.current?.();
    }
  }, [activeScopeKey, article.id, article.contentJson, editor]);

  // Reload editor when store content changes externally (e.g. revision restore) without switching article
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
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
          hasPendingSaveRef.current ||
          hasPendingArticleEditRef.current(article.id),
        isComposing: isEditorComposing(editor, isEditorComposingRef.current),
        editorJson,
        externalJson: persistableContentJson(article.contentJson),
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
    setSelectionTick((tick) => tick + 1);
    onExternalContentSyncedRef.current?.(article.contentJson);
  }, [activeScopeKey, article.contentJson, article.id, editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(!isPreview);
  }, [editor, isPreview]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (lastMentionSignatureRef.current === mentionSignature) return;
    lastMentionSignatureRef.current = mentionSignature;
    if (isEditorComposing(editor, isEditorComposingRef.current)) return;
    const tr = editor.state.tr.setMeta('personMentionRefresh', Date.now());
    tr.setMeta('addToHistory', false);
    editor.view.dispatch(tr);
  }, [editor, mentionSignature]);

  useEffect(() => {
    void ensureArticleWebfontsLoaded();
  }, []);

  useEffect(() => {
    return () => {
      flushArticleEditRef.current(activeArticleIdRef.current);
    };
  }, []);

  useEffect(() => {
    setWritingModeOverride(
      extractArticleWritingModeOverride(article.contentJson),
    );
  }, [
    article.id,
    article.contentJson?.attrs?.writingMode,
    article.contentJson?.attrs?.writingModeOverride,
  ]);

  const flushPendingEdits = useCallback(() => {
    flushArticleEditRef.current(activeArticleIdRef.current);
  }, []);

  const flushIfPending = useCallback(() => {
    if (hasPendingSaveRef.current) {
      flushArticleEditRef.current(activeArticleIdRef.current);
    }
  }, []);

  const handleCanvasScroll = useCallback(() => {
    if (!isPagesMode) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    setCurrentPage(
      computeScrolledPage({
        scrollTop: container.scrollTop,
        pageHeight: sheetSpec.pageHeight,
        pageGap: sheetSpec.pageGap,
        zoom,
        pageCount: paginatedPageCount,
      }),
    );
  }, [
    isPagesMode,
    sheetSpec.pageHeight,
    sheetSpec.pageGap,
    zoom,
    paginatedPageCount,
  ]);

  const handleFitWidth = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    setZoom(
      computeFitWidthZoom({
        containerWidth: container.clientWidth,
        pageWidth: sheetSpec.pageWidth,
        minZoom: zoomConfig.fitMinZoom ?? zoomConfig.minZoom,
        maxZoom: zoomConfig.maxZoom,
      }),
    );
  }, [
    sheetSpec.pageWidth,
    zoomConfig.fitMinZoom,
    zoomConfig.minZoom,
    zoomConfig.maxZoom,
  ]);

  const handleResetZoom = useCallback(() => {
    setZoom(zoomConfig.defaultZoom);
  }, [zoomConfig.defaultZoom]);

  const handleChangeWritingModeOverride = useCallback(
    (nextOverride: ArticleWritingModeOverride) => {
      if (!isPagesMode && nextOverride === 'vertical') return;
      if (nextOverride === writingModeOverrideRef.current) return;
      setWritingModeOverride(nextOverride);
      writingModeOverrideRef.current = nextOverride;
      if (editor && !editor.isDestroyed) {
        editor.commands.setWritingModeOverride(nextOverride);
      }
    },
    [editor, isPagesMode],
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
        !projectId ||
        !editor ||
        isPreview ||
        selectedAssets.length === 0
      ) {
        return;
      }
      const atDocEnd =
        editor.state.selection.to >= editor.state.doc.content.size - 2;
      const nodesToInsert = buildLibraryImageNodes(
        projectId,
        selectedAssets,
        atDocEnd,
      );
      editor.chain().focus().insertContent(nodesToInsert).run();
    },
    [projectId, editor, isPreview],
  );

  return {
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
  };
}
