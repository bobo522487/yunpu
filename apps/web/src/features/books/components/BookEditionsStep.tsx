import { getFontLabel } from '@yunpu/book-engine';
import {
  isEditionLayoutStale,
  MAX_EDITIONS_PER_BOOK,
  type BookPrintFallbackGlyphDto,
  type BookPrintMissingImageDto,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Globe,
  Loader2,
  MoreHorizontal,
  Printer,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useProjectId } from '../../../hooks/useProjectId';
import { errorMessage } from '../../../lib/api';
import { downloadBlob } from '../../../lib/browserFileActions';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { formatEditionTimestamp } from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import { useBookEditionExport } from '../hooks/useBookEditionExport';
import { useBookActions, useBookEditionsQuery } from '../queries';
import type {
  BookEdition,
  BookEditionSummary,
  BookLayoutConfig,
  BookRecord,
} from '../types';

const EMPTY_EDITIONS: BookEditionSummary[] = [];

function formatPrintFontRole(role: string): string {
  return getFontLabel(role);
}

export interface GenerateEditionOptions {
  publishToMobile: boolean;
}

interface BookEditionsStepProps {
  book: BookRecord;
  resolvedHall?: string;
  currentBookLayout?: BookLayoutConfig;
  currentFamilyLayout?: FamilyLayoutConfigInput;
  auditIssues?: BookArticleAuditIssue[];
  onGenerateNewEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
  onPrevStep?: () => void;
}

/**
 * 紧凑型谱书历史版本列表（ADR-0173 / 2026-12-24 修订）：
 * - 移除重复标题、冗余「上一步」、重复封面缩略图与「附带裁切标记与套印准星」复选框；
 * - 每行仅呈现两行核心信息（#N + 必要状态徽标 / 页数 · 人数 · 本地时间）与「预览 + ⋯ 更多」。
 */
