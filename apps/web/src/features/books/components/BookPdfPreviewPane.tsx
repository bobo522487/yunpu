import React from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
} from '../bookFormat';
import type { BookEdition, BookRecord } from '../types';

export interface BookPdfPreviewPaneProps {
  book: BookRecord;
  edition: BookEdition | null;
  editionNumber?: number;
  pdfUrl: string | null;
  rendering: boolean;
  progress: { current: number; total: number } | null;
  error: string | null;
  printing: boolean;
  generatingEdition: boolean;
  atLimit: boolean;
  onRegeneratePdf: () => void;
  onDownloadPdf: () => void;
  onRequestPrint: () => void;
  onGenerateFirstEdition: () => void;
}

/**
 * 步骤 3「生成谱书」右侧嵌入式真实 PDF 阅读器（ADR-0110）。
 * 直接在页面内嵌入浏览器原生 PDF 阅读器，支持缩放、跳页、打印与真实 .pdf 下载。
 */
export const BookPdfPreviewPane: React.FC<BookPdfPreviewPaneProps> = ({
  book,
  edition,
  editionNumber,
  pdfUrl,
  rendering,
  progress,
  error,
  printing,
  generatingEdition,
  atLimit,
  onRegeneratePdf,
  onDownloadPdf,
  onRequestPrint,
  onGenerateFirstEdition,
}) => {
  if (!edition) {
    return (
      <div
        data-testid="book-pdf-empty-state"
        className="flex-1 min-h-[420px] flex flex-col items-center justify-center p-8 text-center bg-[var(--surface-subtle)]"
      >
        <div className="w-12 h-12 rounded-2xl border border-border bg-card flex items-center justify-center text-primary mb-4">
          <FileText size={22} />
        </div>
        <h3 className="text-[15px] font-semibold text-foreground">
          尚未生成谱书 PDF 文档
        </h3>
        <p className="text-[13px] text-muted-foreground max-w-md mt-1.5 leading-relaxed">
          点击下方按钮，系统将根据第一步「目录编排」与第二步「设置版式」的参数实时编译并生成可在线阅览与印刷下载的真实 PDF 谱书。
        </p>
        <Button
          type="button"
          size="sm"
          disabled={generatingEdition || atLimit}
          onClick={onGenerateFirstEdition}
          className="yp-touch-target mt-5 gap-1.5"
        >
          <Sparkles size={14} />
          <span>{generatingEdition ? '正在生成谱书…' : '立即生成谱书 PDF'}</span>
        </Button>
      </div>
    );
  }

  const finalized = edition.printStatus === 'finalized';
  const progressPct =
    progress && progress.total > 0
      ? Math.round((progress.current / progress.total) * 100)
      : 0;

  return (
    <div
      data-testid="book-pdf-preview-pane"
      className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#525659]"
    >
      {/* PDF 阅读器顶部工具栏 */}
      <div className="px-4 py-2.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <FileText size={15} className="text-primary shrink-0" />
          <span className="text-[13px] font-semibold text-foreground truncate">
            {book.bookName}
            {editionNumber ? ` · 谱书版本 #${editionNumber}` : ''}
          </span>
          <span className="text-[12px] text-muted-foreground tabular-nums">
            {BINDING_LABELS[edition.bindingStyle]} ·{' '}
            {LINEAGE_STYLE_LABELS[edition.lineageStyle]} ·{' '}
            {PAPER_SIZE_LABELS[edition.paperSize]} · 共 {edition.pageCount} 页
          </span>
          {finalized && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 size={12} />
              <span>已定稿</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRegeneratePdf}
            disabled={rendering}
            title="重新渲染 PDF"
            className="yp-touch-target h-8 gap-1 text-[12px]"
          >
            <RefreshCw size={13} className={rendering ? 'animate-spin' : ''} />
            <span className="hidden xl:inline">重新渲染</span>
          </Button>
          {pdfUrl && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              asChild
              className="yp-touch-target h-8 gap-1 text-[12px]"
            >
              <a href={pdfUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={13} />
                <span className="hidden sm:inline">新窗口打开</span>
              </a>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onDownloadPdf}
            disabled={rendering || !pdfUrl}
            data-testid="download-book-pdf-button"
            className="yp-touch-target h-8 gap-1 text-[12px]"
          >
            <Download size={13} />
            <span>下载 PDF</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onRequestPrint}
            disabled={rendering || printing}
            data-testid={`edition-print-button-${edition.id}`}
            className="yp-touch-target h-8 gap-1 text-[12px]"
          >
            <Printer size={13} />
            <span>
              {printing
                ? '正在生成高清 PDF…'
                : finalized
                  ? '下载高清印刷 PDF'
                  : '定稿并下载印刷 PDF'}
            </span>
          </Button>
        </div>
      </div>

      {/* PDF 视口 */}
      <div className="flex-1 min-h-0 relative flex flex-col">
        {rendering ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[var(--surface-subtle)] gap-3">
            <Loader2 size={26} className="animate-spin text-primary" />
            <div className="text-[13px] font-medium text-foreground">
              正在根据版式配置生成真实 PDF 文档…
            </div>
            {progress && progress.total > 0 && (
              <div className="w-64 space-y-1.5">
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="text-[12px] text-muted-foreground tabular-nums">
                  第 {progress.current} / {progress.total} 页（{progressPct}%）
                </div>
              </div>
            )}
          </div>
        ) : error ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[var(--surface-subtle)] gap-3">
            <p className="text-[13px] text-destructive font-medium">
              PDF 生成失败：{error}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRegeneratePdf}
              className="yp-touch-target gap-1.5"
            >
              <RefreshCw size={13} /> 重试生成 PDF
            </Button>
          </div>
        ) : pdfUrl ? (
          <iframe
            key={pdfUrl}
            src={`${pdfUrl}#view=FitH`}
            title={`${book.bookName} PDF 谱书阅读器`}
            data-testid="book-pdf-viewer-iframe"
            className="w-full h-full flex-1 border-0 bg-[#525659]"
          />
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-[13px] text-muted-foreground bg-[var(--surface-subtle)]">
            正在准备 PDF 预览…
          </div>
        )}
      </div>
    </div>
  );
};
