import { getFontLabel } from '@yunpu/book-engine';
import {
  MAX_EDITIONS_PER_BOOK,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { formatEditionTimestamp } from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  buildBookEditionReaderUrl,
  resolveEditionSeq,
  useBookEditionWorkflow,
  type GenerateEditionOptions,
} from '../editions';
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

interface BookEditionsStepProps {
  book: BookRecord;
  resolvedHall?: string;
  livePageCount?: number;
  livePages?: readonly unknown[];
  liveContentHash?: string;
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
 * 谱书草稿与版本列表（薄视图层）：
 * 编号解析、新鲜度判定、发布切换与 PDF 导出编排统一收口在 `books/editions` 深模块。
 */
export const BookEditionsStep: React.FC<BookEditionsStepProps> = ({
  book,
  resolvedHall,
  livePageCount,
  livePages,
  liveContentHash,
  currentBookLayout,
  currentFamilyLayout,
  auditIssues = [],
  embeddedInBuildModal = false,
  onGenerateNewEdition,
}) => {
  const activeProjectId = useProjectId();
  const actions = useBookActions(activeProjectId);
  const { data: editions = EMPTY_EDITIONS } = useBookEditionsQuery(
    activeProjectId,
    book.id,
  );

  const [deleteTarget, setDeleteTarget] = useState<{
    edition: BookEditionSummary;
    seq: number;
  } | null>(null);
  const [actionToast, setActionToast] = useState('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const notify = useCallback((message: string) => {
    if (!mountedRef.current) return;
    setActionToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setActionToast('');
    }, 3600);
  }, []);

  const liveContext = useMemo(
    () => ({
      liveContentHash,
      livePages,
      livePageCount,
      currentBookLayout,
      currentFamilyLayout,
    }),
    [
      liveContentHash,
      livePages,
      livePageCount,
      currentBookLayout,
      currentFamilyLayout,
    ],
  );

  const workflow = useBookEditionWorkflow({
    book,
    editions,
    resolvedHall,
    liveContext,
    onGenerateNewEdition,
    actions,
  });

  const {
    atLimit,
    creatingDraft: generating,
    publishingId,
    publishingStage,
    syncingPdfId,
    syncingPdfStage,
    downloadingId,
    downloadingStage,
    exportingPrintId,
    exportingPrintStage,
    deleting,
    fallbackAudit,
    clearFallbackAudit,
    missingImagesAudit,
    clearMissingImagesAudit,
    getEditionFreshness,
  } = workflow;

  const handleGenerate = async () => {
    const result = await workflow.createDraft(false);
    if (result.ok && result.message) notify(result.message);
    else if (result.error) notify(result.error);
  };

  const handleOpenFlipReader = (edition: BookEditionSummary) => {
    const readerUrl = buildBookEditionReaderUrl(
      activeProjectId,
      book.id,
      edition.id,
    );
    window.open(readerUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadDigitalPdf = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
    const result = await workflow.downloadDigitalPdf(edition, seq);
    if (result.ok && result.message) notify(result.message);
    else if (result.error) notify(result.error);
  };

  const handleExportPrintPdf = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
    const result = await workflow.exportPrintPdf(edition, seq);
    if (result.ok && result.message) notify(result.message);
    else if (result.error) notify(result.error);
  };

  const handleTogglePublish = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
    const result = await workflow.togglePublish(edition, seq);
    if (result.ok && result.message) notify(result.message);
    else if (result.error) notify(result.error);
  };

  const handleSyncPdf = async (edition: BookEditionSummary, seq: number) => {
    const result = await workflow.syncPublishedPdf(edition, seq);
    if (result.ok && result.message) notify(result.message);
    else if (result.error) notify(result.error);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const result = await workflow.deleteEditionById(
      deleteTarget.edition,
      deleteTarget.seq,
    );
    if (result.ok) {
      if (result.message) notify(result.message);
      setDeleteTarget(null);
    } else if (result.error) {
      notify(result.error);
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
              onClick={clearFallbackAudit}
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
              onClick={clearMissingImagesAudit}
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
            const freshness = getEditionFreshness(edition);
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
                    {freshness.isOutdated && freshness.badgeLabel && (
                      <span
                        data-testid={`edition-stale-layout-badge-${edition.id}`}
                        className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300"
                      >
                        {freshness.badgeLabel}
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
