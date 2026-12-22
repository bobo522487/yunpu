import {
  isEditionLayoutStale,
  MAX_EDITIONS_PER_BOOK,
  type BookPdfExportProfile,
  type BookPrintFallbackGlyphDto,
  type BookPrintJobDto,
  type BookPrintMissingImageDto,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  Globe,
  Loader2,
  Printer,
  Sparkles,
  Trash2,
  Upload,
  X,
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
import {
  generateBookPdfBlob,
  recordBookEditionDisplayListGzipBase64,
} from '../domain/bookPdfGenerator';
import type {
  BookEdition,
  BookEditionSummary,
  BookRecord,
} from '../types';
import { BookCoverThumb } from './BookCoverThumb';
import { HelpTipButton } from './HelpTipButton';

const EMPTY_EDITIONS: BookEditionSummary[] = [];

const PRINT_FONT_ROLE_LABELS: Record<string, string> = {
  song: '思源宋体',
  hei: '思源黑体',
  kai: '霞鹜文楷',
  fangsong: '朱雀仿宋',
  calligraphy: '马善政楷书',
  qijic: '齐伋体',
};

function formatPrintFontRole(role: string): string {
  return PRINT_FONT_ROLE_LABELS[role] ?? role;
}

export interface GenerateEditionOptions {
  publishToMobile: boolean;
}

interface BookEditionsStepProps {
  book: BookRecord;
  resolvedHall?: string;
  currentFamilyLayout?: FamilyLayoutConfigInput;
  auditIssues?: BookArticleAuditIssue[];
  onGenerateNewEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
  onPrevStep: () => void;
}

export const BookEditionsStep: React.FC<BookEditionsStepProps> = ({
  book,
  resolvedHall,
  currentFamilyLayout,
  auditIssues = [],
  onGenerateNewEdition,
  onPrevStep,
}) => {
  const activeProjectId = useProjectId();
  const {
    deleteEdition,
    setEditionPublished,
    uploadEditionPdf,
    createEditionPrintJob,
    fetchEditionPrintJob,
    downloadEditionPrintPdf,
    downloadEditionDigitalPdf,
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
  const [includeCropMarks, setIncludeCropMarks] = useState(false);
  const [exportingPrintId, setExportingPrintId] = useState<string | null>(null);
  const [exportingPrintStage, setExportingPrintStage] = useState<string>('');
  const [actionToast, setActionToast] = useState<string>('');
  const [fallbackAudit, setFallbackAudit] = useState<{
    editionDate: string;
    profile: BookPdfExportProfile;
    glyphs: BookPrintFallbackGlyphDto[];
  } | null>(null);
  const [missingImagesAudit, setMissingImagesAudit] = useState<{
    editionDate: string;
    profile: BookPdfExportProfile;
    images: BookPrintMissingImageDto[];
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pdfBlobCacheRef = useRef<Map<string, Blob>>(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const cache = pdfBlobCacheRef.current;
    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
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

  const ensureLocalFallbackPdfBlob = async (
    edition: BookEditionSummary,
  ): Promise<Blob> => {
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

  /**
   * Shared ADR-0152 Slice D server-side replay pipeline:
   * records the unified BookDisplayList once and submits a `digital` or `print` export job.
   */
  const runServerPdfExportJob = async (
    edition: BookEditionSummary,
    profile: BookPdfExportProfile,
    onStage: (stage: string) => void,
  ): Promise<BookPrintJobDto | null> => {
    const label = profile === 'digital' ? '电子版 PDF' : '印刷级 PDF';
    onStage('录制矢量指令…');
    const fullEdition = await loadEditionDetail(book.id, edition.id);
    if (!mountedRef.current) return null;
    const displayListGzipBase64 =
      await recordBookEditionDisplayListGzipBase64(book, fullEdition, {
        resolvedHall,
      });
    if (!mountedRef.current) return null;
    onStage('提交排队…');
    let job = await createEditionPrintJob(book.id, edition.id, {
      profile,
      includeCropMarks: profile === 'print' ? includeCropMarks : false,
      displayListGzipBase64,
    });
    const deadline = Date.now() + 300_000;
    let consecutivePollErrors = 0;
    while (
      mountedRef.current &&
      (job.status === 'queued' || job.status === 'running')
    ) {
      onStage(job.status === 'running' ? '矢量渲染中…' : '排队中…');
      if (Date.now() > deadline) {
        throw new Error(`${label}生成超时，请稍后重试`);
      }
      await new Promise<void>((resolve) => {
        pollTimerRef.current = setTimeout(() => {
          pollTimerRef.current = null;
          resolve();
        }, 1500);
      });
      if (!mountedRef.current) return null;
      try {
        job = await fetchEditionPrintJob(book.id, edition.id, job.jobId);
        consecutivePollErrors = 0;
      } catch (pollErr) {
        consecutivePollErrors += 1;
        if (consecutivePollErrors >= 3) {
          throw pollErr;
        }
      }
    }
    if (!mountedRef.current) return null;
    if (job.status === 'failed') {
      throw new Error(job.errorMessage || `${label}渲染失败`);
    }
    return job;
  };

  const handleDownloadDigitalPdf = async (edition: BookEditionSummary) => {
    if (downloadingId) return;
    setDownloadingId(edition.id);
    setFallbackAudit(null);
    setMissingImagesAudit(null);
    setDownloadingStage('准备中…');
    try {
      const job = await runServerPdfExportJob(
        edition,
        'digital',
        setDownloadingStage,
      );
      if (!mountedRef.current || !job) return;
      setDownloadingStage('下载中…');
      const blob = await downloadEditionDigitalPdf(book.id, edition.id);
      if (!mountedRef.current) return;
      downloadBlob(
        blob,
        `${book.bookName}-电子版-${edition.createdAt.slice(0, 10)}.pdf`,
      );
      const fallbackGlyphs = job.fallbackGlyphs ?? [];
      if (fallbackGlyphs.length > 0) {
        setFallbackAudit({
          editionDate: edition.createdAt.slice(0, 10),
          profile: 'digital',
          glyphs: fallbackGlyphs,
        });
      }
      const missingImages = job.missingImages ?? [];
      if (missingImages.length > 0) {
        setMissingImagesAudit({
          editionDate: edition.createdAt.slice(0, 10),
          profile: 'digital',
          images: missingImages,
        });
      }
      notify(
        fallbackGlyphs.length > 0
          ? `已开始下载电子版 PDF（RGB / 可搜索文字层，${fallbackGlyphs.length} 个字符已自动回退字库）`
          : '已开始下载电子版 PDF（RGB / 120 DPI / 可搜索文字层）',
      );
    } catch (err) {
      if (mountedRef.current) {
        notify(`导出电子版 PDF 失败：${errorMessage(err)}`);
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
    setFallbackAudit(null);
    setMissingImagesAudit(null);
    setExportingPrintStage('准备中…');
    try {
      const job = await runServerPdfExportJob(
        edition,
        'print',
        setExportingPrintStage,
      );
      if (!mountedRef.current || !job) return;
      setExportingPrintStage('下载中…');
      const blob = await downloadEditionPrintPdf(book.id, edition.id);
      if (!mountedRef.current) return;
      downloadBlob(
        blob,
        `${book.bookName}-印刷级-${edition.createdAt.slice(0, 10)}.pdf`,
      );
      const fallbackGlyphs = job.fallbackGlyphs ?? [];
      if (fallbackGlyphs.length > 0) {
        setFallbackAudit({
          editionDate: edition.createdAt.slice(0, 10),
          profile: 'print',
          glyphs: fallbackGlyphs,
        });
      }
      const missingImages = job.missingImages ?? [];
      if (missingImages.length > 0) {
        setMissingImagesAudit({
          editionDate: edition.createdAt.slice(0, 10),
          profile: 'print',
          images: missingImages,
        });
      }
      const marksSuffix = includeCropMarks ? ' / 含裁切与套印标记' : '';
      notify(
        fallbackGlyphs.length > 0
          ? `已开始下载印刷级 PDF（CMYK / 无损 ZIP / 3 mm 出血${marksSuffix}，${fallbackGlyphs.length} 个字符已自动回退字库）`
          : `已开始下载印刷级 PDF（CMYK / 无损 ZIP / 3 mm 出血${marksSuffix}）`,
      );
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

  const ensureSharedDigitalPdfForMobile = async (
    edition: BookEditionSummary,
    onStage: (stage: string) => void,
  ): Promise<boolean> => {
    try {
      const job = await runServerPdfExportJob(edition, 'digital', onStage);
      return Boolean(job);
    } catch {
      // Fallback to local client PDF upload if server export job is unavailable
      onStage('本地生成 PDF 中…');
      const blob = await ensureLocalFallbackPdfBlob(edition);
      if (!mountedRef.current) return false;
      onStage('上传 PDF 中…');
      await uploadEditionPdf(book.id, edition.id, blob);
      return true;
    }
  };

  const handleTogglePublish = async (edition: BookEditionSummary) => {
    if (publishingId || syncingPdfId) return;
    const nextPublished = !edition.publishedAt;
    setPublishingId(edition.id);
    setPublishingStage(
      nextPublished && !edition.hasPdf ? '生成电子版 PDF 中…' : '处理中…',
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
    setSyncingPdfStage('生成电子版 PDF 中…');
    try {
      const ready = await ensureSharedDigitalPdfForMobile(
        edition,
        setSyncingPdfStage,
      );
      if (!ready || !mountedRef.current) return;
      notify('已生成并补传电子版 PDF');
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
            {editions.length > 0 && (
              <label
                title="默认关闭；仅印刷厂明确要求时勾选，导出印刷级 PDF 时在 3 mm 出血位外绘制 0.25 pt 裁切标记与四边套印准星（C100 M100 Y100 K100）"
                className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground select-none cursor-pointer px-2 py-1 rounded-md border border-border/70 bg-card/80 hover:text-foreground transition-colors"
              >
                <input
                  type="checkbox"
                  checked={includeCropMarks}
                  onChange={(e) => setIncludeCropMarks(e.target.checked)}
                  data-testid="print-pdf-crop-marks-toggle"
                  className="h-3.5 w-3.5 rounded border-border accent-primary"
                />
                <span>附带裁切标记与套印准星</span>
              </label>
            )}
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

        {/* ADR-0152 Slice C/D: Per-glyph font fallback audit panel */}
        {fallbackAudit && fallbackAudit.glyphs.length > 0 && (
          <div
            data-testid="print-fallback-glyph-audit"
            role="status"
            className="rounded-lg border border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/30 px-3.5 py-2.5 text-[12px] text-amber-900 dark:text-amber-200 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium">
                <AlertTriangle
                  size={14}
                  className="shrink-0 text-amber-600 dark:text-amber-400"
                />
                <span>
                  {fallbackAudit.profile === 'digital'
                    ? '电子版 PDF'
                    : '印刷级 PDF'}
                  （{fallbackAudit.editionDate}）有 {fallbackAudit.glyphs.length}{' '}
                  个字符触发字库回退，已自动补字（零丢字、零方框）：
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
                  <span className="text-amber-800/80 dark:text-amber-300/80">
                    {g.codePoint}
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
                  +{fallbackAudit.glyphs.length - 16} 个字符
                </span>
              )}
            </div>
          </div>
        )}

        {/* ADR-0152: Missing image audit warning banner */}
        {missingImagesAudit && missingImagesAudit.images.length > 0 && (
          <div
            data-testid="print-missing-images-audit"
            role="status"
            className="rounded-lg border border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/30 px-3.5 py-2.5 text-[12px] text-amber-900 dark:text-amber-200 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium">
                <AlertTriangle
                  size={14}
                  className="shrink-0 text-amber-600 dark:text-amber-400"
                />
                <span>
                  {missingImagesAudit.profile === 'digital'
                    ? '电子版 PDF'
                    : '印刷级 PDF'}
                  （{missingImagesAudit.editionDate}）有{' '}
                  {missingImagesAudit.images.length}{' '}
                  张图片未能嵌入，请检查对应插图或重新上传：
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
                  <span className="text-muted-foreground truncate max-w-[260px]">
                    {img.imageRef}
                  </span>
                </span>
              ))}
              {missingImagesAudit.images.length > 12 && (
                <span className="inline-flex items-center px-2 py-0.5 text-[12px] text-muted-foreground">
                  +{missingImagesAudit.images.length - 12} 张图片
                </span>
              )}
            </div>
          </div>
        )}

        {/* Edition Cards */}
        {editions.length > 0 ? (
          <div className="space-y-3">
            {editions.map((edition, idx) => {
              const published = Boolean(edition.publishedAt);
              const missingPublishedPdf = published && !edition.hasPdf;
              const isPublishing = publishingId === edition.id;
              const isSyncingPdf = syncingPdfId === edition.id;
              const isDownloading = downloadingId === edition.id;
              const isExportingPrint = exportingPrintId === edition.id;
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
                        {edition.hasPrintPdf && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[12px] font-medium bg-primary/10 text-primary">
                            <Printer size={11} />
                            <span>已备印刷稿</span>
                          </span>
                        )}
                        {currentFamilyLayout &&
                          isEditionLayoutStale(
                            edition.layoutSnapshot,
                            currentFamilyLayout,
                          ) && (
                            <span
                              title="该版本生成后家族版式设置已调整，历史版本保持不变；如需采用新版式请生成新版本"
                              data-testid={`edition-stale-layout-badge-${edition.id}`}
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-[12px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            >
                              家族版式已更新
                            </span>
                          )}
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
                      onClick={() => void handleDownloadDigitalPdf(edition)}
                      disabled={Boolean(downloadingId)}
                      title="RGB / 120 DPI / 无出血 / 保留可搜索文字层，适合发微信群与手机阅读"
                      data-testid={`edition-download-pdf-button-${edition.id}`}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      {isDownloading ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Download size={13} />
                      )}
                      <span>
                        {isDownloading
                          ? downloadingStage || '导出中…'
                          : '导出电子版'}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleExportPrintPdf(edition)}
                      disabled={Boolean(exportingPrintId)}
                      title="PDF/X-4 / CMYK / 300 DPI 无损 ZIP / 3 mm 四边出血，可附带裁切标记与套印准星"
                      data-testid={`edition-export-print-pdf-button-${edition.id}`}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      {isExportingPrint ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Printer size={13} />
                      )}
                      <span>
                        {isExportingPrint
                          ? exportingPrintStage || '渲染中…'
                          : '导出印刷级 PDF'}
                      </span>
                    </Button>
                    {missingPublishedPdf && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleSyncPdf(edition)}
                        disabled={Boolean(syncingPdfId || publishingId)}
                        title="历史已发布版本尚未生成电子版 PDF，点击补传后小程序可直接预览"
                        data-testid={`edition-sync-pdf-button-${edition.id}`}
                        className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                      >
                        {isSyncingPdf ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Upload size={13} />
                        )}
                        <span>
                          {isSyncingPdf
                            ? syncingPdfStage || '补传中…'
                            : '补传 PDF'}
                        </span>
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
                          : '发布并生成可搜索电子版 PDF，小程序端可在线预览此版本'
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
