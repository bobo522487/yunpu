import React, { useEffect, useMemo, useState } from 'react';
import {
  BookCheck,
  CheckCircle2,
  FilePlus2,
  Globe,
  Loader2,
  QrCode,
  Sparkles,
  Unlink,
} from 'lucide-react';
import {
  MAX_EDITIONS_PER_BOOK,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ModalBody, ModalHeader, ModalShell } from '@/components/ui/modal';
import { useProjectId } from '../../../hooks/useProjectId';
import { formatEditionTimestamp } from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  useBookEditionWorkflow,
  type GenerateEditionOptions,
} from '../editions';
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
import { BookEditionsStep } from './BookEditionsStep';

export interface BookPublishModalProps {
  open: boolean;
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
 * 谱书「制作与发布」中心（薄视图壳）：
 * 所有谱书版本状态解析、新鲜度判定与发布编排下沉至 `books/editions` 深模块。
 */
export const BookPublishModal: React.FC<BookPublishModalProps> = ({
  open,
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
  const actions = useBookActions(projectId);
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    if (!open) {
      setShowQr(false);
    }
  }, [open]);

  const liveContext = useMemo(
    () => ({
      liveContentHash,
      livePages,
      livePageCount,
      currentBookLayout: currentBookLayout ?? book.layoutConfig,
      currentFamilyLayout,
      fallbackBookLayout: book.layoutConfig,
    }),
    [
      liveContentHash,
      livePages,
      livePageCount,
      currentBookLayout,
      currentFamilyLayout,
      book.layoutConfig,
    ],
  );

  const workflow = useBookEditionWorkflow({
    book,
    editions,
    resolvedHall,
    liveContext,
    freshnessEnabled: open,
    onGenerateNewEdition,
    actions,
  });

  const {
    publishedEdition,
    publishedSeq,
    publishedFreshness,
    atLimit,
    creatingDraft,
    publishing,
    publishStage,
    unpublishing,
    busy,
  } = workflow;

  const handleCreateDraft = async () => {
    const result = await workflow.createDraft(true);
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      if (atLimit) toast.warning(result.error);
      else toast.error(result.error);
    }
  };

  const handleBuildAndPublish = async () => {
    const result = await workflow.buildAndPublish();
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      if (atLimit) toast.warning(result.error);
      else toast.error(result.error);
    }
  };

  const handleUnpublish = async () => {
    const result = await workflow.unpublishCurrent();
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      toast.error(result.error);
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
        if (!busy) onClose();
      }}
      size="lg"
      zIndexClass="z-[95]"
      closeOnBackdrop={!busy}
      closeOnEsc={!busy}
      ariaLabelledBy="book-publish-modal-title"
    >
      <ModalHeader
        title={`制作与导出 · 《${book.bookName}》`}
        titleId="book-publish-modal-title"
        icon={
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <BookCheck className="h-4 w-4" aria-hidden="true" />
          </span>
        }
        onClose={() => {
          if (!busy) onClose();
        }}
        closeDisabled={busy}
      />

      <ModalBody className="space-y-4">
        {/* 1. 顶部线上发布状态栏（全书唯一线上版本） */}
        <div
          data-testid="book-publish-status-card"
          className="rounded-xl border border-border bg-card p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {publishedEdition && publishedSeq != null ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 size={13} aria-hidden />
                      <span>已发布 #{publishedSeq} · 族人可见</span>
                    </span>
                    {publishedFreshness.isOutdated && (
                      <span
                        data-testid="book-publish-stale-badge"
                        className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300"
                      >
                        {publishedFreshness.badgeLabel ?? '内容已更新'}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground">
                    <Globe size={13} aria-hidden />
                    <span>未发布 · 仅编纂者可见</span>
                  </span>
                )}
              </div>

              <p className="text-[12px] text-muted-foreground tabular-nums">
                {publishedEdition
                  ? `线上 ${publishedEdition.pageCount} 页 · ${publishedEdition.memberCount} 人 · ${publishedTimeLabel}`
                  : `当前实时编排 ${livePageCount} 页`}
              </p>
            </div>

            {publishedEdition && (
              <div className="flex items-center gap-1.5 shrink-0">
                {bookQrCode?.resolvedDataUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowQr((v) => !v)}
                    className="yp-touch-target h-8 gap-1.5 text-[12px]"
                  >
                    <QrCode size={13} aria-hidden />
                    <span>{showQr ? '收起二维码' : '扫码阅读'}</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="book-unpublish-btn"
                  disabled={busy}
                  onClick={() => void handleUnpublish()}
                  className="yp-touch-target h-8 gap-1 text-[12px] text-muted-foreground hover:text-destructive"
                >
                  {unpublishing ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Unlink size={13} aria-hidden />
                  )}
                  <span>取消发布</span>
                </Button>
              </div>
            )}
          </div>

          {publishedEdition && showQr && bookQrCode?.resolvedDataUrl && (
            <div className="flex items-center gap-3.5 rounded-lg border border-border/70 bg-[var(--surface-subtle)] p-3">
              <img
                src={bookQrCode.resolvedDataUrl}
                alt="谱书阅读二维码"
                className="h-20 w-20 rounded-md border border-border bg-white p-1 shrink-0 object-contain"
              />
              <div className="space-y-0.5 min-w-0">
                <p className="text-[13px] font-medium text-foreground">
                  微信扫码阅读
                </p>
                <p className="text-[12px] text-muted-foreground truncate">
                  《{book.bookName}》 #{publishedSeq}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 2. 主操作条：制作新草稿（默认）+ 制作并发布（次级快捷） */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              data-testid="book-create-draft-btn"
              disabled={busy || livePageCount === 0 || atLimit}
              onClick={() => void handleCreateDraft()}
              className="yp-touch-target h-9 px-3.5 gap-1.5 text-[13px]"
            >
              {creatingDraft ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <FilePlus2 size={14} aria-hidden />
              )}
              <span>{creatingDraft ? '制作中…' : '制作新草稿'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="book-one-click-publish-btn"
              disabled={busy || livePageCount === 0 || atLimit}
              onClick={() => void handleBuildAndPublish()}
              className="yp-touch-target h-9 px-3.5 gap-1.5 text-[13px]"
            >
              {publishing ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Sparkles size={14} aria-hidden />
              )}
              <span>
                {publishing ? publishStage || '发布中…' : '制作并发布'}
              </span>
            </Button>
          </div>

          <div className="flex items-center gap-2 text-[12px] text-muted-foreground tabular-nums">
            <span>
              草稿与版本 {editions.length} / {MAX_EDITIONS_PER_BOOK}
            </span>
            {atLimit && (
              <span className="font-medium text-amber-700 dark:text-amber-300">
                已达上限
              </span>
            )}
            {auditIssues.length > 0 && (
              <span className="font-medium text-amber-700 dark:text-amber-300">
                {auditIssues.length} 处断链
              </span>
            )}
          </div>
        </div>

        {/* 3. 草稿与版本列表（直接展开，不折叠） */}
        <div className="max-h-[48vh] overflow-y-auto pr-0.5">
          <BookEditionsStep
            book={book}
            resolvedHall={resolvedHall}
            livePageCount={livePageCount}
            livePages={livePages}
            liveContentHash={liveContentHash}
            currentBookLayout={currentBookLayout ?? book.layoutConfig}
            currentFamilyLayout={currentFamilyLayout}
            auditIssues={auditIssues}
            embeddedInBuildModal
            onGenerateNewEdition={onGenerateNewEdition}
          />
        </div>
      </ModalBody>
    </ModalShell>
  );
};
