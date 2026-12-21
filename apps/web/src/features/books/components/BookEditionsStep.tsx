import { MAX_EDITIONS_PER_BOOK } from '@yunpu/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  Globe,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useProjectId } from '../../../hooks/useProjectId';
import { errorMessage } from '../../../lib/api';
import { downloadBlob } from '../../../lib/browserFileActions';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { useBookActions, useBookEditionsQuery } from '../queries';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
} from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import { generateBookPdfBlob } from '../domain/bookPdfGenerator';
import type {
  BookEdition,
  BookEditionSummary,
  BookRecord,
} from '../types';
import { BookCoverThumb } from './BookCoverThumb';
import { HelpTipButton } from './HelpTipButton';

const EMPTY_EDITIONS: BookEditionSummary[] = [];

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

export const BookEditionsStep: React.FC<BookEditionsStepProps> = ({
  book,
  resolvedHall,
  auditIssues = [],
  onGenerateNewEdition,
  onPrevStep,
}) => {
  const activeProjectId = useProjectId();
  const {
    deleteEdition,
    setEditionPublished,
    uploadEditionPdf,
    loadEditionDetail,
  } = useBookActions(activeProjectId);
  const { data: editions = EMPTY_EDITIONS } = useBookEditionsQuery(
    activeProjectId,
    book.id,
  );

  const [deleteTarget, setDeleteTarget] = useState<BookEditionSummary | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishingStage, setPublishingStage] = useState<string>('');
  const [syncingPdfId, setSyncingPdfId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string>('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pdfBlobCacheRef = useRef<Map<string, Blob>>(new Map());

  useEffect(() => {
    const cache = pdfBlobCacheRef.current;
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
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

  const atLimit = editions.length >= MAX_EDITIONS_PER_BOOK;

  const handleGenerate = async () => {
    if (generating || atLimit) return;
    setGenerating(true);
    try {
      const created = await onGenerateNewEdition({ publishToMobile: false });
      if (created) {
        notify('已生成新版本');
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenFlipReader = (edition: BookEditionSummary) => {
    const url = `/book-reader/${encodeURIComponent(activeProjectId)}/${encodeURIComponent(book.id)}/${encodeURIComponent(edition.id)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const ensurePdfBlob = async (edition: BookEditionSummary): Promise<Blob> => {
    let blob = pdfBlobCacheRef.current.get(edition.id);
    if (!blob) {
      const fullEdition = await loadEditionDetail(book.id, edition.id);
      const result = await generateBookPdfBlob(book, fullEdition, {
        mode: 'print',
        resolvedHall,
      });
      blob = result.blob;
      pdfBlobCacheRef.current.set(edition.id, blob);
    }
    return blob;
  };

  const handleDownloadPdf = async (edition: BookEditionSummary) => {
    if (downloadingId) return;
    setDownloadingId(edition.id);
    try {
      const blob = await ensurePdfBlob(edition);
      downloadBlob(
        blob,
        `${book.bookName}-${edition.createdAt.slice(0, 10)}.pdf`,
      );
      notify('已开始下载 PDF');
    } catch (err) {
      notify(`导出 PDF 失败：${errorMessage(err)}`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleTogglePublish = async (edition: BookEditionSummary) => {
    if (publishingId || syncingPdfId) return;
    const nextPublished = !edition.publishedAt;
    setPublishingId(edition.id);
    setPublishingStage(nextPublished && !edition.hasPdf ? '生成 PDF 中…' : '处理中…');
    try {
      if (nextPublished && !edition.hasPdf) {
        const blob = await ensurePdfBlob(edition);
        setPublishingStage('上传 PDF 中…');
        await uploadEditionPdf(book.id, edition.id, blob);
      }
      setPublishingStage('处理中…');
      await setEditionPublished(book.id, edition.id, nextPublished);
      notify(nextPublished ? '已发布，小程序端可在线预览' : '已取消发布');
    } catch (err) {
      notify(`更新发布状态失败：${errorMessage(err)}`);
    } finally {
      setPublishingId(null);
      setPublishingStage('');
    }
  };

  const handleSyncPdf = async (edition: BookEditionSummary) => {
    if (publishingId || syncingPdfId) return;
    setSyncingPdfId(edition.id);
    try {
      const blob = await ensurePdfBlob(edition);
      await uploadEditionPdf(book.id, edition.id, blob);
      notify('已补传移动端 PDF');
    } catch (err) {
      notify(`补传 PDF 失败：${errorMessage(err)}`);
    } finally {
      setSyncingPdfId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const removedId = deleteTarget.id;
      await deleteEdition(book.id, removedId);
      pdfBlobCacheRef.current.delete(removedId);
      notify('已删除谱书版本');
      setDeleteTarget(null);
    } catch (err) {
      notify(`删除谱书版本失败：${errorMessage(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      data-testid="book-editions-step"
      className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6"
    >
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
            <h2 className="yp-h2 text-foreground truncate">
              {book.bookName} · 谱书版本
            </h2>
            <span className="text-[13px] font-medium text-muted-foreground tabular-nums shrink-0">
              {editions.length} / {MAX_EDITIONS_PER_BOOK}
            </span>
            {atLimit && (
              <span className="text-[12px] font-medium text-amber-700 dark:text-amber-300 shrink-0">
                已达 {MAX_EDITIONS_PER_BOOK} 份上限，请删除旧版本后再生成
              </span>
            )}
            {auditIssues.length > 0 && (
              <span className="text-[12px] text-amber-700 dark:text-amber-300 font-medium shrink-0">
                {auditIssues.length} 篇谱文未定稿
              </span>
            )}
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onPrevStep}
              className="yp-touch-target gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft size={13} />
              <span>上一步</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={generating || atLimit}
              data-testid="generate-edition-button"
              className="yp-touch-target gap-1.5 whitespace-nowrap shrink-0"
            >
              <Sparkles size={14} />
              <span>{generating ? '生成中…' : '生成新版本'}</span>
            </Button>
          </div>
        </div>

        {/* Edition Cards */}
        {editions.length > 0 ? (
          <div className="space-y-3">
            {editions.map((edition, idx) => {
              const published = Boolean(edition.publishedAt);
              const missingPublishedPdf = published && !edition.hasPdf;
              const isPublishing = publishingId === edition.id;
              const isSyncingPdf = syncingPdfId === edition.id;
              const isDownloading = downloadingId === edition.id;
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
                          版本 #{editions.length - idx}
                        </span>
                        <span className="text-[12px] text-muted-foreground">
                          · {BINDING_LABELS[edition.bindingStyle]} ·{' '}
                          {LINEAGE_STYLE_LABELS[edition.lineageStyle]}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[12px] font-medium ${
                            published
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {published && <CheckCircle2 size={11} />}
                          <span>{published ? '已发布' : '未发布'}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground tabular-nums">
                        <span>{PAPER_SIZE_LABELS[edition.paperSize]}</span>
                        <span>{edition.pageCount} 页</span>
                        <span className="inline-flex items-center gap-1">
                          <span>{edition.memberCount} 人</span>
                          <HelpTipButton tipKey="book-member-count" />
                        </span>
                        <span>{edition.wordCount.toLocaleString()} 字</span>
                      </div>

                      <div className="text-[12px] text-muted-foreground font-mono tabular-nums">
                        生成：{edition.createdAt}
                        {edition.publishedAt && (
                          <span className="ml-3 font-sans">
                            发布：{edition.publishedAt}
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
                      onClick={() => handleOpenFlipReader(edition)}
                      data-testid={`edition-preview-pdf-button-${edition.id}`}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      <Eye size={13} />
                      <span>在线预览</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleDownloadPdf(edition)}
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
                    {missingPublishedPdf && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleSyncPdf(edition)}
                        disabled={Boolean(syncingPdfId || publishingId)}
                        title="历史已发布版本尚未生成移动端 PDF，点击补传后小程序可直接预览"
                        data-testid={`edition-sync-pdf-button-${edition.id}`}
                        className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                      >
                        {isSyncingPdf ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Upload size={13} />
                        )}
                        <span>{isSyncingPdf ? '补传中…' : '补传 PDF'}</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant={published ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => void handleTogglePublish(edition)}
                      disabled={Boolean(publishingId || syncingPdfId)}
                      aria-pressed={published}
                      title={
                        published
                          ? '点击取消发布，小程序端将不再显示此版本'
                          : '发布并生成移动端 PDF，小程序端可在线预览此版本'
                      }
                      data-testid={`edition-publish-toggle-${edition.id}`}
                      className={`yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap ${
                        published
                          ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300'
                          : ''
                      }`}
                    >
                      {isPublishing ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : published ? (
                        <CheckCircle2 size={13} />
                      ) : (
                        <Globe size={13} />
                      )}
                      <span>
                        {isPublishing
                          ? publishingStage || '处理中…'
                          : published
                            ? '已发布'
                            : '发布'}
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
            <p className="text-[13px] text-muted-foreground">暂无谱书版本</p>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={generating}
              className="yp-touch-target gap-1.5"
            >
              <Sparkles size={14} />
              <span>{generating ? '生成中…' : '生成第一个版本'}</span>
            </Button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除谱书版本"
        description={`确定删除生成于 ${deleteTarget?.createdAt || ''} 的谱书版本吗？`}
        confirmLabel={deleting ? '删除中…' : '确认删除'}
        pending={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
