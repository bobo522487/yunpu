import { getFontLabel, resolvePaperDimensionsMm } from '@yunpu/book-engine';
import {
  MAX_EDITIONS_PER_BOOK,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import React, { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Loader2,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Sparkles,
  Trash2,
  Unlink,
} from 'lucide-react';
import { toast } from 'sonner';
import { useEmbeddedSidebarToggle } from '@/components/layout/project-shell-context';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';
import { downloadProjectHeritageArchive } from '../../dashboard/api';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_SHORT_LABELS,
  formatEditionTimestamp,
} from '../bookFormat';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import type {
  BookPreflightAction,
  BookPreflightReport,
} from '../domain/bookPreflightAudit';
import { BookPreflightCard } from './BookPreflightCard';
import {
  buildBookEditionReaderUrl,
  resolveEditionSeq,
  useBookEditionWorkflow,
  type GenerateEditionOptions,
} from '../editions';
import {
  useBookActions,
  type ResolvedBookQrCode,
} from '../queries';
import type {
  BookEdition,
  BookEditionSummary,
  BookLayoutConfig,
  BookPaperSize,
  BookRecord,
  CompiledPage,
} from '../types';
import { FrontMatterPage } from './FrontMatterPage';

export interface BookOverviewHubProps {
  projectId: string;
  books: readonly BookRecord[];
  book: BookRecord;
  editions: readonly BookEditionSummary[];
  surname?: string;
  resolvedHall?: string;
  livePageCount: number;
  livePages?: readonly unknown[];
  liveContentHash?: string;
  currentBookLayout: BookLayoutConfig;
  currentFamilyLayout?: FamilyLayoutConfigInput;
  auditIssues?: BookArticleAuditIssue[];
  preflightReport?: BookPreflightReport;
  onPreflightAction?: (action: BookPreflightAction) => void;
  canExportArchive?: boolean;
  bookQrCode?: ResolvedBookQrCode;
  onSelectBook: (bookId: string) => void;
  onOpenCreateBook: () => void;
  onEnterEditor: () => void;
  onGenerateNewEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
}

const LOGICAL_COVER_WIDTH_PX = 595;

export function formatPaperSizeCmLabel(paperSize: BookPaperSize): string {
  const shortLabel = PAPER_SIZE_SHORT_LABELS[paperSize] ?? '标准线装';
  const dims = resolvePaperDimensionsMm(paperSize);
  const wCm = (dims.widthMm / 10).toFixed(1);
  const hCm = (dims.heightMm / 10).toFixed(1);
  return `${shortLabel} (${wCm}cm × ${hCm}cm)`;
}

export function formatBookStyleSummary(layout: BookLayoutConfig): string {
  const parts = [
    BINDING_LABELS[layout.bindingStyle] ?? layout.bindingStyle,
    LINEAGE_STYLE_LABELS[layout.lineageStyle] ?? layout.lineageStyle,
    PAPER_SIZE_SHORT_LABELS[layout.paperSize] ?? layout.paperSize,
    getFontLabel(layout.fontFamily),
  ].filter(Boolean);
  return parts.join(' + ');
}

interface BookCoverThumbnailProps {
  book: BookRecord;
  layoutOverride?: BookLayoutConfig;
  resolvedHall?: string;
  widthPx: number;
  className?: string;
}

const BookCoverThumbnail: React.FC<BookCoverThumbnailProps> = ({
  book,
  layoutOverride,
  resolvedHall,
  widthPx,
  className = '',
}) => {
  const effectiveBook = useMemo<BookRecord>(
    () =>
      layoutOverride
        ? { ...book, layoutConfig: layoutOverride }
        : book,
    [book, layoutOverride],
  );
  const dims = resolvePaperDimensionsMm(effectiveBook.layoutConfig.paperSize);
  const logicalHeightPx = Math.round(
    (LOGICAL_COVER_WIDTH_PX * dims.heightMm) / Math.max(1, dims.widthMm),
  );
  const scale = widthPx / LOGICAL_COVER_WIDTH_PX;
  const heightPx = Math.round(logicalHeightPx * scale);

  const syntheticCoverPage = useMemo<CompiledPage>(
    () => ({
      pageNo: 0,
      type: 'cover',
      title: '封面',
      sectionCode: 'cover',
      headerTitle: effectiveBook.headerName || effectiveBook.bookName,
      eyebrowTitle: '',
      hallName: resolvedHall || effectiveBook.hallName || '',
    }),
    [effectiveBook.bookName, effectiveBook.hallName, effectiveBook.headerName, resolvedHall],
  );

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-[4px] border border-border/70 bg-muted/30 shadow-xs select-none pointer-events-none ${className}`}
      style={{ width: `${widthPx}px`, height: `${heightPx}px` }}
      aria-hidden="true"
    >
      <div
        style={{
          width: `${LOGICAL_COVER_WIDTH_PX}px`,
          height: `${logicalHeightPx}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <FrontMatterPage
          page={syntheticCoverPage}
          book={effectiveBook}
          resolvedHall={resolvedHall}
        />
      </div>
    </div>
  );
};

