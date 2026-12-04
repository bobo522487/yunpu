import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Minus, Plus } from 'lucide-react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import '../styles/puwen-prose.css';
import { ArticleUtilityRail } from './ArticleUtilityRail';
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
import { articleAssetUrl, uploadArticleAssetRequest } from '../api';
import { useArticleActions } from '../queries';
import { printPaginatedStageVector } from '../domain/articlePdfExport';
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

const MIN_ZOOM_PERCENT = 50;
const MAX_ZOOM_PERCENT = 150;
const ZOOM_STEP_PERCENT = 10;

function flattenMentionCandidates(
  projectId: string | undefined,
  personsByChart: Record<string, { id: string; name?: string; generation: number }[]>,
): MentionCandidate[] {
  if (!projectId) return [];
  const prefix = `${projectId}::`;
  const result: MentionCandidate[] = [];
  for (const [key, persons] of Object.entries(personsByChart)) {
    if (!key.startsWith(prefix)) continue;
    const chartId = key.slice(prefix.length);
    for (const person of persons) {
      result.push({
        personId: person.id,
        chartId,
        name: person.name || '未命名',
        generation: person.generation,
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
  const zoom = zoomPercent / 100;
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
  const [, setSelectionTick] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const [wordIoError, setWordIoError] = useState<string | null>(null);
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

  const { personsByChart } = useProjectLineageSnapshot(activeProjectId ?? '');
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
      editor.commands.setContent(content, false);
      isSyncingContentRef.current = false;
      hasPendingSaveRef.current = false;
    }
  }, [activeScopeKey, article.id, article.contentJson, editor]);

  // Reload editor when store content changes externally (e.g. revision restore) without switching article
  useEffect(() => {
    if (!editor) return;
    if (activeScopeKeyRef.current !== activeScopeKey) return;
    if (!article.contentJson) return;

    const editorJson = editor.getJSON();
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
      });
      return;
    }
    window.print();
  }, [article.title, paginatedPageCount]);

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

  useEffect(() => {
    if (!editor) return;
    editor.view.dom.classList.toggle('is-vertical', writingMode === 'vertical');
  }, [editor, writingMode]);

  // Sync live page count directly from tiptap-pagination-plus rendered pages
  useEffect(() => {
    if (!editor) return;
    const root = editor.view.dom;
    const syncCount = () => {
      const count = root.querySelectorAll('.rm-page-break').length;
      setPaginatedPageCount(Math.max(1, count));
    };
    syncCount();
    const observer = new MutationObserver(syncCount);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [editor, article.id]);

  const handleChangeWritingMode = useCallback(
    (nextMode: ArticleWritingMode) => {
      setWritingMode(nextMode);
      writingModeRef.current = nextMode;
      if (editor && !editor.isDestroyed) {
        editor.commands.setWritingMode(nextMode);
      }
    },
    [editor],
  );

  const adjustZoom = (delta: number) => {
    setZoomPercent((prev) =>
      Math.min(MAX_ZOOM_PERCENT, Math.max(MIN_ZOOM_PERCENT, prev + delta)),
    );
  };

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

  const handleInsertImage = useCallback(
    async (file: File) => {
      if (!activeProjectId || !editor || isPreview) return;
      setWordIoError(null);
      try {
        const uploaded = await uploadArticleAssetRequest(
          activeProjectId,
          file,
          file.type || 'image/png',
        );
        const cleanName = file.name.replace(/\.[^.]+$/, '');
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'imagePlus',
            attrs: {
              assetId: uploaded.key,
              src: articleAssetUrl(activeProjectId, uploaded.key),
              alt: cleanName,
              caption: cleanName,
              width: '80%',
              alignment: 'center',
            },
          })
          .run();
      } catch (err) {
        setWordIoError(
          err instanceof Error ? `图片上传失败：${err.message}` : '图片上传失败',
        );
      }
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
      className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-background"
      data-testid="word-article-editor"
    >
      {/* Top Word Formatting Toolbar (Edit mode only) */}
      <WordToolbar
        editor={editor}
        isPreview={isPreview}
        writingMode={writingMode}
        onChangeWritingMode={handleChangeWritingMode}
        onConvertScript={handleConvertScript}
        onInsertImage={handleInsertImage}
      />

      {/* Unified True-WYSIWYG Paginated Canvas (Edit === Preview === Print PDF) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-h-0 min-w-0 overflow-auto bg-[var(--surface-subtle)] py-7 px-4 sm:px-8 flex flex-col items-center">
          {/* Paginated Book Sheet Stage: tiptap-pagination-plus + 1:1 BanxinPageOverlay */}
          <div
            style={{
              width: `${Math.round(PAGINATED_SHEET_SPEC.pageWidth * zoom)}px`,
              maxWidth: '100%',
            }}
            className="transition-[width] duration-150 shrink-0"
          >
            <div
              ref={stageRef}
              data-article-paper="true"
              style={{
                ...(zoom !== 1 ? { zoom } : {}),
                width: `${PAGINATED_SHEET_SPEC.pageWidth}px`,
              }}
              className={`puwen-paginated-stage relative mx-auto ${
                isPreview ? 'cursor-default' : 'cursor-text'
              }`}
              onClick={() => {
                if (!isPreview && editor && !editor.isFocused) {
                  editor.commands.focus();
                }
              }}
            >
              <BanxinPageOverlay
                pageCount={paginatedPageCount}
                bookName={resolvedBookName}
                volumeNo="卷一"
                articleTitle={article.title || '未命名谱文'}
                hallName={resolvedHallName}
              />
              <EditorContent editor={editor} />
            </div>
          </div>
        </div>
        <ArticleUtilityRail
          isPreview={isPreview}
          seedContext={seedContext}
          onApplyTemplateHtml={handleApplyTemplateHtml}
          getCurrentHtml={() => editor?.getHTML() ?? ''}
          currentArticleTitle={article.title}
        />
      </div>

      {/* Minimalist Word-Style Bottom Zoom Bar */}
      <div
        data-no-print="true"
        className="h-8 px-4 border-t border-border bg-background flex items-center justify-between gap-4 text-[12px] text-muted-foreground shrink-0 select-none"
      >
        <div className="min-w-0 truncate">
          {wordIoError && (
            <span className="text-destructive whitespace-nowrap">{wordIoError}</span>
          )}
        </div>

        {/* Word-style Zoom Slider & Percentage */}
        <div className="flex items-center gap-2 shrink-0 tabular-nums">
          <button
            type="button"
            onClick={() => adjustZoom(-ZOOM_STEP_PERCENT)}
            disabled={zoomPercent <= MIN_ZOOM_PERCENT}
            title="缩小显示比例"
            aria-label="缩小显示比例"
            className="w-6 h-6 rounded flex items-center justify-center hover:bg-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Minus size={12} />
          </button>
          <input
            type="range"
            min={MIN_ZOOM_PERCENT}
            max={MAX_ZOOM_PERCENT}
            step={5}
            value={zoomPercent}
            onChange={(e) => setZoomPercent(Number(e.target.value))}
            aria-label="显示比例滑杆"
            title={`显示比例 ${zoomPercent}%`}
            className="w-28 h-1 accent-primary cursor-pointer"
          />
          <button
            type="button"
            onClick={() => adjustZoom(ZOOM_STEP_PERCENT)}
            disabled={zoomPercent >= MAX_ZOOM_PERCENT}
            title="放大显示比例"
            aria-label="放大显示比例"
            className="w-6 h-6 rounded flex items-center justify-center hover:bg-muted disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            onClick={() => setZoomPercent(100)}
            title="点击重置为 100%"
            className="w-11 h-6 rounded hover:bg-muted text-[12px] font-medium font-mono text-foreground text-center cursor-pointer"
          >
            {zoomPercent}%
          </button>
        </div>
      </div>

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