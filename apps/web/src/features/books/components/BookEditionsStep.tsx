import { MAX_EDITIONS_PER_BOOK } from '@yunpu/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  Info,
  Loader2,
  Printer,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useProjectId } from '../../../hooks/useProjectId';
import { errorMessage } from '../../../lib/api';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { useBookActions, useBookEditionsQuery } from '../queries';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
} from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import { generateBookPdfBlob } from '../domain/bookPdfGenerator';
import type { BookEdition, BookRecord } from '../types';
import { BookCoverThumb } from './BookCoverThumb';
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

interface BookPdfProgress {
  current: number;
  total: number;
}

interface CachedPdfEntry {
  blob: Blob;
  url: string;
}

function triggerPdfDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeHtmlText(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function writePreviewLoadingDocument(win: Window, bookName: string) {
  try {
    const safeTitle = escapeHtmlText(bookName || '谱书');
    win.document.open();
    win.document.write(
      `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8" /><title>${safeTitle} · PDF 预览</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#262626;color:#f5f5f4;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}.box{text-align:center;padding:24px 32px;border-radius:12px;background:#1c1917;border:1px solid #44403c}.title{font-size:15px;font-weight:600;margin-bottom:8px}.sub{font-size:13px;color:#a8a29e}</style></head><body><div class="box"><div class="title">正在生成《${safeTitle}》PDF 文档…</div><div class="sub">请稍候，生成完成后将自动在此窗口打开 PDF 查看器</div></div></body></html>`,
    );
    win.document.close();
  } catch {
    // 忽略跨源或浏览器限制，后续仍会跳转至 Blob URL
  }
}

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

  const [deleteTarget, setDeleteTarget] = useState<BookEdition | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [publishToMobile, setPublishToMobile] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [previewProgress, setPreviewProgress] =
    useState<BookPdfProgress | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [printTarget, setPrintTarget] = useState<BookEdition | null>(null);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string>('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pdfCacheRef = useRef<Map<string, CachedPdfEntry>>(new Map());

  useEffect(() => {
    const cache = pdfCacheRef.current;
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      for (const entry of cache.values()) {
        URL.revokeObjectURL(entry.url);
      }
      cache.clear();
    };
  }, []);

  const notify = useCallback((msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setActionToast((curr) => (curr === msg ? '' : curr));
    }, 3600);
  }, []);

  const getOrBuildPreviewPdf = useCallback(
    async (
      edition: BookEdition,
      onProgress?: (progress: BookPdfProgress) => void,
    ): Promise<CachedPdfEntry> => {
      const cached = pdfCacheRef.current.get(edition.id);
      if (cached) return cached;
      const result = await generateBookPdfBlob(book, edition, {
        mode: 'proof',
        resolvedHall,
        onProgress: onProgress
          ? (current, total) => onProgress({ current, total })
          : undefined,
      });
      const url = URL.createObjectURL(result.blob);
      const entry: CachedPdfEntry = { blob: result.blob, url };
      pdfCacheRef.current.set(edition.id, entry);
      return entry;
    },
    [book, resolvedHall],
  );

  const atLimit = editions.length >= MAX_EDITIONS_PER_BOOK;

  const handleGenerate = async () => {
    if (generating || atLimit) return;
    setGenerating(true);
    try {
      const created = await onGenerateNewEdition({ publishToMobile });
      if (created) {
        notify(
          publishToMobile
            ? '已生成谱书版本并同步到手机端，点击「在线预览」可在新窗口查看 PDF'
            : '已生成谱书版本，点击「在线预览」可在新窗口查看 PDF',
        );
      }
    } finally {
      setGenerating(false);
    }
  };

  const handlePreviewPdf = async (edition: BookEdition) => {
    if (previewingId) return;
    const cached = pdfCacheRef.current.get(edition.id);
    if (cached) {
      const win = window.open(`${cached.url}#view=FitH`, '_blank', 'noopener');
      if (!win) {
        notify('浏览器拦截了新窗口，请允许弹窗后重试，或点击「下载 PDF」');
      }
      return;
    }

    // 必须在点击事件同步栈内先打开新窗口，避免异步生成完成后被浏览器拦截弹窗。
    const previewWin = window.open('', '_blank');
    if (previewWin) {
      writePreviewLoadingDocument(previewWin, book.bookName);
    }

    setPreviewingId(edition.id);
    setPreviewProgress({ current: 0, total: edition.pages.length || 1 });
    try {
      const entry = await getOrBuildPreviewPdf(edition, (p) =>
        setPreviewProgress(p),
      );
      if (previewWin && !previewWin.closed) {
        previewWin.location.replace(`${entry.url}#view=FitH`);
      } else {
        notify('PDF 已生成，但浏览器拦截了新窗口；请允许弹窗后重试或点击「下载 PDF」');
      }
    } catch (err) {
      if (previewWin && !previewWin.closed) {
        previewWin.close();
      }
      notify(`生成 PDF 预览失败：${errorMessage(err)}`);
    } finally {
      setPreviewingId(null);
      setPreviewProgress(null);
    }
  };

  const handleDownloadProof = async (edition: BookEdition) => {
    if (downloadingId) return;
    setDownloadingId(edition.id);
    try {
      const entry = await getOrBuildPreviewPdf(edition);
      triggerPdfDownload(
        `${book.bookName}-校对稿-${edition.createdAt.slice(0, 10)}.pdf`,
        entry.blob,
      );
      notify('已导出谱书 PDF 校对稿');
    } catch (err) {
      notify(`导出 PDF 失败：${errorMessage(err)}`);
    } finally {
      setDownloadingId(null);
    }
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
      // 必须先等待定稿状态成功落库，再生成并下载高清印刷 PDF（ADR-0099 / ADR-0110）。
      await finalizeEditionPrint(book.id, printTarget.id);
      const { blob } = await generateBookPdfBlob(book, printTarget, {
        mode: 'print',
        resolvedHall,
      });
      triggerPdfDownload(
        `${book.bookName}-高清印刷版-${printTarget.createdAt.slice(0, 10)}.pdf`,
        blob,
      );
      notify('已定稿谱书版本并开始下载高清印刷 PDF');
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
      const removedId = deleteTarget.id;
      await deleteEdition(book.id, removedId);
      const cached = pdfCacheRef.current.get(removedId);
      if (cached) {
        URL.revokeObjectURL(cached.url);
        pdfCacheRef.current.delete(removedId);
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
    ? `将定稿并生成下载 ${printTarget.createdAt} 谱书版本的高清印刷 PDF（共 ${printTarget.pageCount} 页）。定稿仅更新版本状态，不会收取费用，也不会自动同步到手机端。${
        printError ? `\n上次操作失败：${printError}，可点击下方按钮重试。` : ''
      }`
    : '';

  return (
    <div
      data-testid="book-editions-step"
      className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6"
    >
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            <h2 className="yp-h2 text-foreground truncate">
              {book.bookName} · 谱书版本
            </h2>
            <span className="text-[13px] font-medium text-muted-foreground tabular-nums shrink-0">
              {editions.length} / {MAX_EDITIONS_PER_BOOK}
            </span>
            {actionToast && (
              <span
                role="status"
                aria-live="polite"
                className="text-[12px] text-primary font-medium truncate"
              >
                {actionToast}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {auditIssues.length > 0 && (
              <span className="text-[12px] text-amber-700 dark:text-amber-300 font-medium">
                有 {auditIssues.length} 篇谱文尚未定稿或已删除
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onPrevStep}
              className="yp-touch-target gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft size={13} />
              <span>上一步：设置版式</span>
            </Button>
          </div>
        </div>

        {/* Generation Controls */}
        <div className="rounded-xl border border-border bg-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <h3 className="text-[13px] font-semibold text-foreground">
              生成新谱书版本
            </h3>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              每次生成都会依据当前目录编排、谱文正文、谱系范围与版式参数固化为独立快照（单本谱书最多保留{' '}
              {MAX_EDITIONS_PER_BOOK} 份谱书版本），可随时在新窗口在线预览或导出 PDF 文档。
            </p>
            {atLimit && (
              <p className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
                已达 {MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧谱书版本后再生成。
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
            <label className="yp-touch-target inline-flex items-center gap-2 text-[12px] text-foreground cursor-pointer select-none">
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
              className="yp-touch-target gap-1.5 whitespace-nowrap shrink-0"
            >
              <Sparkles size={14} />
              <span>{generating ? '正在生成…' : '生成谱书版本'}</span>
            </Button>
          </div>
        </div>
        <p className="text-[12px] leading-relaxed text-muted-foreground -mt-2">
          勾选「同步到手机端」后，本次生成的谱书版本会显示在小程序「查看谱书」里；生成或定稿印刷版不会自动同步。
        </p>

        {/* Notice Banner */}
        <div className="rounded-xl border border-border bg-[var(--surface-subtle)] px-4 py-3 flex items-start gap-2.5 text-[12px] text-muted-foreground">
          <Info size={15} className="text-primary shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            每份谱书版本都是生成那一刻的定稿快照，互不覆盖。点击「在线预览」将在浏览器新窗口打开真实 PDF 查看器，支持缩放、跳页与打印。
          </p>
        </div>

        {/* Edition Cards */}
        {editions.length > 0 ? (
          <div className="space-y-3.5">
            {editions.map((edition, idx) => {
              const published = Boolean(edition.publishedAt);
              const finalized = edition.printStatus === 'finalized';
              const isPublishing = publishingId === edition.id;
              const isPreviewing = previewingId === edition.id;
              const isDownloading = downloadingId === edition.id;
              const previewPct =
                isPreviewing && previewProgress && previewProgress.total > 0
                  ? Math.round(
                      (previewProgress.current / previewProgress.total) * 100,
                    )
                  : null;
              return (
                <div
                  key={edition.id}
                  data-testid={`book-edition-card-${edition.id}`}
                  className="rounded-xl border border-border bg-card p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
                >
                  <div className="flex flex-col sm:flex-row items-start gap-4 min-w-0">
                    <BookCoverThumb book={book} edition={edition} size="md" />

                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-foreground">
                          谱书版本 #{editions.length - idx}
                        </span>
                        <span className="text-[12px] text-muted-foreground">
                          · {BINDING_LABELS[edition.bindingStyle]} ·{' '}
                          {LINEAGE_STYLE_LABELS[edition.lineageStyle]}
                        </span>
                        {finalized && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 size={12} />
                            <span>已定稿</span>
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[12px] font-medium ${
                            published
                              ? 'bg-primary/10 text-primary'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          <Smartphone size={11} />
                          <span>{published ? '已同步手机端' : '未同步手机端'}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground tabular-nums">
                        <span>
                          尺寸规格：{PAPER_SIZE_LABELS[edition.paperSize]}
                        </span>
                        <span>总页数：{edition.pageCount} 页</span>
                        <span className="inline-flex items-center gap-1">
                          <span>谱系人数：{edition.memberCount} 人</span>
                          <HelpTipButton tipKey="book-member-count" />
                        </span>
                        <span className="inline-flex items-center gap-2">
                          <span>
                            总字数：{edition.wordCount.toLocaleString()} 字
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleTogglePublish(edition)}
                            disabled={isPublishing}
                            aria-pressed={published}
                            data-testid={`edition-publish-toggle-${edition.id}`}
                            className="yp-touch-target inline-flex items-center gap-1 h-6 px-2 rounded border border-border bg-background text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Smartphone size={11} />
                            <span>
                              {isPublishing
                                ? '处理中…'
                                : published
                                  ? '取消同步'
                                  : '同步到手机端'}
                            </span>
                          </button>
                        </span>
                      </div>

                      <div className="text-[12px] text-muted-foreground font-mono tabular-nums">
                        生成时间：{edition.createdAt}
                        {edition.publishedAt && (
                          <span className="ml-3 font-sans">
                            最近同步：{edition.publishedAt}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 md:justify-end">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handlePreviewPdf(edition)}
                      disabled={Boolean(previewingId)}
                      data-testid={`edition-preview-pdf-button-${edition.id}`}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      {isPreviewing ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Eye size={13} />
                      )}
                      <span>
                        {isPreviewing
                          ? previewPct !== null
                            ? `生成 PDF ${previewPct}%`
                            : '生成 PDF 中…'
                          : '在线预览'}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleDownloadProof(edition)}
                      disabled={Boolean(downloadingId)}
                      data-testid={`edition-download-pdf-button-${edition.id}`}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      {isDownloading ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Download size={13} />
                      )}
                      <span>{isDownloading ? '导出中…' : '下载 PDF'}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleRequestPrint(edition)}
                      disabled={printingId === edition.id}
                      data-testid={`edition-print-button-${edition.id}`}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      <Printer size={13} />
                      <span>
                        {printingId === edition.id
                          ? '生成中…'
                          : finalized
                            ? '下载高清印刷 PDF'
                            : '生成高清印刷 PDF'}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="删除谱书版本"
                      aria-label="删除谱书版本"
                      onClick={() => setDeleteTarget(edition)}
                      className="yp-touch-target h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-card/60 py-14 px-6 text-center space-y-3">
            <p className="text-[13px] text-muted-foreground">
              当前谱书尚未生成谱书版本，点击上方「生成谱书版本」即可固化为可在线预览与下载的 PDF 快照。
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={generating}
              className="yp-touch-target gap-1.5"
            >
              <Sparkles size={14} />
              <span>
                {generating ? '正在生成…' : '立即生成第一份谱书版本'}
              </span>
            </Button>
          </div>
        )}
      </div>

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
        title="生成高清印刷 PDF"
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
