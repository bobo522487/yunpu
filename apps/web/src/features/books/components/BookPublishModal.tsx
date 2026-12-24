import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Globe,
  Loader2,
  Printer,
  Share2,
  Sparkles,
  Unlink,
} from 'lucide-react';
import {
  computeBookEditionFingerprint,
  isBookEditionOutdated,
  MAX_EDITIONS_PER_BOOK,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ModalBody, ModalHeader, ModalShell } from '@/components/ui/modal';
import { useProjectId } from '../../../hooks/useProjectId';
import { errorMessage } from '../../../lib/api';
import { formatEditionTimestamp } from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import { useBookEditionExport } from '../hooks/useBookEditionExport';
import {
  useBookActions,
  useBookEditionsQuery,
  type ResolvedBookQrCode,
} from '../queries';
import type {
  BookEdition,
  BookEditionSummary,
  BookLayoutConfig,
  BookRecord,
} from '../types';
import { BookEditionsStep, type GenerateEditionOptions } from './BookEditionsStep';

export interface BookPublishModalProps {
  open: boolean;
  initialShowAdvanced?: boolean;
  book: BookRecord;
  livePageCount: number;
  livePages?: readonly unknown[];
  liveContentHash?: string;
  resolvedHall?: string;
  currentBookLayout?: BookLayoutConfig;
  currentFamilyLayout?: FamilyLayoutConfigInput;
  auditIssues?: BookArticleAuditIssue[];
  bookQrCode?: ResolvedBookQrCode;
  onGenerateNewEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
  onClose: () => void;
}

const EMPTY_EDITIONS: BookEditionSummary[] = [];

/**
 * 聚焦式「发布」弹窗（ADR-0173 / 2026-12-24 修订）：
 * - 主区仅保留状态徽标、单行事实摘要、主按钮（发布/更新发布）、取消发布与扫码二维码；
 * - 使用内容指纹精准判脏（旧版无指纹时降级比对页数与本册生效版式）；
 * - 历史版本折叠为紧凑列表行，低频操作收进更多菜单。
 */
