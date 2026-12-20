import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  BookOpen,
  Columns2,
  Download,
  Loader2,
  Square,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalShell } from '@/components/ui/modal';
import { PAPER_SIZE_SHORT_LABELS } from '../bookFormat';
import {
  downloadTypesetSlicePdf,
  type TypesetSliceResult,
} from '../domain/typesetSliceCompiler';
import type { BookRecord } from '../types';
import { BookPageViewer } from './BookPageViewer';

export interface TypesetSlicePreviewModalProps {
  open: boolean;
  slice: TypesetSliceResult | null;
  availableBooks?: readonly BookRecord[];
  selectedBookId?: string | null;
  onSelectBook?: (bookId: string) => void;
  onClose: () => void;
}

/**
 * 封面 / 谱文 / 谱系三端统一的轻量排印切片预览弹窗（ADR-0135）：
 * 复用 `BookPageViewer` / `CompiledPageRenderer` 舞台，顶栏提供「套用谱书版式」切换、
 * 单/对页切换与统一「下载 PDF」动作；纯内存即时产物，不持久化、不占 BookEdition 配额。
 */
export const TypesetSlicePreviewModal: React.FC<
  TypesetSlicePreviewModalProps
> = ({
  open,
  slice,
  availableBooks,
  selectedBookId,
  onSelectBook,
  onClose,
}) => {
  const [pageIndex, setPageIndex] = useState(0);
  const [spreadMode, setSpreadMode] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setPageIndex(0);
  }, [open, slice?.book.id, slice?.kind, slice?.title]);

  if (!open || !slice) return null;

  const canSwitchBook =
    Boolean(onSelectBook) &&
    Array.isArray(availableBooks) &&
    availableBooks.length > 0;

  const handleDownloadPdf = async () => {
    if (exporting || slice.pages.length === 0) return;
    setExporting(true);
    setExportProgress({ current: 0, total: slice.pages.length });
    try {
      const result = await downloadTypesetSlicePdf(slice, {
        mode: 'proof',
        onProgress: (current, total) => setExportProgress({ current, total }),
      });
      toast.success(`已导出 PDF（共 ${result.pageCount} 页）`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        toast.error(
          `PDF 导出失败：${err instanceof Error ? err.message : '未知错误'}`,
        );
      }
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel={`${slice.title} 排印预览`}
      className="w-[min(94vw,1180px)] h-[min(92vh,880px)] flex flex-col overflow-hidden p-0"
    >
      <header className="shrink-0 flex items-center justify-between gap-3 px-4 py-2.5 border-b border-border bg-card">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-primary shrink-0" />
          <h2 className="text-sm font-semibold text-foreground truncate">
            {slice.title}
          </h2>
          <span className="text-xs text-muted-foreground shrink-0">
            共 {slice.pages.length} 页
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canSwitchBook && (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="hidden sm:inline">套用谱书版式</span>
              <select
                aria-label="套用谱书版式"
                value={selectedBookId || slice.book.id}
                onChange={(e) => onSelectBook?.(e.target.value)}
                className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground max-w-[200px]"
              >
                {availableBooks.map((b) => {
                  const paperLabel =
                    PAPER_SIZE_SHORT_LABELS[b.layoutConfig.paperSize] ??
                    b.layoutConfig.paperSize;
                  return (
                    <option key={b.id} value={b.id}>
                      {b.bookName}（{paperLabel}）
                    </option>
                  );
                })}
              </select>
            </label>
          )}

          <div
            className="inline-flex items-center rounded-md border border-border bg-background p-0.5"
            role="group"
            aria-label="视图模式"
          >
            <button
              type="button"
              onClick={() => setSpreadMode(false)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                !spreadMode
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="单页视图"
            >
              <Square className="w-3.5 h-3.5" />
              单页
            </button>
            <button
              type="button"
              onClick={() => setSpreadMode(true)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs transition-colors ${
                spreadMode
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="双页对开视图"
            >
              <Columns2 className="w-3.5 h-3.5" />
              对页
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="default"
            onClick={handleDownloadPdf}
            disabled={exporting || slice.pages.length === 0}
            className="h-8 gap-1.5"
          >
            {exporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {exportProgress && exportProgress.total > 0
                  ? `导出中 ${exportProgress.current}/${exportProgress.total}`
                  : '导出中...'}
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                下载 PDF
              </>
            )}
          </Button>

          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={onClose}
            aria-label="关闭预览"
            className="h-8 w-8"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col bg-muted/30">
        <BookPageViewer
          book={slice.book}
          pages={slice.pages}
          layout={slice.book.layoutConfig}
          resolvedHall={slice.resolvedHall}
          activePageIndex={pageIndex}
          onPageIndexChange={setPageIndex}
          resetKey={`${slice.kind}-${slice.book.id}-${slice.pages.length}`}
          spreadMode={spreadMode}
          emptyMessage="当前切片暂无可预览页面，请检查内容或版式显示开关"
          className="flex-1 min-h-0"
        />
      </div>
    </ModalShell>
  );
};