/**
 * 谱书前置总览页（Book Overview Hub，ADR-0229）：
 * - 顶部总览卡：真实封面缩略图、书名/支系/姓氏/堂号/体例、「立即生成 / 编辑谱书」双按钮、永久阅读地址与小程序码、版本配额进度条；
 * - 底部版本列表：每版缩略图、体例标签、发布切换与删除、尺寸/页数/世系人数/总字数四列指标，以及「在线预览 / 下载校对稿 / 生成高清印刷版」。
 */
export const BookOverviewHub: React.FC<BookOverviewHubProps> = ({
  projectId,
  books,
  book,
  editions,
  surname,
  resolvedHall,
  livePageCount,
  livePages,
  liveContentHash,
  currentBookLayout,
  currentFamilyLayout,
  auditIssues = [],
  preflightReport,
  onPreflightAction,
  canExportArchive = true,
  bookQrCode,
  onSelectBook,
  onOpenCreateBook,
  onEnterEditor,
  onGenerateNewEdition,
}) => {
  const sidebarToggle = useEmbeddedSidebarToggle();
  const actions = useBookActions(projectId);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [exportingArchive, setExportingArchive] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    edition: BookEditionSummary;
    seq: number;
  } | null>(null);

  const liveContext = useMemo(
    () => ({
      liveContentHash,
      livePages,
      livePageCount,
      currentBookLayout,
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
    freshnessEnabled: true,
    onGenerateNewEdition,
    actions,
  });

  const {
    publishedEdition,
    atLimit,
    creatingDraft,
    publishingId,
    publishingStage,
    downloadingId,
    downloadingStage,
    exportingPrintId,
    exportingPrintStage,
    deleting,
    busy,
  } = workflow;

  const primaryLinkEdition = publishedEdition ?? editions[0] ?? null;
  const readerRelativeUrl = primaryLinkEdition
    ? buildBookEditionReaderUrl(projectId, book.id, primaryLinkEdition.id)
    : '';
  const permanentUrl = useMemo(() => {
    if (!readerRelativeUrl) return '';
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}${readerRelativeUrl}`;
    }
    return readerRelativeUrl;
  }, [readerRelativeUrl]);

  const subtitle = useMemo(() => {
    const vol = (book.volumeNo ?? '').trim();
    const header = (book.headerName ?? '').trim();
    if (vol) return vol;
    if (header && header !== book.bookName.trim()) return header;
    return '';
  }, [book.volumeNo, book.headerName, book.bookName]);

  const displayHall = (resolvedHall || book.hallName || '').trim();
  const displaySurname = (surname || '').trim();
  const styleSummary = useMemo(
    () => formatBookStyleSummary(currentBookLayout),
    [currentBookLayout],
  );

  const editionCount = editions.length;
  const quotaPct = Math.min(
    100,
    Math.round((editionCount / Math.max(1, MAX_EDITIONS_PER_BOOK)) * 100),
  );

  const handleCopyPermanentUrl = async () => {
    if (!permanentUrl) return;
    try {
      await navigator.clipboard.writeText(permanentUrl);
      setCopiedUrl(true);
      toast.success('已复制永久阅读地址');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      toast.error('复制失败，请手动选中复制');
    }
  };

  const [preflightExpandedOverride, setPreflightExpandedOverride] = useState<
    boolean | null
  >(null);
  const [preflightConfirmOpen, setPreflightConfirmOpen] = useState(false);
  const preflightExpanded =
    preflightExpandedOverride ??
    Boolean(preflightReport && preflightReport.errorCount > 0);

  const executeGenerateNow = async () => {
    const result = await workflow.createDraft(false);
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      if (atLimit) toast.warning(result.error);
      else toast.error(result.error);
    }
  };

  const handleGenerateNow = async () => {
    if (preflightReport && preflightReport.errorCount > 0) {
      setPreflightConfirmOpen(true);
      return;
    }
    await executeGenerateNow();
  };

  const handleTogglePublish = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
    const result = await workflow.togglePublish(edition, seq);
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      toast.error(result.error);
    }
  };

  const handleDownloadProof = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
    const result = await workflow.downloadDigitalPdf(edition, seq);
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      toast.error(result.error);
    }
  };

  const handleExportPrint = async (
    edition: BookEditionSummary,
    seq: number,
  ) => {
    const result = await workflow.exportPrintPdf(edition, seq);
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      toast.error(result.error);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const result = await workflow.deleteEditionById(
      deleteTarget.edition,
      deleteTarget.seq,
    );
    setDeleteTarget(null);
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      toast.error(result.error);
    }
  };

  return (
    <div
      data-testid="book-overview-hub"
      className="flex-1 h-full overflow-y-auto bg-background"
    >
      {/* 顶部轻量工具栏：移动端侧栏按钮 + 多册切换 + 新建谱书 */}
      <div className="sticky top-0 z-10 flex h-12 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-xs lg:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          {sidebarToggle}
          <span className="text-[14px] font-semibold text-foreground">
            谱书总览
          </span>
          {books.length > 1 && (
            <select
              data-testid="book-overview-book-select"
              aria-label="切换谱书"
              value={book.id}
              onChange={(e) => onSelectBook(e.target.value)}
              className="h-7 max-w-[220px] rounded-md border border-border bg-background px-2 text-[12px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {books.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.volumeNo
                    ? `${item.bookName} · ${item.volumeNo}`
                    : item.bookName}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-2">
          {canExportArchive && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="book-overview-archive-btn"
              disabled={exportingArchive}
              title="导出家族传世归档包（GEDCOM 7.0 + 谱文 Markdown + 肖像与相册原图）"
              onClick={async () => {
                if (exportingArchive) return;
                setExportingArchive(true);
                try {
                  const result = await downloadProjectHeritageArchive(projectId);
                  toast.success(`已导出传世归档包：${result.fileName}`);
                } catch (err) {
                  toast.error(errorMessage(err));
                } finally {
                  setExportingArchive(false);
                }
              }}
              className="h-7 gap-1 px-2.5 text-[12px]"
            >
              {exportingArchive ? (
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              ) : (
                <Archive size={13} aria-hidden="true" />
              )}
              <span>{exportingArchive ? '打包中…' : '传世归档'}</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="book-overview-create-btn"
            onClick={onOpenCreateBook}
            className="h-7 gap-1 px-2.5 text-[12px]"
          >
            <Plus size={13} aria-hidden="true" />
            <span>新建谱书</span>
          </Button>
        </div>
      </div>

      <div className="mx-auto max-w-[1160px] space-y-6 px-4 py-6 lg:px-8">
        {/* 顶部总览主卡 */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-2xs lg:p-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(260px,0.9fr)_168px] lg:items-center">
            {/* 左区：封面缩略图 + 谱书信息 + 双主操作 */}
            <div className="flex min-w-0 items-start gap-5">
              <BookCoverThumbnail
                book={book}
                layoutOverride={currentBookLayout}
                resolvedHall={displayHall}
                widthPx={126}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div>
                  <h1 className="truncate text-[22px] font-bold tracking-tight text-foreground">
                    {book.bookName}
                  </h1>
                  {subtitle && (
                    <p className="mt-0.5 truncate text-[14px] text-muted-foreground">
                      {subtitle}
                    </p>
                  )}
                </div>

                <dl className="space-y-1 text-[13px] text-muted-foreground">
                  <div className="flex items-baseline gap-1.5">
                    <dt className="shrink-0">姓氏：</dt>
                    <dd className="truncate text-foreground">
                      {displaySurname || '—'}
                    </dd>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <dt className="shrink-0">堂号：</dt>
                    <dd className="truncate text-foreground">
                      {displayHall || '—'}
                    </dd>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <dt className="shrink-0">体例：</dt>
                    <dd className="truncate text-foreground" title={styleSummary}>
                      {styleSummary}
                    </dd>
                  </div>
                </dl>

                <div className="mt-2 flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    data-testid="book-overview-generate-btn"
                    disabled={busy || atLimit}
                    onClick={() => void handleGenerateNow()}
                    title={
                      atLimit
                        ? `每本谱书最多保留 ${MAX_EDITIONS_PER_BOOK} 个版本，请先删除旧版本`
                        : '按当前最新内容与版式编译生成一份新版本快照'
                    }
                    className="h-9 min-w-[108px] gap-1.5 px-4 text-[13px] font-medium"
                  >
                    {creatingDraft ? (
                      <Loader2
                        size={14}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Sparkles size={14} aria-hidden="true" />
                    )}
                    <span>{creatingDraft ? '正在生成…' : '立即生成'}</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    data-testid="book-overview-edit-btn"
                    onClick={onEnterEditor}
                    className="h-9 min-w-[108px] gap-1.5 border-primary/40 px-4 text-[13px] font-medium text-primary hover:bg-primary/5 hover:text-primary"
                  >
                    <Pencil size={14} aria-hidden="true" />
                    <span>编辑谱书</span>
                  </Button>
                </div>

                {!preflightReport && auditIssues.length > 0 && (
                  <p className="text-[12px] text-amber-600 dark:text-amber-400">
                    当前目录有 {auditIssues.length} 项谱文待校验，进入「编辑谱书」可查看详情。
                  </p>
                )}
              </div>
            </div>

            {/* 中右区：永久阅读地址 + 生成版本数进度条 */}
            <div className="flex flex-col justify-between gap-5 lg:border-l lg:border-border/70 lg:pl-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[12px] text-muted-foreground">
                  <span>永久地址：</span>
                  {publishedEdition ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 size={11} aria-hidden="true" />
                      已发布版本
                    </span>
                  ) : primaryLinkEdition ? (
                    <span className="text-[11px] text-muted-foreground">
                      指向最新版本
                    </span>
                  ) : null}
                </div>
                <input
                  type="text"
                  readOnly
                  data-testid="book-overview-permanent-url"
                  value={permanentUrl}
                  placeholder="生成首个版本后即可获取在线阅读地址"
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-9 w-full rounded-md border border-border bg-muted/40 px-3 text-[12px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <div className="flex items-center gap-4 text-[12px]">
                  <button
                    type="button"
                    data-testid="book-overview-copy-url-btn"
                    disabled={!permanentUrl}
                    onClick={() => void handleCopyPermanentUrl()}
                    className="inline-flex cursor-pointer items-center gap-1 font-medium text-primary transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {copiedUrl ? (
                      <Check size={12} aria-hidden="true" />
                    ) : (
                      <Copy size={12} aria-hidden="true" />
                    )}
                    <span>{copiedUrl ? '已复制' : '复制'}</span>
                  </button>
                  {permanentUrl ? (
                    <a
                      data-testid="book-overview-open-url-btn"
                      href={readerRelativeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-primary transition-opacity hover:opacity-80"
                    >
                      <ExternalLink size={12} aria-hidden="true" />
                      <span>打开</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-muted-foreground/50">
                      <ExternalLink size={12} aria-hidden="true" />
                      <span>打开</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between text-[12px] text-muted-foreground">
                  <span>生成版本数</span>
                  <span className="tabular-nums">
                    <strong className="font-semibold text-primary">
                      {editionCount}
                    </strong>{' '}
                    / {MAX_EDITIONS_PER_BOOK}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{ width: `${quotaPct}%` }}
                  />
                </div>
                {atLimit && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    已达版本数量上限，删除旧版本后即可继续生成。
                  </p>
                )}
              </div>
            </div>

            {/* 最右区：共享家谱小程序码 */}
            <div className="flex flex-col items-center justify-center gap-2 lg:border-l lg:border-border/70 lg:pl-6">
              {bookQrCode?.resolvedDataUrl || bookQrCode?.qrImageDataUrl ? (
                <img
                  src={bookQrCode.resolvedDataUrl || bookQrCode.qrImageDataUrl}
                  alt="共享家谱小程序码"
                  className="h-[124px] w-[124px] rounded-lg border border-border/70 bg-white object-contain p-1.5"
                />
              ) : (
                <div className="flex h-[124px] w-[124px] flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border bg-muted/30 text-muted-foreground">
                  <QrCode size={32} aria-hidden="true" />
                  <span className="text-[11px]">小程序码待生成</span>
                </div>
              )}
              <div className="text-center leading-tight">
                <p className="text-[12px] font-medium text-foreground">扫一扫</p>
                <p className="text-[11px] text-muted-foreground">
                  查看共享家谱
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 印前体检中心（ADR-0238） */}
        {preflightReport && (
          <BookPreflightCard
            bookName={book.bookName}
            report={preflightReport}
            expanded={preflightExpanded}
            onExpandedChange={setPreflightExpandedOverride}
            onAction={(action) => {
              if (onPreflightAction) {
                onPreflightAction(action);
              } else {
                onEnterEditor();
              }
            }}
          />
        )}

        {/* 底部历史生成版本列表 */}
        <section className="space-y-3.5">
          {editions.length === 0 ? (
            <div
              data-testid="book-overview-empty-editions"
              className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card/60 px-6 py-12 text-center"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <BookOpen size={20} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-[15px] font-semibold text-foreground">
                  尚未生成谱书版本
                </h2>
                <p className="text-[13px] text-muted-foreground">
                  点击上方「立即生成」固化当前版本快照，即可在线预览、下载校对稿或导出高清印刷版；也可以先点击「编辑谱书」调整目录与版式。
                </p>
              </div>
            </div>
          ) : (
            editions.map((edition, idx) => {
              const seq = resolveEditionSeq(edition, editions.length - idx);
              const isPublished = Boolean(edition.publishedAt);
              const snapLayout = edition.layoutSnapshot ?? currentBookLayout;
              const bindingLabel =
                BINDING_LABELS[snapLayout.bindingStyle] ??
                snapLayout.bindingStyle;
              const lineageLabel =
                LINEAGE_STYLE_LABELS[snapLayout.lineageStyle] ??
                snapLayout.lineageStyle;
              const paperCmLabel = formatPaperSizeCmLabel(snapLayout.paperSize);
              const readerHref = buildBookEditionReaderUrl(
                projectId,
                book.id,
                edition.id,
              );
              const isPublishingThis = publishingId === edition.id;
              const isDownloadingThis = downloadingId === edition.id;
              const isExportingThis = exportingPrintId === edition.id;
              const cardBusy =
                isPublishingThis ||
                isDownloadingThis ||
                isExportingThis ||
                deleting;

              return (
                <article
                  key={edition.id}
                  data-testid="book-overview-edition-card"
                  className="rounded-xl border border-border bg-card p-4 shadow-2xs transition-shadow hover:shadow-xs lg:p-5"
                >
                  <div className="flex flex-col gap-4 sm:flex-row">
                    {/* 左侧版本缩略图 */}
                    <div className="flex shrink-0 flex-col items-center gap-1.5">
                      <BookCoverThumbnail
                        book={book}
                        layoutOverride={snapLayout}
                        resolvedHall={displayHall}
                        widthPx={84}
                      />
                    </div>

                    {/* 右侧主体 */}
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
                      {/* 顶行：装订与世系标签 + 序号/发布切换/删除 */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-foreground">
                            <BookOpen
                              size={14}
                              className="text-primary"
                              aria-hidden="true"
                            />
                            {bindingLabel}
                          </span>
                          <span className="rounded border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {lineageLabel}
                          </span>
                          {isPublished && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              <Globe size={11} aria-hidden="true" />
                              已发布到小程序
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 text-[12px] text-muted-foreground">
                          <span className="tabular-nums">
                            谱例明细 {seq}/{MAX_EDITIONS_PER_BOOK}
                          </span>
                          <button
                            type="button"
                            disabled={cardBusy}
                            onClick={() =>
                              void handleTogglePublish(edition, seq)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isPublishingThis ? (
                              <Loader2
                                size={11}
                                className="animate-spin"
                                aria-hidden="true"
                              />
                            ) : isPublished ? (
                              <Unlink size={11} aria-hidden="true" />
                            ) : (
                              <Globe size={11} aria-hidden="true" />
                            )}
                            <span>
                              {isPublishingThis
                                ? publishingStage || '处理中…'
                                : isPublished
                                  ? '取消共享'
                                  : '设为共享'}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`删除第 ${seq} 版`}
                            title="删除该版本"
                            disabled={cardBusy}
                            onClick={() => setDeleteTarget({ edition, seq })}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {/* 中行：4 列核心指标 */}
                      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                        <div className="space-y-1">
                          <div className="text-[12px] text-muted-foreground">
                            尺寸规格
                          </div>
                          <div className="text-[13px] font-medium text-foreground">
                            {paperCmLabel}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[12px] text-muted-foreground">
                            页数
                          </div>
                          <div className="text-[14px] font-semibold text-foreground tabular-nums">
                            {edition.pageCount} P
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[12px] text-muted-foreground">
                            世系人数
                          </div>
                          <div className="text-[14px] font-semibold text-foreground tabular-nums">
                            {edition.memberCount} 人
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="text-[12px] text-muted-foreground">
                            总字数
                          </div>
                          <div className="text-[14px] font-semibold text-foreground tabular-nums">
                            {edition.wordCount} 字
                          </div>
                        </div>
                      </div>

                      {/* 底行：生成时间 + 三项交付动作 */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="text-[12px] text-muted-foreground tabular-nums">
                          生成时间：{formatEditionTimestamp(edition.createdAt)}
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <a
                            href={readerHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="relative inline-flex h-8 items-center gap-1.5 rounded-md border border-primary/50 bg-background px-3.5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/5"
                          >
                            <span className="absolute -top-2 -left-1 rounded bg-amber-600 px-1 py-0 text-[10px] leading-[15px] font-medium text-white">
                              推荐
                            </span>
                            <Eye size={13} aria-hidden="true" />
                            <span>在线预览</span>
                          </a>

                          <button
                            type="button"
                            disabled={cardBusy}
                            onClick={() =>
                              void handleDownloadProof(edition, seq)
                            }
                            className="relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-[12px] font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <span className="absolute -top-2 -left-1 rounded bg-emerald-600 px-1 py-0 text-[10px] leading-[15px] font-medium text-white">
                              免费
                            </span>
                            {isDownloadingThis ? (
                              <Loader2
                                size={13}
                                className="animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Download size={13} aria-hidden="true" />
                            )}
                            <span>
                              {isDownloadingThis
                                ? downloadingStage || '导出中…'
                                : '下载校对稿'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={cardBusy}
                            onClick={() => void handleExportPrint(edition, seq)}
                            className="relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3.5 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <span className="absolute -top-2 -right-1 rounded bg-amber-700 px-1 py-0 text-[10px] leading-[15px] font-medium text-white">
                              矢量
                            </span>
                            {isExportingThis ? (
                              <Loader2
                                size={13}
                                className="animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Printer size={13} aria-hidden="true" />
                            )}
                            <span>
                              {isExportingThis
                                ? exportingPrintStage || '生成中…'
                                : '生成高清印刷版'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      </div>

      <ConfirmDialog
        open={preflightConfirmOpen}
        title={
          preflightReport
            ? `发现 ${preflightReport.errorCount} 项印前严重问题`
            : '印前体检提醒'
        }
        description={
          preflightReport
            ? `${preflightReport.issues
                .filter((item) => item.severity === 'error')
                .slice(0, 3)
                .map((item, index) => `${index + 1}. ${item.title}`)
                .join('；')}${
                preflightReport.errorCount > 3
                  ? ` 等 ${preflightReport.errorCount} 项`
                  : ''
              }。建议先修复后再生成，避免印厂返工；如史料存疑也可继续生成。`
            : ''
        }
        confirmLabel={creatingDraft ? '正在生成…' : '忽略提醒，仍要生成'}
        pending={creatingDraft}
        onConfirm={() => {
          setPreflightConfirmOpen(false);
          void executeGenerateNow();
        }}
        onCancel={() => {
          setPreflightConfirmOpen(false);
          setPreflightExpandedOverride(true);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除谱书版本"
        description={
          deleteTarget
            ? `确定要删除「第 ${deleteTarget.seq} 版」吗？删除后无法恢复，但不会影响当前谱书内容。`
            : ''
        }
        confirmLabel={deleting ? '删除中…' : '确认删除'}
        pending={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
};
