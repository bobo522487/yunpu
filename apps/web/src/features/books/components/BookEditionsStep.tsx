import { MAX_EDITIONS_PER_BOOK } from '@yunpu/shared';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  Info,
  Printer,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useProjectId } from '../../../hooks/useProjectId';
import { errorMessage } from '../../../lib/api';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { useBookActions, useBookEditionsQuery } from '../queries';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
} from '../bookFormat';
import { generateProofHtmlDocument } from '../bookProofHtml';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import type { BookEdition, BookRecord } from '../types';
import { BookCoverThumb } from './BookCoverThumb';
import { BookReaderModal } from './BookReaderModal';
import { HelpTipButton } from './HelpTipButton';

const EMPTY_EDITIONS: BookEdition[] = [];

export interface GenerateEditionOptions {
  publishToMobile: boolean;
}

interface BookEditionsStepProps {
  book: BookRecord;
  auditIssues?: BookArticleAuditIssue[];
  onGenerateNewEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
  onPrevStep: () => void;
}

function triggerHtmlDownload(filename: string, html: string) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const BookEditionsStep: React.FC<BookEditionsStepProps> = ({
  book,
  auditIssues = [],
  onGenerateNewEdition,
  onPrevStep,
}) => {
  const activeProjectId = useProjectId();
  const { deleteEdition, finalizeEditionPrint, setEditionPublished } =
    useBookActions(activeProjectId);
  const { data: editions = EMPTY_EDITIONS } = useBookEditionsQuery(
    activeProjectId,
    book.id,
  );

  const [readerEdition, setReaderEdition] = useState<BookEdition | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BookEdition | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [publishToMobile, setPublishToMobile] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [printTarget, setPrintTarget] = useState<BookEdition | null>(null);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string>('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    [],
  );

  const notify = (msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setActionToast((curr) => (curr === msg ? '' : curr));
    }, 3200);
  };

  const atLimit = editions.length >= MAX_EDITIONS_PER_BOOK;

  const handleGenerate = async () => {
    if (generating || atLimit) return;
    setGenerating(true);
    try {
      const created = await onGenerateNewEdition({ publishToMobile });
      if (created) {
        notify(
          publishToMobile
            ? '已生成谱书版本并同步到手机端'
            : '已生成谱书版本',
        );
        setReaderEdition(created);
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadProof = (edition: BookEdition) => {
    const html = generateProofHtmlDocument(book, edition, 'proof');
    triggerHtmlDownload(
      `${book.bookName}-校对稿-${edition.createdAt.slice(0, 10)}.html`,
      html,
    );
    notify('已导出校对稿文件');
  };

  const handleRequestPrint = (edition: BookEdition) => {
    setPrintError(null);
    setPrintTarget(edition);
  };

  const handleConfirmPrint = async () => {
    if (!printTarget || printingId) return;
    setPrintingId(printTarget.id);
    setPrintError(null);
    try {
      // 必须先等待定稿状态成功落库，再下载印刷版 HTML（ADR-0099）。
      await finalizeEditionPrint(book.id, printTarget.id);
      const html = generateProofHtmlDocument(book, printTarget, 'print');
      triggerHtmlDownload(
        `${book.bookName}-高清印刷版-${printTarget.createdAt.slice(0, 10)}.html`,
        html,
      );
      notify('已定稿谱书版本并开始下载高清印刷版');
      setPrintTarget(null);
    } catch (err) {
      setPrintError(errorMessage(err));
    } finally {
      setPrintingId(null);
    }
  };

  const handleTogglePublish = async (edition: BookEdition) => {
    if (publishingId) return;
    const nextPublished = !edition.publishedAt;
    setPublishingId(edition.id);
    try {
      await setEditionPublished(book.id, edition.id, nextPublished);
      notify(
        nextPublished
          ? '已同步该谱书版本到手机端'
          : '已取消该谱书版本的手机端同步',
      );
    } catch (err) {
      notify(`更新手机端同步状态失败：${errorMessage(err)}`);
    } finally {
      setPublishingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteEdition(book.id, deleteTarget.id);
      notify('已删除谱书版本');
      setDeleteTarget(null);
    } catch (err) {
      notify(`删除谱书版本失败：${errorMessage(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  const printDescription = printTarget
    ? `将定稿并下载生成于 ${printTarget.createdAt} 的谱书版本（共 ${printTarget.pageCount} 页）。定稿仅更新版本状态，不会收取费用，也不会自动同步到手机端。${
        printError ? `\n上次操作失败：${printError}，可点击下方按钮重试。` : ''
      }`
    : '';

  return (
    <div
      data-testid="book-editions-step"
      className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6"
    >
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            <h2 className="yp-h2 text-foreground truncate">
              {book.bookName} · 谱书版本
            </h2>
            <span className="text-[13px] font-medium text-muted-foreground tabular-nums shrink-0">
              {editions.length} / {MAX_EDITIONS_PER_BOOK}
            </span>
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
            {auditIssues.length > 0 && (
              <span className="text-[12px] text-amber-700 dark:text-amber-300 font-medium">
                有 {auditIssues.length} 篇谱文尚未定稿或已删除
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onPrevStep}
              className="yp-touch-target gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft size={13} />
              <span>上一步：设置版式</span>
            </Button>
          </div>
        </div>

        {/* Generation Controls */}
        <div className="rounded-xl border border-border bg-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <h3 className="text-[13px] font-semibold text-foreground">
              生成新谱书版本
            </h3>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              每次生成都会将当前目录结构、谱文正文、谱系范围与版式参数固化为独立快照（单本谱书最多保留{' '}
              {MAX_EDITIONS_PER_BOOK} 份谱书版本）。修改草稿后请重新生成。
            </p>
            {atLimit && (
              <p className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
                已达 {MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧谱书版本后再生成。
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
            <label className="yp-touch-target inline-flex items-center gap-2 text-[12px] text-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={publishToMobile}
                onChange={(e) => setPublishToMobile(e.target.checked)}
                className="cursor-pointer"
              />
              <span className="inline-flex items-center gap-1">
                <Smartphone size={12} />
                同步到手机端
              </span>
            </label>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={generating || atLimit}
              data-testid="generate-edition-button"
              className="yp-touch-target gap-1.5 whitespace-nowrap shrink-0"
            >
              <Sparkles size={14} />
              <span>{generating ? '正在生成…' : '生成谱书版本'}</span>
            </Button>
          </div>
        </div>
        <p className="text-[12px] leading-relaxed text-muted-foreground -mt-2">
          勾选「同步到手机端」后，本次生成的谱书版本会显示在小程序「查看谱书」里；生成或定稿印刷版不会自动同步。
        </p>

        {/* Notice Banner */}
        <div className="rounded-xl border border-border bg-[var(--surface-subtle)] px-4 py-3 flex items-start gap-2.5 text-[12px] text-muted-foreground">
          <Info size={15} className="text-primary shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            每份谱书版本都是生成那一刻的定稿快照，方便留存、对照。可生成多份，互不覆盖；已同步到手机端的版本仅展示已发布内容。
          </p>
        </div>

        {/* Edition Cards */}
        {editions.length > 0 ? (
          <div className="space-y-3.5">
            {editions.map((edition, idx) => {
              const published = Boolean(edition.publishedAt);
              const finalized = edition.printStatus === 'finalized';
              const isPublishing = publishingId === edition.id;
              return (
                <div
                  key={edition.id}
                  data-testid={`book-edition-card-${edition.id}`}
                  className="rounded-xl border border-border bg-card p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
                >
                  <div className="flex flex-col sm:flex-row items-start gap-4 min-w-0">
                    <BookCoverThumb
                      bookName={book.bookName}
                      volumeNo={book.volumeNo}
                      bindingStyle={edition.bindingStyle}
                      size="md"
                    />

                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-foreground">
                          谱书版本 #{editions.length - idx}
                        </span>
                        <span className="text-[12px] text-muted-foreground">
                          · {BINDING_LABELS[edition.bindingStyle]} ·{' '}
                          {LINEAGE_STYLE_LABELS[edition.lineageStyle]}
                        </span>
                        {finalized && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 size={12} />
                            <span>已定稿</span>
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[12px] font-medium ${
                            published
                              ? 'bg-primary/10 text-primary'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          <Smartphone size={11} />
                          <span>{published ? '已同步手机端' : '未同步手机端'}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground tabular-nums">
                        <span>
                          尺寸规格：{PAPER_SIZE_LABELS[edition.paperSize]}
                        </span>
                        <span>总页数：{edition.pageCount} 页</span>
                        <span className="inline-flex items-center gap-1">
                          <span>谱系人数：{edition.memberCount} 人</span>
                          <HelpTipButton tipKey="book-member-count" />
                        </span>
                        <span className="inline-flex items-center gap-2">
                          <span>
                            总字数：{edition.wordCount.toLocaleString()} 字
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleTogglePublish(edition)}
                            disabled={isPublishing}
                            aria-pressed={published}
                            data-testid={`edition-publish-toggle-${edition.id}`}
                            className="yp-touch-target inline-flex items-center gap-1 h-6 px-2 rounded border border-border bg-background text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Smartphone size={11} />
                            <span>
                              {isPublishing
                                ? '处理中…'
                                : published
                                  ? '取消同步'
                                  : '同步到手机端'}
                            </span>
                          </button>
                        </span>
                      </div>

                      <div className="text-[12px] text-muted-foreground font-mono tabular-nums">
                        生成时间：{edition.createdAt}
                        {edition.publishedAt && (
                          <span className="ml-3 font-sans">
                            最近同步：{edition.publishedAt}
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
                      onClick={() => setReaderEdition(edition)}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      <Eye size={13} />
                      <span>在线预览</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleDownloadProof(edition)}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      <Download size={13} />
                      <span>下载校对稿</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleRequestPrint(edition)}
                      disabled={printingId === edition.id}
                      data-testid={`edition-print-button-${edition.id}`}
                      className="yp-touch-target h-8 gap-1.5 text-[12px] whitespace-nowrap"
                    >
                      <Printer size={13} />
                      <span>
                        {printingId === edition.id
                          ? '定稿中…'
                          : finalized
                            ? '下载高清印刷版'
                            : '生成高清印刷版'}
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
            <p className="text-[13px] text-muted-foreground">
              当前谱书尚未生成谱书版本，点击上方「生成谱书版本」即可固化为可预览、可下载的快照。
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleGenerate()}
              disabled={generating}
              className="yp-touch-target gap-1.5"
            >
              <Sparkles size={14} />
              <span>
                {generating ? '正在生成…' : '立即生成第一份谱书版本'}
              </span>
            </Button>
          </div>
        )}
      </div>

      <BookReaderModal
        open={Boolean(readerEdition)}
        book={book}
        edition={readerEdition}
        onClose={() => setReaderEdition(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除谱书版本"
        description={`确定要删除生成于 ${deleteTarget?.createdAt || ''} 的谱书版本快照吗？删除后不会影响当前目录编排与版式设置。`}
        confirmLabel={deleting ? '删除中…' : '确认删除'}
        pending={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />

      <ConfirmDialog
        open={Boolean(printTarget)}
        title="生成高清印刷版"
        description={printDescription}
        confirmLabel={
          printingId
            ? '定稿中…'
            : printError
              ? '重试生成并下载'
              : '确认并下载'
        }
        pending={Boolean(printingId)}
        onCancel={() => {
          if (!printingId) {
            setPrintTarget(null);
            setPrintError(null);
          }
        }}
        onConfirm={() => void handleConfirmPrint()}
      />
    </div>
  );
};
