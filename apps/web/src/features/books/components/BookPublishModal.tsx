import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  BookEditionsStep,
  resolveEditionSeq,
  type GenerateEditionOptions,
} from './BookEditionsStep';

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
 * 谱书「制作与发布」中心：
 * - 顶部线上状态条：一眼区分「尚未发布 · 仅编纂者可见」与「已发布 #N · 族人可见」（全书唯一线上版），支持展开扫码与取消发布；
 * - 主操作条：主按钮「制作新草稿」（安全生成仅编纂者可见的不可变草稿）+ 次按钮「制作并发布」；
 * - 主体列表：默认直接平铺全部草稿与已发布版本（固定编号 #editionSeq），支持预览、单键发布、下载电子版/印刷级 PDF 与删除。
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
  const {
    setEditionPublished,
    uploadEditionPdf,
    createEditionPrintJob,
    fetchEditionPrintJob,
    loadEditionDetail,
  } = useBookActions(projectId);

  const [creatingDraft, setCreatingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishStage, setPublishStage] = useState('');
  const [unpublishing, setUnpublishing] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setShowQr(false);
    }
  }, [open]);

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
  const publishedIndex = useMemo(
    () =>
      publishedEdition
        ? editions.findIndex((e) => e.id === publishedEdition.id)
        : -1,
    [editions, publishedEdition],
  );
  const publishedSeq = publishedEdition
    ? resolveEditionSeq(
        publishedEdition,
        publishedIndex >= 0 ? editions.length - publishedIndex : 1,
      )
    : null;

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
  const busy = creatingDraft || publishing || unpublishing;

  const handleCreateDraft = async () => {
    if (busy) return;
    if (atLimit) {
      toast.warning(
        `已达 ${MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧草稿后再制作`,
      );
      return;
    }
    setCreatingDraft(true);
    try {
      const created = await onGenerateNewEdition({ publishToMobile: false });
      if (created && mountedRef.current) {
        const seqLabel = created.editionSeq ? ` #${created.editionSeq}` : '';
        toast.success(`已制作草稿${seqLabel}（仅编纂者可见）`);
      }
    } catch (err) {
      if (mountedRef.current) {
        toast.error(`制作草稿失败：${errorMessage(err)}`);
      }
    } finally {
      if (mountedRef.current) {
        setCreatingDraft(false);
      }
    }
  };

  const handleBuildAndPublish = async () => {
    if (busy) return;
    if (atLimit) {
      toast.warning(
        `已达 ${MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧草稿后再制作`,
      );
      return;
    }
    const prevSeq = publishedSeq;
    setPublishing(true);
    setPublishStage('制作草稿…');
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
      setPublishStage('发布上线…');
      await setEditionPublished(book.id, created.id, true);
      if (mountedRef.current) {
        const seqLabel = created.editionSeq ? ` #${created.editionSeq}` : '';
        toast.success(
          prevSeq != null
            ? `已制作并发布${seqLabel}，原 #${prevSeq} 已转为草稿`
            : `已制作并发布${seqLabel}，族人现可查阅`,
        );
      }
    } catch (err) {
      if (mountedRef.current) {
        toast.error(`制作并发布失败：${errorMessage(err)}`);
      }
    } finally {
      if (mountedRef.current) {
        setPublishing(false);
        setPublishStage('');
      }
    }
  };

  const handleUnpublish = async () => {
    if (!publishedEdition || busy) return;
    setUnpublishing(true);
    try {
      await setEditionPublished(book.id, publishedEdition.id, false);
      toast.success(
        publishedSeq != null
          ? `已取消发布 #${publishedSeq}，现已转为草稿`
          : '已取消发布',
      );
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
        if (!busy) onClose();
      }}
      size="lg"
      zIndexClass="z-[95]"
      closeOnBackdrop={!busy}
      closeOnEsc={!busy}
      ariaLabelledBy="book-publish-modal-title"
    >
      <ModalHeader
        title={`制作谱书 · 《${book.bookName}》`}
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
                    {hasUpdatesSincePublish && (
                      <span
                        data-testid="book-publish-stale-badge"
                        className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300"
                      >
                        内容已更新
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
