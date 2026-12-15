import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Columns2,
  List,
  Printer,
  Square,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LINEAGE_STYLE_LABELS } from '../bookFormat';
import type { BookEdition, BookRecord } from '../types';
import {
  BookPageViewer,
  clampPageIndex,
  resolveJumpPageIndex,
} from './BookPageViewer';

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

  const pages = useMemo(() => edition?.pages ?? [], [edition?.pages]);

  useEffect(() => {
    if (!open) return;
    setCurrentIndex(0);
  }, [open, edition?.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const tocItems = useMemo(() => {
    const tocPage = pages.find((p) => p.type === 'toc');
    return tocPage?.tocEntries || [];
  }, [pages]);

  if (!open || !edition) return null;

  const layout = edition.layoutSnapshot;
  const safeIndex = clampPageIndex(currentIndex, pages.length);

  const jumpToPageNumber = (pageNo: number) => {
    const idx = resolveJumpPageIndex(pages, pageNo, spreadMode);
    if (idx >= 0) {
      setCurrentIndex(idx);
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
            {tocItems.map((item, idx) => (
              <button
                key={`${item.title}-${idx}`}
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
    </div>,
    document.body,
  );
};
