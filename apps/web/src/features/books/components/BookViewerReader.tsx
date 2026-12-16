import React, { useEffect, useState } from 'react';
import type { BookEdition, BookRecord } from '../types';
import { BookPageViewer } from './BookPageViewer';
import { clampPageIndex } from './bookPageViewerUtils';

export interface BookViewerReaderProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
}

/**
 * 查看者（viewer）专属纯在线谱书阅读器：
 * 仅提供在线翻页、缩放与右侧页码缩略目录跳转，不暴露任何目录编排、版式修改、谱书版本管理或打印/导出入口。
 */
export const BookViewerReader: React.FC<BookViewerReaderProps> = ({
  book,
  edition,
  resolvedHall,
}) => {
  const [activePageIndex, setActivePageIndex] = useState(0);

  useEffect(() => {
    setActivePageIndex(0);
  }, [book.id]);

  const pages = edition.pages ?? [];
  const safePageIndex = clampPageIndex(activePageIndex, pages.length);

  return (
    <div
      data-testid="book-viewer-reader"
      className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden"
    >
      {/* 精简阅读顶栏：仅展示书名、卷次、堂号与总页数 */}
      <header className="h-12 px-4 border-b border-border bg-card flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-[15px] font-semibold text-foreground truncate">
            {book.bookName}
          </h1>
          {book.volumeNo && (
            <span className="text-[12px] font-medium px-2 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
              {book.volumeNo}
            </span>
          )}
          {resolvedHall && (
            <span className="text-[12px] text-muted-foreground hidden sm:inline truncate">
              {resolvedHall}
            </span>
          )}
          <span className="text-[12px] text-muted-foreground/80 tabular-nums hidden md:inline shrink-0">
            · 共 {pages.length} 页
          </span>
        </div>
        <span className="text-[12px] text-muted-foreground shrink-0">
          在线阅览
        </span>
      </header>

      {/* 主阅读区 + 右侧纯页码缩略目录 */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <BookPageViewer
          book={book}
          pages={pages}
          layout={edition.layoutSnapshot}
          resolvedHall={resolvedHall}
          activePageIndex={safePageIndex}
          onPageIndexChange={setActivePageIndex}
          resetKey={book.id}
        />

        {/* 右侧纯页码缩略列表（无模板页签） */}
        <aside className="hidden lg:flex w-[220px] shrink-0 flex-col border-l border-border bg-card select-none">
          <div className="h-10 px-3 border-b border-border flex items-center justify-between text-[12px] font-medium text-muted-foreground shrink-0">
            <span>页码导航</span>
            <span className="tabular-nums">{pages.length} 页</span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
            {pages.map((p, idx) => {
              const active = idx === safePageIndex;
              return (
                <button
                  key={p.pageNo}
                  type="button"
                  onClick={() => setActivePageIndex(idx)}
                  className={`yp-touch-target w-full text-left px-2.5 py-2 rounded-lg border text-[12px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? 'border-primary/50 bg-[var(--surface-active)] text-primary font-medium'
                      : 'border-border/70 bg-background/60 text-foreground hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      {p.title || `第 ${p.pageNo} 页`}
                    </span>
                    <span className="text-[12px] text-muted-foreground tabular-nums shrink-0">
                      P.{p.pageNo}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
