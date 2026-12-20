import { extractBookToc } from '@yunpu/genealogy-core';
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  BookOpen,
  Columns2,
  Download,
  List,
  Loader2,
  Square,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalShell } from '@/components/ui/modal';
import { LINEAGE_STYLE_LABELS } from '../bookFormat';
import { generateBookPdfBlob } from '../domain/bookPdfGenerator';
import type { BookEdition, BookRecord } from '../types';
import { BookPageViewer } from './BookPageViewer';
import { clampPageIndex, resolveJumpPageIndex } from './bookPageViewerUtils';

interface BookReaderModalProps {
  open: boolean;
  book: BookRecord;
  edition: BookEdition | null;
  onClose: () => void;
}

export const BookReaderModal: React.FC<BookReaderModalProps> = ({
  open,
  book,
  edition,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [spreadMode, setSpreadMode] = useState(false);
  const [showToc, setShowToc] = useState(true);
  const [pdfExporting, setPdfExporting] = useState(false);

  const pages = useMemo(() => edition?.pages ?? [], [edition?.pages]);

  useEffect(() => {
    if (!open) return;
    setCurrentIndex(0);
  }, [open, edition?.id]);

  const tocItems = useMemo(
    () => extractBookToc(pages).filter((item) => item.pageIndex !== 0),
    [pages],
  );

  const layout = edition?.layoutSnapshot ?? book.layoutConfig;
  const safeIndex = clampPageIndex(currentIndex, pages.length);

  const jumpToPageNumber = (pageNo: number) => {
    const idx = resolveJumpPageIndex(pages, pageNo, spreadMode);
    if (idx >= 0) {
      setCurrentIndex(idx);
    }
  };

  return (
    <ModalShell
      open={open && Boolean(edition)}
      onClose={onClose}
      fullScreen
      ariaLabel={`${book.bookName} 电子谱书阅读器`}
    >
      {edition ? (
        <>
      {/* Top Reader Toolbar */}
      <header className="h-12 px-4 border-b border-border bg-card flex items-center justify-between gap-3 shrink-0 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            type="button"
            variant={showToc ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setShowToc((v) => !v)}
            aria-label={showToc ? '收起目录' : '展开目录'}
            aria-expanded={showToc}
            className="yp-touch-target h-8 gap-1.5 text-[12px]"
          >
            <List size={14} />
            <span className="hidden sm:inline">目录</span>
          </Button>
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={15} className="text-primary shrink-0" />
            <span className="text-[13px] font-semibold text-foreground truncate">
              {book.bookName}
            </span>
            <span className="text-[12px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
              {LINEAGE_STYLE_LABELS[layout.lineageStyle]}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant={!spreadMode ? 'secondary' : 'ghost'}
            size="icon"
            className="yp-touch-target h-8 w-8"
            onClick={() => setSpreadMode(false)}
            title="单页阅读"
            aria-label="单页阅读"
            aria-pressed={!spreadMode}
          >
            <Square size={14} />
          </Button>
          <Button
            type="button"
            variant={spreadMode ? 'secondary' : 'ghost'}
            size="icon"
            className="yp-touch-target h-8 w-8"
            onClick={() => setSpreadMode(true)}
            title="双页展开"
            aria-label="双页展开"
            aria-pressed={spreadMode}
          >
            <Columns2 size={14} />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pdfExporting || !edition || pages.length === 0}
            onClick={async () => {
              if (pdfExporting || !edition || pages.length === 0) return;
              setPdfExporting(true);
              try {
                const res = await generateBookPdfBlob(book, edition, {
                  mode: 'print',
                  resolvedHall: book.hallName,
                });
                const url = URL.createObjectURL(res.blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${book.bookName || '谱书'}${book.volumeNo ? `-${book.volumeNo}` : ''}.pdf`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                toast.success(`已导出谱书 PDF（共 ${res.pageCount} 页）`);
              } catch (err) {
                if ((err as Error)?.name !== 'AbortError') {
                  toast.error(
                    `PDF 导出失败：${err instanceof Error ? err.message : '未知错误'}`,
                  );
                }
              } finally {
                setPdfExporting(false);
              }
            }}
            className="yp-touch-target h-8 gap-1 text-[12px] ml-1"
          >
            {pdfExporting ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Download size={13} />
            )}
            <span className="hidden sm:inline">
              {pdfExporting ? '导出中…' : '下载 PDF'}
            </span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="yp-touch-target h-8 w-8 ml-1"
            onClick={onClose}
            aria-label="关闭阅读器"
          >
            <X size={16} />
          </Button>
        </div>
      </header>

      {/* Main Reader Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {showToc && (
          <aside className="w-64 border-r border-border bg-card overflow-y-auto p-3 space-y-1 shrink-0 print:hidden">
            <div className="px-2 py-1.5 text-[12px] font-semibold text-muted-foreground">
              全书目录跳转
            </div>
            <button
              type="button"
              onClick={() => setCurrentIndex(0)}
              className={`w-full text-left px-2.5 py-1.5 rounded-md text-[12px] flex items-center justify-between transition-colors cursor-pointer ${
                safeIndex === 0
                  ? 'bg-primary/10 text-primary font-semibold'
                  : 'hover:bg-muted text-foreground/85'
              }`}
            >
              <span>封面题签</span>
              <span className="text-[12px] text-muted-foreground font-mono tabular-nums">
                1
              </span>
            </button>
            {tocItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => jumpToPageNumber(item.pageNo)}
                className={`w-full text-left px-2.5 py-1.5 rounded-md text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  item.level === 2 ? 'pl-5' : 'font-medium'
                } ${
                  pages[safeIndex]?.pageNo === item.pageNo
                    ? 'bg-primary/10 text-primary font-semibold'
                    : 'hover:bg-muted text-foreground/85'
                }`}
              >
                <span className="truncate">{item.title}</span>
                <span className="text-[12px] text-muted-foreground font-mono tabular-nums shrink-0">
                  {item.pageNo}
                </span>
              </button>
            ))}
          </aside>
        )}

        <BookPageViewer
          book={book}
          pages={pages}
          layout={layout}
          resolvedHall={book.hallName}
          activePageIndex={safeIndex}
          onPageIndexChange={setCurrentIndex}
          resetKey={edition.id}
          spreadMode={spreadMode}
          keyboardNavigation={open}
        />
      </div>
        </>
      ) : null}
    </ModalShell>
  );
};