export const BookPublishModal: React.FC<BookPublishModalProps> = ({
  open,
  initialShowAdvanced = false,
  book,
  livePageCount,
  livePages,
  liveContentHash,
  resolvedHall,
  currentBookLayout,
  currentFamilyLayout,
  auditIssues = [],
  bookQrCode,
  onGenerateNewEdition,
  onClose,
}) => {
  const projectId = useProjectId();
  const { data: editions = EMPTY_EDITIONS } = useBookEditionsQuery(
    projectId,
    book.id,
  );
  const {
    setEditionPublished,
    uploadEditionPdf,
    createEditionPrintJob,
    fetchEditionPrintJob,
    loadEditionDetail,
  } = useBookActions(projectId);

  const [showAdvanced, setShowAdvanced] = useState(initialShowAdvanced);
  const [publishing, setPublishing] = useState(false);
  const [publishStage, setPublishStage] = useState('');
  const [unpublishing, setUnpublishing] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (open) {
      setShowAdvanced(initialShowAdvanced);
    }
  }, [open, initialShowAdvanced]);

  const { ensureSharedDigitalPdfForMobile } = useBookEditionExport({
    book,
    resolvedHall,
    includeCropMarks: false,
    loadEditionDetail,
    createEditionPrintJob,
    fetchEditionPrintJob,
    uploadEditionPdf,
  });

  const publishedEdition = useMemo(
    () => editions.find((e) => Boolean(e.publishedAt)) ?? null,
    [editions],
  );

  const hasUpdatesSincePublish = useMemo(() => {
    if (!open || !publishedEdition) return false;
    const effectiveBookLayout = currentBookLayout ?? book.layoutConfig;
    const effectiveHash =
      liveContentHash ??
      (livePages
        ? computeBookEditionFingerprint({
            layoutSnapshot: effectiveBookLayout,
            pages: livePages,
          })
        : '');
    return isBookEditionOutdated({
      publishedEdition,
      liveContentHash: effectiveHash,
      livePageCount,
      currentBookLayout: effectiveBookLayout,
    });
  }, [
    open,
    publishedEdition,
    liveContentHash,
    livePages,
    livePageCount,
    currentBookLayout,
    book.layoutConfig,
  ]);

  const atLimit = editions.length >= MAX_EDITIONS_PER_BOOK;

  const handleOneClickPublish = async () => {
    if (publishing || unpublishing) return;
    if (atLimit) {
      setShowAdvanced(true);
      toast.warning(
        `已达 ${MAX_EDITIONS_PER_BOOK} 份上限，请先清理旧版本`,
      );
      return;
    }
    setPublishing(true);
    setPublishStage('整理内容…');
    try {
      const created = await onGenerateNewEdition({ publishToMobile: false });
      if (!created || !mountedRef.current) return;
      setPublishStage('生成电子谱…');
      const ready = await ensureSharedDigitalPdfForMobile(
        created,
        (stage: string) => {
          if (mountedRef.current) setPublishStage(stage || '生成电子谱…');
        },
      );
      if (!ready || !mountedRef.current) return;
      setPublishStage('上线中…');
      await setEditionPublished(book.id, created.id, true);
      if (mountedRef.current) {
        toast.success('已发布');
      }
    } catch (err) {
      if (mountedRef.current) {
        toast.error(`发布失败：${errorMessage(err)}`);
      }
    } finally {
      if (mountedRef.current) {
        setPublishing(false);
        setPublishStage('');
      }
    }
  };

  const handleUnpublish = async () => {
    if (!publishedEdition || publishing || unpublishing) return;
    setUnpublishing(true);
    try {
      await setEditionPublished(book.id, publishedEdition.id, false);
      toast.success('已取消发布');
    } catch (err) {
      toast.error(`取消发布失败：${errorMessage(err)}`);
    } finally {
      if (mountedRef.current) setUnpublishing(false);
    }
  };

  const publishedTimeLabel = publishedEdition
    ? formatEditionTimestamp(
        publishedEdition.publishedAt || publishedEdition.createdAt,
      )
    : '';

  return (
    <ModalShell
      open={open}
      onClose={() => {
        if (!publishing && !unpublishing) onClose();
      }}
      size={showAdvanced ? 'lg' : 'md'}
      zIndexClass="z-[95]"
      closeOnBackdrop={!publishing && !unpublishing}
      closeOnEsc={!publishing && !unpublishing}
      ariaLabelledBy="book-publish-modal-title"
    >
      <ModalHeader
        title={`发布《${book.bookName}》`}
        titleId="book-publish-modal-title"
        icon={
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </span>
        }
        onClose={() => {
          if (!publishing && !unpublishing) onClose();
        }}
        closeDisabled={publishing || unpublishing}
      />

      <ModalBody className="space-y-4">
        {/* 状态与主动作卡片 */}
        <div
          data-testid="book-publish-status-card"
          className="rounded-xl border border-border bg-card p-4 space-y-4"
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {publishedEdition ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 size={13} />
                  已发布
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground">
                  <Globe size={13} />
                  未发布
                </span>
              )}
              {hasUpdatesSincePublish && (
                <span
                  data-testid="book-publish-stale-badge"
                  className="inline-flex items-center rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300"
                >
                  内容已更新
                </span>
              )}
            </div>

            <p className="text-[13px] text-muted-foreground tabular-nums">
              {publishedEdition
                ? `线上 ${publishedEdition.pageCount} 页 · ${publishedEdition.memberCount} 人 · ${publishedTimeLabel}`
                : `草稿 ${livePageCount} 页`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              data-testid="book-one-click-publish-btn"
              disabled={publishing || unpublishing || livePageCount === 0}
              onClick={() => void handleOneClickPublish()}
              className="yp-touch-target gap-1.5"
            >
              {publishing ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Sparkles size={15} />
              )}
              <span>
                {publishing
                  ? publishStage || '发布中…'
                  : publishedEdition
                    ? '更新发布'
                    : '发布'}
              </span>
            </Button>

            {publishedEdition && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="book-unpublish-btn"
                disabled={publishing || unpublishing}
                onClick={() => void handleUnpublish()}
                className="yp-touch-target gap-1.5 text-muted-foreground hover:text-destructive"
              >
                {unpublishing ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Unlink size={13} />
                )}
                <span>取消发布</span>
              </Button>
            )}
          </div>

          {publishedEdition && bookQrCode?.resolvedDataUrl && (
            <div className="flex items-center gap-3.5 rounded-lg border border-border/70 bg-[var(--surface-subtle)] p-3">
              <img
                src={bookQrCode.resolvedDataUrl}
                alt="谱书阅读二维码"
                className="h-20 w-20 rounded-md border border-border bg-white p-1 shrink-0 object-contain"
              />
              <div className="space-y-0.5 min-w-0">
                <p className="text-[13px] font-medium text-foreground">
                  扫码阅读
                </p>
                <p className="text-[12px] text-muted-foreground truncate">
                  《{book.bookName}》
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 折叠区：历史版本 */}
        <div className="rounded-xl border border-border/80 bg-background overflow-hidden">
          <button
            type="button"
            data-testid="book-publish-advanced-toggle"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="yp-touch-target w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-muted/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Printer size={15} className="text-muted-foreground shrink-0" />
              <span className="text-[13px] font-medium text-foreground">
                历史版本
              </span>
              <span className="text-[12px] text-muted-foreground tabular-nums">
                {editions.length} / {MAX_EDITIONS_PER_BOOK}
              </span>
            </div>
            {showAdvanced ? (
              <ChevronDown size={16} className="text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight size={16} className="text-muted-foreground shrink-0" />
            )}
          </button>

          {showAdvanced && (
            <div className="border-t border-border/70 max-h-[52vh] overflow-y-auto">
              <BookEditionsStep
                book={book}
                resolvedHall={resolvedHall}
                currentBookLayout={currentBookLayout ?? book.layoutConfig}
                currentFamilyLayout={currentFamilyLayout}
                auditIssues={auditIssues}
                onGenerateNewEdition={onGenerateNewEdition}
                onPrevStep={onClose}
              />
            </div>
          )}
        </div>
      </ModalBody>
    </ModalShell>
  );
};
