import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  History,
  Loader2,
  Rocket,
  Unlink,
} from 'lucide-react';
import { MAX_EDITIONS_PER_BOOK } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { formatEditionTimestamp } from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import type { BookEditionSummary } from '../types';

export interface BookPublishPopoverProps {
  publishedEdition: BookEditionSummary | null;
  publishedSeq: number | null;
  isOutdated: boolean;
  outdatedLabel?: string;
  livePageCount: number;
  editionsCount: number;
  atLimit: boolean;
  auditIssues: BookArticleAuditIssue[];
  publishing: boolean;
  publishStage?: string;
  unpublishing: boolean;
  busy: boolean;
  onBuildAndPublish: () => Promise<void>;
  onUnpublish: () => Promise<void>;
  onOpenVersionsModal: () => void;
}

/**
 * 谱书「发布（小程序可见）」轻量弹窗（ADR-0200，对应 NocoDB Publish）：
 * - 顶栏唯一实心主按钮，有未发布修改时显示蓝色/白色小圆点；
 * - 聚焦小程序上线、更新、下线（取消发布）主闭环，底部提供历史版本与 PDF 导出直达入口。
 */
export const BookPublishPopover: React.FC<BookPublishPopoverProps> = ({
  publishedEdition,
  publishedSeq,
  isOutdated,
  outdatedLabel,
  livePageCount,
  editionsCount,
  atLimit,
  auditIssues,
  publishing,
  publishStage,
  unpublishing,
  busy,
  onBuildAndPublish,
  onUnpublish,
  onOpenVersionsModal,
}) => {
  const [open, setOpen] = useState(false);

  const publishedTimeLabel = publishedEdition
    ? formatEditionTimestamp(
        publishedEdition.publishedAt || publishedEdition.createdAt,
      )
    : '';

  const showUpdateDot = !publishedEdition || isOutdated;
  const triggerLabel =
    publishedEdition && isOutdated ? '发布更新' : '发布';
  const primaryCtaLabel = publishing
    ? publishStage || '发布中…'
    : !publishedEdition
      ? '发布到小程序'
      : isOutdated
        ? '发布更新到小程序'
        : '重新发布最新版本';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          data-testid="book-topbar-publish-btn"
          className="yp-touch-target relative h-8 gap-1.5 px-3 text-[12px]"
        >
          <Rocket size={13} aria-hidden="true" />
          <span>{triggerLabel}</span>
          {showUpdateDot && (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-primary-foreground/90"
            />
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        data-testid="book-publish-popover"
        className="w-[310px] p-0 overflow-hidden"
      >
        {/* 当前小程序线上状态 */}
        <div className="border-b border-border/80 px-3.5 py-3 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            {publishedEdition && publishedSeq != null ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span>已发布 #{publishedSeq} · 小程序可见</span>
                </span>
                {isOutdated && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[12px] font-medium text-primary">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                    <span>{outdatedLabel ?? '有未发布更改'}</span>
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                <Globe size={14} className="text-muted-foreground" aria-hidden="true" />
                <span>草稿 · 仅编纂者可见</span>
              </span>
            )}
          </div>

          <p className="text-[12px] text-muted-foreground tabular-nums">
            {publishedEdition
              ? `线上 ${publishedEdition.pageCount} 页 · ${publishedEdition.memberCount} 人 · ${publishedTimeLabel}`
              : `当前实时编排 ${livePageCount} 页，发布后族人可在小程序中阅览`}
          </p>

          {auditIssues.length > 0 && (
            <p className="inline-flex items-center gap-1 text-[12px] text-amber-700 dark:text-amber-300">
              <AlertTriangle size={12} aria-hidden="true" />
              <span>检测到 {auditIssues.length} 处谱文断链，建议检查后再发</span>
            </p>
          )}
        </div>

        {/* 发布 / 下线主操作 */}
        <div className="p-3.5 space-y-2">
          <Button
            type="button"
            size="sm"
            data-testid="book-popover-publish-confirm-btn"
            disabled={busy || livePageCount === 0 || atLimit}
            onClick={() => void onBuildAndPublish()}
            className="yp-touch-target h-9 w-full gap-1.5 text-[13px]"
          >
            {publishing ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <Rocket size={14} aria-hidden="true" />
            )}
            <span>{primaryCtaLabel}</span>
          </Button>

          {atLimit && (
            <p className="text-[12px] text-amber-700 dark:text-amber-300">
              版本快照已达上限（{editionsCount}/{MAX_EDITIONS_PER_BOOK}），请先清理旧版本。
            </p>
          )}

          {publishedEdition && (
            <button
              type="button"
              data-testid="book-popover-unpublish-btn"
              disabled={busy}
              onClick={() => void onUnpublish()}
              className="yp-touch-target flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border/80 text-[12px] font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive disabled:opacity-50"
            >
              {unpublishing ? (
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              ) : (
                <Unlink size={13} aria-hidden="true" />
              )}
              <span>取消发布（小程序下线）</span>
            </button>
          )}
        </div>

        {/* 历史版本与 PDF 导出直达 */}
        <div className="border-t border-border/80 bg-[var(--surface-subtle)]/50 px-3.5 py-2">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenVersionsModal();
            }}
            className="yp-touch-target flex w-full cursor-pointer items-center justify-between text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <span className="inline-flex items-center gap-1.5">
              <History size={13} aria-hidden="true" />
              <span>历史版本与 PDF 导出</span>
            </span>
            <span className="tabular-nums text-muted-foreground">
              {editionsCount} / {MAX_EDITIONS_PER_BOOK}
            </span>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
};
