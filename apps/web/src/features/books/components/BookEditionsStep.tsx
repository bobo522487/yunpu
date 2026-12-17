import { MAX_EDITIONS_PER_BOOK } from '@yunpu/shared';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useProjectId } from '../../../hooks/useProjectId';
import { errorMessage } from '../../../lib/api';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
} from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import { generateBookPdfBlob } from '../domain/bookPdfGenerator';
import { useBookActions, useBookEditionsQuery } from '../queries';
import type { BookEdition, BookRecord } from '../types';
import { BookPdfPreviewPane } from './BookPdfPreviewPane';
import { HelpTipButton } from './HelpTipButton';

const EMPTY_EDITIONS: BookEdition[] = [];

export interface GenerateEditionOptions {
  publishToMobile: boolean;
}

interface BookEditionsStepProps {
  book: BookRecord;
  resolvedHall?: string;
  auditIssues?: BookArticleAuditIssue[];
  onGenerateNewEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
  onPrevStep: () => void;
}

function triggerBlobDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * 第三步「生成谱书」工作台（ADR-0110）：
 * 左侧管理谱书版本与生成控制，右侧直接在页面内嵌入真实 PDF 阅读器。
 */
export const BookEditionsStep: React.FC<BookEditionsStepProps> = ({
  book,
  resolvedHall,
  auditIssues = [],
  onGenerateNewEdition,
  onPrevStep,
}) => {
  const activeProjectId = useProjectId();
  const { deleteEdition, finalizeEditionPrint, setEditionPublished } =
    useBookActions(activeProjectId);
  const { data: editions = EMPTY_EDITIONS } = useBookEditionsQuery(
    activeProjectId,
    book.id,
  );

  const [selectedEditionId, setSelectedEditionId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BookEdition | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [publishToMobile, setPublishToMobile] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [printTarget, setPrintTarget] = useState<BookEdition | null>(null);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string>('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Embedded real PDF state
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfRendering, setPdfRendering] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [renderNonce, setRenderNonce] = useState(0);

  const pdfBlobCacheRef = useRef<Map<string, Blob>>(new Map());
  const activeObjectUrlRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    },
    [],
  );

  const notify = (msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setActionToast((curr) => (curr === msg ? '' : curr));
    }, 3200);
  };

  const activeEdition = useMemo(() => {
    if (editions.length === 0) return null;
    if (selectedEditionId) {
      const matched = editions.find((e) => e.id === selectedEditionId);
      if (matched) return matched;
    }
    return editions[0];
  }, [editions, selectedEditionId]);

  const activeEditionNumber = useMemo(() => {
    if (!activeEdition) return undefined;
    const idx = editions.findIndex((e) => e.id === activeEdition.id);
    return idx >= 0 ? editions.length - idx : undefined;
  }, [editions, activeEdition]);

  const setActivePdfBlob = useCallback((blob: Blob | null) => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    if (!blob) {
      setPdfUrl(null);
      return;
    }
    const nextUrl = URL.createObjectURL(blob);
    activeObjectUrlRef.current = nextUrl;
    setPdfUrl(nextUrl);
  }, []);

  // Automatically build/load real PDF whenever activeEdition changes
  useEffect(() => {
    if (!activeEdition) {
      setActivePdfBlob(null);
      setPdfError(null);
      setPdfProgress(null);
      setPdfRendering(false);
      return;
    }

    const cacheKey = `${activeEdition.id}:${renderNonce}`;
    const cached = pdfBlobCacheRef.current.get(cacheKey);
    if (cached) {
      setPdfError(null);
      setPdfRendering(false);
      setActivePdfBlob(cached);
      return;
    }

    const controller = new AbortController();
    setPdfRendering(true);
    setPdfError(null);
    setPdfProgress({ current: 0, total: activeEdition.pages.length });

    void generateBookPdfBlob(book, activeEdition, {
      mode: 'proof',
      resolvedHall,
      signal: controller.signal,
      onProgress: (current, total) => {
        if (!controller.signal.aborted) {
          setPdfProgress({ current, total });
        }
      },
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        pdfBlobCacheRef.current.set(cacheKey, res.blob);
        setActivePdfBlob(res.blob);
        setPdfRendering(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setPdfError(errorMessage(err));
        setPdfRendering(false);
      });

    return () => {
      controller.abort();
    };
  }, [activeEdition, book, resolvedHall, renderNonce, setActivePdfBlob]);

  const atLimit = editions.length >= MAX_EDITIONS_PER_BOOK;

  const handleGenerate = async () => {
    if (generating || atLimit) return;
    setGenerating(true);
    try {
      const created = await onGenerateNewEdition({ publishToMobile });
      if (created) {
        setSelectedEditionId(created.id);
        notify(
          publishToMobile
            ? '已生成新谱书版本并同步到手机端'
            : '已生成新谱书版本，正在渲染 PDF',
        );
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleRegeneratePdf = () => {
    if (!activeEdition) return;
    pdfBlobCacheRef.current.delete(`${activeEdition.id}:${renderNonce}`);
    setRenderNonce((n) => n + 1);
  };

  const handleDownloadPdf = () => {
    if (!activeEdition) return;
    const blob = pdfBlobCacheRef.current.get(`${activeEdition.id}:${renderNonce}`);
    if (!blob) return;
    const datePart = activeEdition.createdAt.slice(0, 10) || 'latest';
    triggerBlobDownload(`${book.bookName}-校对版-${datePart}.pdf`, blob);
    notify('已开始下载谱书 PDF');
  };

  const handleRequestPrint = (edition: BookEdition) => {
    setPrintError(null);
    setPrintTarget(edition);
  };

  const handleConfirmPrint = async () => {
    if (!printTarget || printingId) return;
    setPrintingId(printTarget.id);
    setPrintError(null);
    try {
      await finalizeEditionPrint(book.id, printTarget.id);
      const res = await generateBookPdfBlob(book, printTarget, {
        mode: 'print',
        resolvedHall,
      });
      const datePart = printTarget.createdAt.slice(0, 10) || 'print';
      triggerBlobDownload(`${book.bookName}-高清印刷版-${datePart}.pdf`, res.blob);
      notify('已定稿并开始下载高清印刷版 PDF');
      setPrintTarget(null);
    } catch (err) {
      setPrintError(errorMessage(err));
    } finally {
      setPrintingId(null);
    }
  };

  const handleTogglePublish = async (edition: BookEdition) => {
    if (publishingId) return;
    const nextPublished = !edition.publishedAt;
    setPublishingId(edition.id);
    try {
      await setEditionPublished(book.id, edition.id, nextPublished);
      notify(
        nextPublished
          ? '已同步该谱书版本到手机端'
          : '已取消该谱书版本的手机端同步',
      );
    } catch (err) {
      notify(`更新手机端同步状态失败：${errorMessage(err)}`);
    } finally {
      setPublishingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const deletedId = deleteTarget.id;
      await deleteEdition(book.id, deletedId);
      if (selectedEditionId === deletedId) {
        setSelectedEditionId(null);
      }
      notify('已删除谱书版本');
      setDeleteTarget(null);
    } catch (err) {
      notify(`删除谱书版本失败：${errorMessage(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  const printDescription = printTarget
    ? `将定稿并生成高分辨率印刷版 PDF（生成于 ${printTarget.createdAt}，共 ${printTarget.pageCount} 页）。定稿仅更新版本状态，不会收取费用，也不会自动同步到手机端。${
        printError ? `\n上次操作失败：${printError}，可点击下方按钮重试。` : ''
      }`
    : '';

  return (
    <div
      data-testid="book-editions-step"
      className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-background"
    >
      {/* 左侧：生成控制与谱书版本列表 */}
      <aside className="w-full lg:w-[348px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[14px] font-semibold text-foreground truncate">
              谱书版本
            </h2>
            <span className="text-[12px] font-medium text-muted-foreground tabular-nums shrink-0">
              {editions.length} / {MAX_EDITIONS_PER_BOOK}
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPrevStep}
            className="yp-touch-target h-7 px-2 gap-1 text-[12px] whitespace-nowrap shrink-0"
          >
            <ArrowLeft size={12} />
            <span>上一步</span>
          </Button>
        </div>

        {/* 生成新版本操作区 */}
        <div className="p-3.5 border-b border-border bg-[var(--surface-subtle)]/60 space-y-2.5 shrink-0">
          {auditIssues.length > 0 && (
            <p className="text-[12px] text-amber-700 dark:text-amber-300 font-medium">
              有 {auditIssues.length} 篇谱文尚未定稿或已删除
            </p>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="yp-touch-target inline-flex items-center gap-1.5 text-[12px] text-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={publishToMobile}
                onChange={(e) => setPublishToMobile(e.target.checked)}
                className="cursor-pointer"
              />
              <span className="inline-flex items-center gap-1">
                <Smartphone size={12} />
                同步到手机端
              </span>
            </label>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={generating || atLimit}
              data-testid="generate-edition-button"
              className="yp-touch-target h-8 gap-1.5 whitespace-nowrap shrink-0"
            >
              <Sparkles size={13} />
              <span>{generating ? '正在生成…' : '生成谱书 PDF'}</span>
            </Button>
          </div>

          {atLimit ? (
            <p className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
              已达 {MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧谱书版本后再生成。
            </p>
          ) : (
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              每次生成会固化当前目录与版式为独立快照（最多保留 {MAX_EDITIONS_PER_BOOK} 份），右侧实时加载真实 PDF 供阅览与下载。
            </p>
          )}

          {actionToast && (
            <div
              role="status"
              aria-live="polite"
              className="text-[12px] text-primary font-medium"
            >
              {actionToast}
            </div>
          )}
        </div>

        {/* 版本列表 */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
          {editions.length > 0 ? (
            editions.map((edition, idx) => {
              const published = Boolean(edition.publishedAt);
              const finalized = edition.printStatus === 'finalized';
              const isPublishing = publishingId === edition.id;
              const selected = activeEdition?.id === edition.id;
              return (
                <div
                  key={edition.id}
                  data-testid={`book-edition-card-${edition.id}`}
                  onClick={() => setSelectedEditionId(edition.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedEditionId(edition.id);
                    }
                  }}
                  className={`rounded-xl border p-3 space-y-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20'
                      : 'border-border bg-background hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-[13px] font-semibold text-foreground">
                        谱书版本 #{editions.length - idx}
                      </span>
                      {finalized && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/10 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 size={11} />
                          <span>已定稿</span>
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[12px] font-medium ${
                          published
                            ? 'bg-primary/10 text-primary'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <Smartphone size={10} />
                        <span>{published ? '已同步手机端' : '未同步手机端'}</span>
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="删除谱书版本"
                      aria-label="删除谱书版本"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(edition);
                      }}
                      className="yp-touch-target h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>

                  <div className="text-[12px] text-muted-foreground tabular-nums space-y-0.5">
                    <div>
                      {BINDING_LABELS[edition.bindingStyle]} ·{' '}
                      {LINEAGE_STYLE_LABELS[edition.lineageStyle]} ·{' '}
                      {PAPER_SIZE_LABELS[edition.paperSize]}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span>{edition.pageCount} 页</span>
                      <span className="inline-flex items-center gap-0.5">
                        <span>{edition.memberCount} 人</span>
                        <HelpTipButton tipKey="book-member-count" />
                      </span>
                      <span>{edition.wordCount.toLocaleString()} 字</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60">
                    <span className="text-[12px] text-muted-foreground font-mono tabular-nums truncate">
                      {edition.createdAt}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleTogglePublish(edition);
                      }}
                      disabled={isPublishing}
                      aria-pressed={published}
                      data-testid={`edition-publish-toggle-${edition.id}`}
                      className="yp-touch-target inline-flex items-center gap-1 h-6 px-2 rounded border border-border bg-card text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Smartphone size={10} />
                      <span>
                        {isPublishing
                          ? '处理中…'
                          : published
                            ? '取消同步'
                            : '同步到手机端'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-background/60 py-10 px-4 text-center text-[12px] text-muted-foreground">
              暂无历史版本，点击上方「生成谱书 PDF」即可创建第一份谱书。
            </div>
          )}
        </div>
      </aside>

      {/* 右侧：页面内直接嵌入真实 PDF 阅读器 */}
      <main className="flex-1 min-w-0 min-h-[520px] lg:min-h-0 flex flex-col overflow-hidden">
        <BookPdfPreviewPane
          book={book}
          edition={activeEdition}
          editionNumber={activeEditionNumber}
          pdfUrl={pdfUrl}
          rendering={pdfRendering}
          progress={pdfProgress}
          error={pdfError}
          printing={Boolean(activeEdition && printingId === activeEdition.id)}
          generatingEdition={generating}
          atLimit={atLimit}
          onRegeneratePdf={handleRegeneratePdf}
          onDownloadPdf={handleDownloadPdf}
          onRequestPrint={() => {
            if (activeEdition) handleRequestPrint(activeEdition);
          }}
          onGenerateFirstEdition={() => void handleGenerate()}
        />
      </main>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除谱书版本"
        description={`确定要删除生成于 ${deleteTarget?.createdAt || ''} 的谱书版本快照吗？删除后不会影响当前目录编排与版式设置。`}
        confirmLabel={deleting ? '删除中…' : '确认删除'}
        pending={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />

      <ConfirmDialog
        open={Boolean(printTarget)}
        title="定稿并下载高清印刷版 PDF"
        description={printDescription}
        confirmLabel={
          printingId
            ? '生成中…'
            : printError
              ? '重试生成并下载'
              : '确认并下载 PDF'
        }
        pending={Boolean(printingId)}
        onCancel={() => {
          if (!printingId) {
            setPrintTarget(null);
            setPrintError(null);
          }
        }}
        onConfirm={() => void handleConfirmPrint()}
      />
    </div>
  );
};
