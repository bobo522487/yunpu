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
  FileText,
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

export function resolveEditionSeq(
  edition: Pick<BookEditionSummary, 'editionSeq'>,
  fallbackSeq: number,
): number {
  return typeof edition.editionSeq === 'number' && edition.editionSeq > 0
    ? edition.editionSeq
    : Math.max(1, fallbackSeq);
}

export function buildBookEditionReaderUrl(
  projectId: string,
  bookId: string,
  editionId: string,
): string {
  return `/book-reader/${encodeURIComponent(projectId)}/${encodeURIComponent(bookId)}/${encodeURIComponent(editionId)}`;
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
  /** 嵌入「制作谱书」弹窗时隐藏重复顶栏，主动作由弹窗顶部统一承载。 */
  embeddedInBuildModal?: boolean;
  onGenerateNewEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
}

/**
 * 谱书草稿与版本列表：
 * - 每份版本展示固定递增编号（#editionSeq），删除旧草稿后编号不漂移；
 * - 清晰区分「已发布 · 族人可见」（全书唯一）与「草稿」（仅编纂者可见）；
 * - 草稿行直接外露「预览」与「发布」按钮，电子版 PDF / 印刷级 PDF / 删除收口于更多菜单。
 */
export const BookEditionsStep: React.FC<BookEditionsStepProps> = ({
  book,
  resolvedHall,
  currentBookLayout,
  currentFamilyLayout,
  auditIssues = [],
  embeddedInBuildModal = false,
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

  const [deleteTarget, setDeleteTarget] = useState<{
    edition: BookEditionSummary;
    seq: number;
  } | null>(null);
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
    editionLabel: string;
    glyphs: BookPrintFallbackGlyphDto[];
  } | null>(null);
  const [missingImagesAudit, setMissingImagesAudit] = useState<{
    editionLabel: string;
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
    }, 3600);
  }, []);

  const atLimit = editions.length >= MAX_EDITIONS_PER_BOOK;
  const effectiveLayout = currentBookLayout ?? currentFamilyLayout;
  const currentPublished = editions.find((e) => Boolean(e.publishedAt)) ?? null;

  const handleGenerate = async () => {
    if (generating || atLimit) return;
    setGenerating(true);
    try {
      const created = await onGenerateNewEdition({ publishToMobile: false });
      if (created) {
        const seqLabel = created.editionSeq ? ` #${created.editionSeq}` : '';
        notify(`已生成草稿${seqLabel}`);
      }
    } finally {
      if (mountedRef.current) setGenerating(false);
    }
  };

  const handleOpenFlipReader = (edition: BookEditionSummary) => {
    const readerUrl = buildBookEditionReaderUrl(activeProjectId, book.id, edition.id);
    window.open(readerUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadDigitalPdf = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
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
      downloadBlob(blob, `${book.bookName}-电子版-#${seq}.pdf`);
      notify(`已开始下载 #${seq} 电子版`);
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

  const handleExportPrintPdf = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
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
      const editionLabel = `#${seq}`;
      if (result.fallbackGlyphs && result.fallbackGlyphs.length > 0) {
        setFallbackAudit({
          editionLabel,
          glyphs: result.fallbackGlyphs,
        });
      }
      if (result.missingImages && result.missingImages.length > 0) {
        setMissingImagesAudit({
          editionLabel,
          images: result.missingImages,
        });
      }
      setExportingPrintStage('下载中…');
      const blob = await downloadEditionPrintPdf(book.id, edition.id);
      if (!blob || !mountedRef.current) return;
      downloadBlob(blob, `${book.bookName}-印刷版-#${seq}.pdf`);
      notify(`已开始下载 #${seq} 印刷级 PDF`);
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

  const handleTogglePublish = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
    if (publishingId || syncingPdfId) return;
    const nextPublished = !edition.publishedAt;
    const prevPublishedSeq =
      nextPublished && currentPublished && currentPublished.id !== edition.id
        ? resolveEditionSeq(currentPublished, 1)
        : null;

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
      if (nextPublished) {
        notify(
          prevPublishedSeq != null
            ? `已发布 #${seq}，原 #${prevPublishedSeq} 已转为草稿`
            : `已发布 #${seq}，族人现可查阅`,
        );
      } else {
        notify(`已取消发布 #${seq}，现已转为草稿`);
      }
    } catch (err) {
      notify(`更新发布状态失败：${errorMessage(err)}`);
    } finally {
      setPublishingId(null);
      setPublishingStage('');
    }
  };

  const handleSyncPdf = async (edition: BookEditionSummary, seq: number) => {
    if (publishingId || syncingPdfId) return;
    setSyncingPdfId(edition.id);
    setSyncingPdfStage('生成电子谱…');
    try {
      const ready = await ensureSharedDigitalPdfForMobile(
        edition,
        setSyncingPdfStage,
      );
      if (!ready || !mountedRef.current) return;
      notify(`已补传 #${seq} 电子版`);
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
      const removedId = deleteTarget.edition.id;
      const removedSeq = deleteTarget.seq;
      await deleteEdition(book.id, removedId);
      invalidatePdfCache(removedId);
      notify(`已删除 #${removedSeq}`);
      setDeleteTarget(null);
    } catch (err) {
      notify(`删除失败：${errorMessage(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      data-testid="book-editions-step"
      className={embeddedInBuildModal ? 'space-y-3' : 'p-4 space-y-3'}
    >
      {/* 独立使用时的顶栏（嵌入制作谱书弹窗时由外层统一展示操作条） */}
      {!embeddedInBuildModal && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span className="text-[13px] font-medium text-foreground tabular-nums">
              {editions.length} / {MAX_EDITIONS_PER_BOOK} 份版本
            </span>
            {atLimit && (
              <span className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
                已达 {MAX_EDITIONS_PER_BOOK} 份上限
              </span>
            )}
            {auditIssues.length > 0 && (
              <span className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
                {auditIssues.length} 处断链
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
            <span>{generating ? '制作中…' : '制作新草稿'}</span>
          </Button>
        </div>
      )}

      {actionToast && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-1.5 text-[12px] text-primary font-medium"
        >
          {actionToast}
        </div>
      )}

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
                印刷稿（{fallbackAudit.editionLabel}）有{' '}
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
                印刷稿（{missingImagesAudit.editionLabel}）有{' '}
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

      {/* 谱书草稿与已发布版本列表 */}
      {editions.length > 0 ? (
        <div className="rounded-xl border border-border bg-card divide-y divide-border/70 overflow-hidden">
          {editions.map((edition, idx) => {
            const editionSeq = resolveEditionSeq(edition, editions.length - idx);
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
                className={`px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 transition-colors ${
                  published
                    ? 'bg-emerald-500/[0.04] border-l-2 border-l-emerald-500 hover:bg-emerald-500/[0.07]'
                    : 'hover:bg-muted/30'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      data-testid={`edition-seq-${edition.id}`}
                      className="text-[13px] font-semibold text-foreground tabular-nums"
                    >
                      #{editionSeq}
                    </span>
                    {published ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 size={11} aria-hidden />
                        <span>已发布 · 族人可见</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground">
                        <FileText size={11} aria-hidden />
                        <span>草稿</span>
                      </span>
                    )}
                    {missingPublishedPdf && (
                      <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                        缺 PDF
                      </span>
                    )}
                    {edition.hasPrintPdf && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[12px] font-medium text-primary">
                        <Printer size={11} aria-hidden />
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

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenFlipReader(edition)}
                    data-testid={`edition-preview-pdf-button-${edition.id}`}
                    className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                  >
                    <Eye size={13} aria-hidden />
                    <span>预览</span>
                  </Button>

                  {!published && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={Boolean(publishingId || syncingPdfId)}
                      onClick={() => void handleTogglePublish(edition, editionSeq)}
                      data-testid={`edition-publish-toggle-${edition.id}`}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap border-primary/35 text-primary hover:bg-primary/10 hover:text-primary"
                    >
                      {isPublishing ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Globe size={13} aria-hidden />
                      )}
                      <span>发布</span>
                    </Button>
                  )}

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
                      className="z-[110] w-44"
                    >
                      <DropdownMenuItem
                        disabled={Boolean(downloadingId)}
                        onSelect={() =>
                          void handleDownloadDigitalPdf(edition, editionSeq)
                        }
                        data-testid={`edition-download-pdf-button-${edition.id}`}
                      >
                        <Download className="h-4 w-4" />
                        <span>下载电子版 PDF</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={Boolean(exportingPrintId)}
                        onSelect={() =>
                          void handleExportPrintPdf(edition, editionSeq)
                        }
                        data-testid={`edition-export-print-pdf-button-${edition.id}`}
                      >
                        <Printer className="h-4 w-4" />
                        <span>下载印刷级 PDF</span>
                      </DropdownMenuItem>
                      {published && (
                        <DropdownMenuItem
                          disabled={Boolean(publishingId || syncingPdfId)}
                          onSelect={() =>
                            void handleTogglePublish(edition, editionSeq)
                          }
                          data-testid={`edition-publish-toggle-${edition.id}`}
                        >
                          <Unlink className="h-4 w-4" />
                          <span>取消发布</span>
                        </DropdownMenuItem>
                      )}
                      {missingPublishedPdf && (
                        <DropdownMenuItem
                          disabled={Boolean(syncingPdfId || publishingId)}
                          onSelect={() =>
                            void handleSyncPdf(edition, editionSeq)
                          }
                          data-testid={`edition-sync-pdf-button-${edition.id}`}
                        >
                          <Upload className="h-4 w-4" />
                          <span>补传电子版 PDF</span>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          setDeleteTarget({ edition, seq: editionSeq })
                        }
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
        <div className="rounded-xl border border-dashed border-border bg-card/60 py-8 px-6 text-center space-y-2">
          <p className="text-[13px] font-medium text-foreground">
            还没有谱书草稿
          </p>
          <p className="text-[12px] text-muted-foreground">
            点击上方「制作新草稿」即可固化当前版本，审校满意后再发布给族人
          </p>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除谱书版本"
        description={
          deleteTarget
            ? `确定删除 #${deleteTarget.seq}（${formatEditionTimestamp(deleteTarget.edition.createdAt)}）吗？删除后编号不会复用。`
            : ''
        }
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