export const BookEditionsStep: React.FC<BookEditionsStepProps> = ({
  book,
  resolvedHall,
  currentBookLayout,
  currentFamilyLayout,
  auditIssues = [],
  onGenerateNewEdition,
}) => {
  const activeProjectId = useProjectId();
  const {
    deleteEdition,
    setEditionPublished,
    uploadEditionPdf,
    createEditionPrintJob,
    fetchEditionPrintJob,
    downloadEditionPrintPdf,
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
  const [syncingPdfStage, setSyncingPdfStage] = useState<string>('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingStage, setDownloadingStage] = useState<string>('');
  const [exportingPrintId, setExportingPrintId] = useState<string | null>(null);
  const [exportingPrintStage, setExportingPrintStage] = useState<string>('');
  const [actionToast, setActionToast] = useState<string>('');
  const [fallbackAudit, setFallbackAudit] = useState<{
    editionDate: string;
    glyphs: BookPrintFallbackGlyphDto[];
  } | null>(null);
  const [missingImagesAudit, setMissingImagesAudit] = useState<{
    editionDate: string;
    images: BookPrintMissingImageDto[];
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const {
    invalidatePdfCache,
    ensureLocalDigitalPdfBlob,
    runServerPdfExportJob,
    ensureSharedDigitalPdfForMobile,
  } = useBookEditionExport({
    book,
    resolvedHall,
    includeCropMarks: false,
    loadEditionDetail,
    createEditionPrintJob,
    fetchEditionPrintJob,
    uploadEditionPdf,
  });

  const notify = useCallback((message: string) => {
    if (!mountedRef.current) return;
    setActionToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setActionToast('');
    }, 3200);
  }, []);

  const atLimit = editions.length >= MAX_EDITIONS_PER_BOOK;
  const effectiveLayout = currentBookLayout ?? currentFamilyLayout;

  const handleGenerate = async () => {
    if (generating || atLimit) return;
    setGenerating(true);
    try {
      const created = await onGenerateNewEdition({ publishToMobile: false });
      if (created) notify('已保存快照');
    } finally {
      if (mountedRef.current) setGenerating(false);
    }
  };

  const handleOpenFlipReader = (edition: BookEditionSummary) => {
    const readerUrl = `/projects/${encodeURIComponent(activeProjectId)}/books/${encodeURIComponent(book.id)}/editions/${encodeURIComponent(edition.id)}/read`;
    window.open(readerUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadDigitalPdf = async (edition: BookEditionSummary) => {
    if (downloadingId) return;
    setDownloadingId(edition.id);
    setDownloadingStage('准备中…');
    try {
      const blob = await ensureLocalDigitalPdfBlob(
        edition,
        (current, total) => {
          if (mountedRef.current) {
            setDownloadingStage(`生成中 ${current}/${total}`);
          }
        },
      );
      if (!blob || !mountedRef.current) return;
      downloadBlob(
        blob,
        `${book.bookName}-电子版-${formatEditionTimestamp(edition.createdAt) || edition.id}.pdf`,
      );
      notify('已开始下载电子版');
    } catch (err) {
      if (mountedRef.current) {
        notify(`下载失败：${errorMessage(err)}`);
      }
    } finally {
      if (mountedRef.current) {
        setDownloadingId(null);
        setDownloadingStage('');
      }
    }
  };

  const handleExportPrintPdf = async (edition: BookEditionSummary) => {
    if (exportingPrintId) return;
    setExportingPrintId(edition.id);
    setExportingPrintStage('准备印刷稿…');
    try {
      const result = await runServerPdfExportJob(
        edition,
        'print',
        setExportingPrintStage,
      );
      if (!result || !mountedRef.current) return;
      const editionDate =
        formatEditionTimestamp(edition.createdAt) || edition.id;
      if (result.fallbackGlyphs && result.fallbackGlyphs.length > 0) {
        setFallbackAudit({
          editionDate,
          glyphs: result.fallbackGlyphs,
        });
      }
      if (result.missingImages && result.missingImages.length > 0) {
        setMissingImagesAudit({
          editionDate,
          images: result.missingImages,
        });
      }
      setExportingPrintStage('下载中…');
      const blob = await downloadEditionPrintPdf(book.id, edition.id);
      if (!blob || !mountedRef.current) return;
      downloadBlob(blob, `${book.bookName}-印刷版-${editionDate}.pdf`);
      notify('已开始下载印刷级 PDF');
    } catch (err) {
      if (mountedRef.current) {
        notify(`导出印刷级 PDF 失败：${errorMessage(err)}`);
      }
    } finally {
      if (mountedRef.current) {
        setExportingPrintId(null);
        setExportingPrintStage('');
      }
    }
  };

  const handleTogglePublish = async (edition: BookEditionSummary) => {
    if (publishingId || syncingPdfId) return;
    const nextPublished = !edition.publishedAt;
    setPublishingId(edition.id);
    setPublishingStage(
      nextPublished && !edition.hasPdf ? '生成电子谱…' : '处理中…',
    );
    try {
      if (nextPublished && !edition.hasPdf) {
        const ready = await ensureSharedDigitalPdfForMobile(
          edition,
          setPublishingStage,
        );
        if (!ready || !mountedRef.current) return;
      }
      setPublishingStage('处理中…');
      await setEditionPublished(book.id, edition.id, nextPublished);
      notify(nextPublished ? '已设为线上版本' : '已取消发布');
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
    setSyncingPdfStage('生成电子谱…');
    try {
      const ready = await ensureSharedDigitalPdfForMobile(
        edition,
        setSyncingPdfStage,
      );
      if (!ready || !mountedRef.current) return;
      notify('已补传电子版');
    } catch (err) {
      notify(`补传 PDF 失败：${errorMessage(err)}`);
    } finally {
      setSyncingPdfId(null);
      setSyncingPdfStage('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const removedId = deleteTarget.id;
      await deleteEdition(book.id, removedId);
      invalidatePdfCache(removedId);
      notify('已删除版本');
      setDeleteTarget(null);
    } catch (err) {
      notify(`删除失败：${errorMessage(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div data-testid="book-editions-step" className="p-4 space-y-3">
      {/* 精简顶栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="text-[13px] font-medium text-foreground tabular-nums">
            {editions.length} / {MAX_EDITIONS_PER_BOOK} 份快照
          </span>
          {atLimit && (
            <span className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
              已达 {MAX_EDITIONS_PER_BOOK} 份上限
            </span>
          )}
          {auditIssues.length > 0 && (
            <span className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
              {auditIssues.length} 篇未定稿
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

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void handleGenerate()}
          disabled={generating || atLimit}
          data-testid="generate-edition-button"
          className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap shrink-0"
        >
          {generating ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Sparkles size={13} />
          )}
          <span>{generating ? '保存中…' : '存为快照'}</span>
        </Button>
      </div>

      {/* 缺字回退印前审计（仅触发时展示） */}
      {fallbackAudit && fallbackAudit.glyphs.length > 0 && (
        <div
          data-testid="print-fallback-glyph-audit"
          role="status"
          className="rounded-lg border border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/30 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200 space-y-1.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 font-medium">
              <AlertTriangle
                size={14}
                className="shrink-0 text-amber-600 dark:text-amber-400"
              />
              <span>
                印刷稿（{fallbackAudit.editionDate}）有{' '}
                {fallbackAudit.glyphs.length} 个字符自动回退补字
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFallbackAudit(null)}
              aria-label="关闭缺字回退提示"
              className="text-amber-700/80 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-100 p-0.5 rounded"
            >
              <X size={14} />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {fallbackAudit.glyphs.slice(0, 16).map((g) => (
              <span
                key={`${g.requestedFont}-${g.fallbackFont}-${g.codePoint}`}
                title={`${g.codePoint}：${formatPrintFontRole(g.requestedFont)} → ${formatPrintFontRole(g.fallbackFont)}（共 ${g.count} 处）`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-background/80 border border-amber-500/25 text-[12px] font-mono"
              >
                <span className="font-sans font-semibold text-foreground">
                  「{g.char}」
                </span>
                <span className="text-muted-foreground">
                  {formatPrintFontRole(g.requestedFont)} →{' '}
                  {formatPrintFontRole(g.fallbackFont)}
                  {g.count > 1 ? ` ×${g.count}` : ''}
                </span>
              </span>
            ))}
            {fallbackAudit.glyphs.length > 16 && (
              <span className="inline-flex items-center px-2 py-0.5 text-[12px] text-muted-foreground">
                +{fallbackAudit.glyphs.length - 16}
              </span>
            )}
          </div>
        </div>
      )}

      {/* 缺图印前审计（仅触发时展示） */}
      {missingImagesAudit && missingImagesAudit.images.length > 0 && (
        <div
          data-testid="print-missing-images-audit"
          role="status"
          className="rounded-lg border border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/30 px-3 py-2 text-[12px] text-amber-900 dark:text-amber-200 space-y-1.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 font-medium">
              <AlertTriangle
                size={14}
                className="shrink-0 text-amber-600 dark:text-amber-400"
              />
              <span>
                印刷稿（{missingImagesAudit.editionDate}）有{' '}
                {missingImagesAudit.images.length} 张图片未嵌入
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMissingImagesAudit(null)}
              aria-label="关闭缺图提示"
              className="text-amber-700/80 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-100 p-0.5 rounded"
            >
              <X size={14} />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {missingImagesAudit.images.slice(0, 12).map((img) => (
              <span
                key={`${img.pageIndex}-${img.imageRef}`}
                title={`第 ${img.pageIndex + 1} 页 · ${img.imageRef}（${img.reason}）`}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-background/80 border border-amber-500/25 text-[12px] font-mono max-w-full"
              >
                <span className="font-sans font-semibold text-foreground shrink-0">
                  第 {img.pageIndex + 1} 页
                </span>
                <span className="text-muted-foreground truncate max-w-[220px]">
                  {img.imageRef}
                </span>
              </span>
            ))}
            {missingImagesAudit.images.length > 12 && (
              <span className="inline-flex items-center px-2 py-0.5 text-[12px] text-muted-foreground">
                +{missingImagesAudit.images.length - 12}
              </span>
            )}
          </div>
        </div>
      )}

      {/* 紧凑版本列表 */}
      {editions.length > 0 ? (
        <div className="rounded-lg border border-border bg-card divide-y divide-border/70">
          {editions.map((edition, idx) => {
            const published = Boolean(edition.publishedAt);
            const missingPublishedPdf = published && !edition.hasPdf;
            const isPublishing = publishingId === edition.id;
            const isSyncingPdf = syncingPdfId === edition.id;
            const isDownloading = downloadingId === edition.id;
            const isExportingPrint = exportingPrintId === edition.id;
            const activeStage = isPublishing
              ? publishingStage || '处理中…'
              : isSyncingPdf
                ? syncingPdfStage || '补传中…'
                : isDownloading
                  ? downloadingStage || '导出中…'
                  : isExportingPrint
                    ? exportingPrintStage || '渲染中…'
                    : '';
            const staleLayout =
              effectiveLayout &&
              isEditionLayoutStale(edition.layoutSnapshot, effectiveLayout);
            const formattedTime = formatEditionTimestamp(edition.createdAt);

            return (
              <div
                key={edition.id}
                data-testid={`book-edition-card-${edition.id}`}
                className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13px] font-semibold text-foreground tabular-nums">
                      #{editions.length - idx}
                    </span>
                    {published && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 size={11} />
                        <span>当前线上</span>
                      </span>
                    )}
                    {missingPublishedPdf && (
                      <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                        缺 PDF
                      </span>
                    )}
                    {edition.hasPrintPdf && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[12px] font-medium text-primary">
                        <Printer size={11} />
                        <span>已备印刷稿</span>
                      </span>
                    )}
                    {staleLayout && (
                      <span
                        data-testid={`edition-stale-layout-badge-${edition.id}`}
                        className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300"
                      >
                        版式已更新
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[12px] text-muted-foreground tabular-nums min-w-0">
                    <span className="truncate">
                      {edition.pageCount} 页 · {edition.memberCount} 人
                      {formattedTime ? ` · ${formattedTime}` : ''}
                    </span>
                    {activeStage && (
                      <span className="inline-flex items-center gap-1 text-primary font-medium shrink-0">
                        <Loader2 size={11} className="animate-spin" />
                        <span>{activeStage}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenFlipReader(edition)}
                    data-testid={`edition-preview-pdf-button-${edition.id}`}
                    className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                  >
                    <Eye size={13} />
                    <span>预览</span>
                  </Button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="更多操作"
                        data-testid={`edition-actions-menu-${edition.id}`}
                        className="yp-touch-target h-8 w-8 text-muted-foreground hover:text-foreground"
                      >
                        <MoreHorizontal size={16} />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="z-[110] w-40"
                    >
                      <DropdownMenuItem
                        disabled={Boolean(publishingId || syncingPdfId)}
                        onSelect={() => void handleTogglePublish(edition)}
                        data-testid={`edition-publish-toggle-${edition.id}`}
                      >
                        {published ? (
                          <Unlink className="h-4 w-4" />
                        ) : (
                          <Globe className="h-4 w-4" />
                        )}
                        <span>{published ? '取消发布' : '设为线上'}</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={Boolean(downloadingId)}
                        onSelect={() => void handleDownloadDigitalPdf(edition)}
                        data-testid={`edition-download-pdf-button-${edition.id}`}
                      >
                        <Download className="h-4 w-4" />
                        <span>下载电子版</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={Boolean(exportingPrintId)}
                        onSelect={() => void handleExportPrintPdf(edition)}
                        data-testid={`edition-export-print-pdf-button-${edition.id}`}
                      >
                        <Printer className="h-4 w-4" />
                        <span>印刷级 PDF</span>
                      </DropdownMenuItem>
                      {missingPublishedPdf && (
                        <DropdownMenuItem
                          disabled={Boolean(syncingPdfId || publishingId)}
                          onSelect={() => void handleSyncPdf(edition)}
                          data-testid={`edition-sync-pdf-button-${edition.id}`}
                        >
                          <Upload className="h-4 w-4" />
                          <span>补传 PDF</span>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setDeleteTarget(edition)}
                        data-testid={`edition-delete-button-${edition.id}`}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>删除</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border bg-card/60 py-10 px-6 text-center space-y-2.5">
          <p className="text-[13px] text-muted-foreground">暂无快照</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleGenerate()}
            disabled={generating}
            className="yp-touch-target gap-1.5"
          >
            <Sparkles size={13} />
            <span>{generating ? '保存中…' : '存为快照'}</span>
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除谱书版本"
        description={`确定删除 ${formatEditionTimestamp(deleteTarget?.createdAt)} 的快照吗？`}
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
