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
  isEditionLayoutStale,
  MAX_EDITIONS_PER_BOOK,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ModalBody, ModalHeader, ModalShell } from '@/components/ui/modal';
import { useProjectId } from '../../../hooks/useProjectId';
import { errorMessage } from '../../../lib/api';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  useBookActions,
  useBookEditionsQuery,
  type ResolvedBookQrCode,
} from '../queries';
import type { BookEdition, BookEditionSummary, BookRecord } from '../types';
import { BookEditionsStep, type GenerateEditionOptions } from './BookEditionsStep';
import { useBookEditionExport } from '../hooks/useBookEditionExport';

export interface BookPublishModalProps {
  open: boolean;
  initialShowAdvanced?: boolean;
  book: BookRecord;
  livePageCount: number;
  resolvedHall?: string;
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
 * 聚焦式「发布给族人」弹窗（ADR-0173）：
 * - 默认仅展示发布状态、一键发布给族人看、小程序扫码分享与取消发布；
 * - 历史版本管理、印刷级 CMYK PDF（裁切线/出血）、缺字与缺图印前检查折叠在底部「历史版本与印前检查」。
 */
export const BookPublishModal: React.FC<BookPublishModalProps> = ({
  open,
  initialShowAdvanced = false,
  book,
  livePageCount,
  resolvedHall,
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
    if (!publishedEdition) return false;
    if (publishedEdition.pageCount !== livePageCount) return true;
    if (
      currentFamilyLayout &&
      isEditionLayoutStale(publishedEdition.layoutSnapshot, currentFamilyLayout)
    ) {
      return true;
    }
    return false;
  }, [publishedEdition, livePageCount, currentFamilyLayout]);

  const atLimit = editions.length >= MAX_EDITIONS_PER_BOOK;

  const handleOneClickPublish = async () => {
    if (publishing || unpublishing) return;
    if (atLimit) {
      setShowAdvanced(true);
      toast.warning(
        `已达 ${MAX_EDITIONS_PER_BOOK} 份历史版本上限，请先在下方清理一条旧版本后再发布`,
      );
      return;
    }
    setPublishing(true);
    setPublishStage('正在整理谱书内容…');
    try {
      const created = await onGenerateNewEdition({ publishToMobile: false });
      if (!created || !mountedRef.current) return;
      setPublishStage('正在生成手机可看电子谱…');
      const ready = await ensureSharedDigitalPdfForMobile(
        created,
        (stage: string) => {
          if (mountedRef.current) setPublishStage(stage || '正在生成电子谱…');
        },
      );
      if (!ready || !mountedRef.current) return;
      setPublishStage('正在上线发布…');
      await setEditionPublished(book.id, created.id, true);
      if (mountedRef.current) {
        toast.success('发布成功！族人现在可以扫码在手机上翻阅这本谱书了');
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
      toast.success('已取消发布，族人小程序端将不再显示此谱书');
    } catch (err) {
      toast.error(`取消发布失败：${errorMessage(err)}`);
    } finally {
      if (mountedRef.current) setUnpublishing(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={() => {
        if (!publishing && !unpublishing) onClose();
      }}
      size={showAdvanced ? 'xl' : 'md'}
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
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                {publishedEdition ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 size={13} />
                    已发布给族人
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground">
                    <Globe size={13} />
                    尚未发布
                  </span>
                )}
                {hasUpdatesSincePublish && (
                  <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300">
                    内容有更新，建议重新发布
                  </span>
                )}
              </div>

              <p className="text-[13px] text-muted-foreground leading-relaxed">
                {publishedEdition
                  ? `当前线上版本共 ${publishedEdition.pageCount} 页 · ${publishedEdition.memberCount} 位族人（更新于 ${publishedEdition.publishedAt || publishedEdition.createdAt}）。`
                  : `当前草稿共 ${livePageCount} 页。点击下方按钮后，系统会自动整理成书并同步到手机端，族人扫码即可翻阅。`}
              </p>
            </div>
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
                  ? publishStage || '正在发布…'
                  : publishedEdition
                    ? '更新已发布版本'
                    : '一键发布给族人看'}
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

          {/* 已发布后展示扫码分享卡片 */}
          {publishedEdition && bookQrCode?.resolvedDataUrl && (
            <div className="flex items-center gap-4 rounded-lg border border-border/70 bg-[var(--surface-subtle)] p-3">
              <img
                src={bookQrCode.resolvedDataUrl}
                alt="谱书阅读二维码"
                className="h-20 w-20 rounded-md border border-border bg-white p-1 shrink-0 object-contain"
              />
              <div className="space-y-1 min-w-0">
                <p className="text-[13px] font-medium text-foreground">
                  手机扫码阅读电子谱
                </p>
                <p className="text-[12px] text-muted-foreground leading-relaxed">
                  把二维码截图发到家族微信群，族人长按识别就能在手机上翻阅这本《{book.bookName}》。
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 折叠区：历史版本与印前检查（完整保留 BookEditionsStep 专业能力） */}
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
              <span className="text-[13px] font-medium text-foreground truncate">
                历史版本与印前检查
              </span>
              <span className="text-[12px] text-muted-foreground hidden sm:inline">
                （印刷级 CMYK PDF / 裁切线 / 历史快照 {editions.length} 份）
              </span>
            </div>
            {showAdvanced ? (
              <ChevronDown size={16} className="text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight size={16} className="text-muted-foreground shrink-0" />
            )}
          </button>

          {showAdvanced && (
            <div className="border-t border-border/70 max-h-[55vh] overflow-y-auto">
              <BookEditionsStep
                book={book}
                resolvedHall={resolvedHall}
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
