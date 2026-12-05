import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  List,
  Printer,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LINEAGE_STYLE_LABELS } from '../bookFormat';
import type { BookEdition, BookRecord, CompiledPage } from '../types';
import {
  CompiledPageRenderer,
  getBookFontStack,
} from './CompiledPageRenderer';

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
  const [zoom, setZoom] = useState(1);

  const pages = useMemo(() => edition?.pages ?? [], [edition?.pages]);

  useEffect(() => {
    if (!open) return;
    setCurrentIndex(0);
    setZoom(1);
  }, [open, edition?.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        setCurrentIndex((idx) =>
          Math.min(pages.length - 1, idx + (spreadMode ? 2 : 1)),
        );
      } else if (e.key === 'ArrowLeft') {
        setCurrentIndex((idx) => Math.max(0, idx - (spreadMode ? 2 : 1)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, pages.length, spreadMode, onClose]);

  const tocItems = useMemo(() => {
    const tocPage = pages.find((p) => p.type === 'toc');
    return tocPage?.tocEntries || [];
  }, [pages]);

  if (!open || !edition) return null;

  const layout = edition.layoutSnapshot;
  const visiblePages: CompiledPage[] = spreadMode
    ? pages.slice(currentIndex, currentIndex + 2)
    : pages.slice(currentIndex, currentIndex + 1);

  const jumpToPageNumber = (pageNo: number) => {
    const idx = pages.findIndex((p) => p.pageNo === pageNo);
    if (idx >= 0) {
      setCurrentIndex(spreadMode && idx % 2 === 1 ? idx - 1 : idx);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-background flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`${book.bookName} 电子谱书阅读器`}
    >
      {/* Top Reader Toolbar */}
      <header className="h-12 px-4 border-b border-border bg-card flex items-center justify-between gap-3 shrink-0 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            type="button"
            variant={showToc ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setShowToc((v) => !v)}
            className="h-8 gap-1.5 text-[12px]"
          >
            <List size={14} />
            <span className="hidden sm:inline">目录</span>
          </Button>
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={15} className="text-primary shrink-0" />
            <span className="text-[13px] font-semibold text-foreground truncate">
              {book.bookName}
            </span>
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
              {LINEAGE_STYLE_LABELS[layout.lineageStyle]}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant={!spreadMode ? 'secondary' : 'ghost'}
            size="icon"
            className="h-8 w-8"
            onClick={() => setSpreadMode(false)}
            title="单页阅读"
          >
            <Square size={14} />
          </Button>
          <Button
            type="button"
            variant={spreadMode ? 'secondary' : 'ghost'}
            size="icon"
            className="h-8 w-8"
            onClick={() => setSpreadMode(true)}
            title="双页展开"
          >
            <Columns2 size={14} />
          </Button>

          <div className="w-px h-4 bg-border mx-1" />

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.1).toFixed(2)))}
            title="缩小"
          >
            <ZoomOut size={14} />
          </Button>
          <span className="text-[12px] text-muted-foreground tabular-nums w-11 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(2)))}
            title="放大"
          >
            <ZoomIn size={14} />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="h-8 gap-1 text-[12px] ml-1"
          >
            <Printer size={13} />
            <span className="hidden sm:inline">打印当前页</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 ml-1"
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
                currentIndex === 0
                  ? 'bg-primary/10 text-primary font-semibold'
                  : 'hover:bg-muted text-foreground/85'
              }`}
            >
              <span>封面题签</span>
              <span className="text-[12px] text-muted-foreground font-mono tabular-nums">
                1
              </span>
            </button>
            {tocItems.map((item, idx) => (
              <button
                key={`${item.title}-${idx}`}
                type="button"
                onClick={() => jumpToPageNumber(item.pageNo)}
                className={`w-full text-left px-2.5 py-1.5 rounded-md text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  item.level === 2 ? 'pl-5' : 'font-medium'
                } ${
                  pages[currentIndex]?.pageNo === item.pageNo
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

        {/* Center Page Stage */}
        <div className="flex-1 min-w-0 overflow-auto bg-[var(--surface-subtle)] p-4 md:p-8 flex flex-col items-center justify-center relative">
          <div
            className="flex items-stretch justify-center gap-4 transition-transform origin-center"
            style={{
              transform: `scale(${zoom})`,
              fontFamily: getBookFontStack(layout.fontFamily),
            }}
          >
            {visiblePages.map((page) => (
              <article
                key={page.pageNo}
                className="w-[560px] min-h-[760px] bg-[#fffdf8] dark:bg-card text-[#1f1a14] dark:text-foreground rounded-sm border border-[#cfc8ba] dark:border-border shadow-xl p-6 flex flex-col overflow-hidden"
              >
                <CompiledPageRenderer
                  page={page}
                  book={book}
                  layout={layout}
                  resolvedHall={page.hallName || book.hallName}
                  onJumpToPage={jumpToPageNumber}
                />
              </article>
            ))}
          </div>

          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-card/95 border border-border rounded-full px-3 py-1.5 shadow-lg print:hidden">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={currentIndex <= 0}
              onClick={() =>
                setCurrentIndex((idx) =>
                  Math.max(0, idx - (spreadMode ? 2 : 1)),
                )
              }
              className="h-7 px-2 gap-1 text-[12px] rounded-full"
            >
              <ChevronLeft size={14} />
              <span>上一页</span>
            </Button>
            <span className="text-[12px] text-muted-foreground tabular-nums px-1">
              {currentIndex + 1} / {pages.length}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={currentIndex >= pages.length - (spreadMode ? 2 : 1)}
              onClick={() =>
                setCurrentIndex((idx) =>
                  Math.min(pages.length - 1, idx + (spreadMode ? 2 : 1)),
                )
              }
              className="h-7 px-2 gap-1 text-[12px] rounded-full"
            >
              <span>下一页</span>
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
