import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatBanxinText } from '../bookFormat';
import type { BookEdition, BookRecord, CompiledPage } from '../types';
import {
  CompiledPageRenderer,
  getBookFontStack,
} from './CompiledPageRenderer';

export interface BookViewerReaderProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
}

/**
 * 查看者（viewer）专属纯在线谱书阅读器：
 * 仅提供在线翻页、缩放与右侧页码缩略目录跳转，不暴露任何目录编排、版式修改、发行版本管理或打印/导出入口。
 */
export const BookViewerReader: React.FC<BookViewerReaderProps> = ({
  book,
  edition,
  resolvedHall,
}) => {
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [zoomPct, setZoomPct] = useState(100);


  const pages = edition.pages ?? [];
  const safePageIndex = Math.min(
    Math.max(0, activePageIndex),
    Math.max(0, pages.length - 1),
  );
  const currentPage: CompiledPage | null = pages[safePageIndex] ?? null;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        setActivePageIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight') {
        setActivePageIndex((i) => Math.min(Math.max(0, pages.length - 1), i + 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pages.length]);

  const layout = book.layoutConfig;
  const resolvedBookTitle = book.headerName || book.bookName;
  const resolvedVolume = book.volumeNo || '卷一';

  const currentBanxinText = formatBanxinText({
    bookName: resolvedBookTitle,
    volumeNo: resolvedVolume,
    pageNo: currentPage?.pageNo ?? 1,
    hallName: resolvedHall,
    showHeaderName: layout.showHeaderName,
    showHallName: layout.showHallName,
    pageNumberStyle: layout.pageNumberStyle,
  });

  const handleJumpToPage = (pageNo: number) => {
    const idx = pages.findIndex((p) => p.pageNo === pageNo);
    if (idx >= 0) setActivePageIndex(idx);
  };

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
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
              {book.volumeNo}
            </span>
          )}
          {resolvedHall && (
            <span className="text-[12px] text-muted-foreground hidden sm:inline truncate">
              {resolvedHall}
            </span>
          )}
          <span className="text-[11px] text-muted-foreground/80 tabular-nums hidden md:inline shrink-0">
            · 共 {pages.length} 页
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground shrink-0">
          在线阅览
        </span>
      </header>

      {/* 主阅读区 + 右侧纯页码缩略目录 */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
          <div className="flex-1 min-h-0 relative overflow-auto p-6 flex items-start justify-center">
            <button
              type="button"
              disabled={safePageIndex <= 0}
              onClick={() => setActivePageIndex((i) => Math.max(0, i - 1))}
              title="上一页"
              aria-label="上一页"
              className="sticky top-1/2 -translate-y-1/2 left-2 mr-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm hover:border-primary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer shrink-0 z-10"
            >
              <ChevronLeft size={18} />
            </button>

            {currentPage ? (
              <div
                style={{
                  width: `${Math.round((560 * zoomPct) / 100)}px`,
                  fontFamily: getBookFontStack(layout.fontFamily),
                }}
                className="shrink-0 transition-[width] duration-150"
              >
                <article
                  style={zoomPct !== 100 ? { zoom: zoomPct / 100 } : undefined}
                  className="w-[560px] min-h-[790px] bg-[#fffdf8] dark:bg-card text-[#1f1a14] dark:text-foreground border border-[#cfc8ba] dark:border-border shadow-[0_8px_30px_-8px_rgba(0,0,0,0.12)] p-7 flex flex-col box-border"
                >
                  <CompiledPageRenderer
                    page={currentPage}
                    book={book}
                    layout={layout}
                    resolvedHall={resolvedHall}
                    onJumpToPage={handleJumpToPage}
                  />
                </article>
              </div>
            ) : (
              <div className="py-16 text-[13px] text-muted-foreground">
                当前谱书暂无可阅览页面
              </div>
            )}

            <button
              type="button"
              disabled={safePageIndex >= pages.length - 1}
              onClick={() =>
                setActivePageIndex((i) => Math.min(pages.length - 1, i + 1))
              }
              title="下一页"
              aria-label="下一页"
              className="sticky top-1/2 -translate-y-1/2 right-2 ml-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm hover:border-primary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer shrink-0 z-10"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="h-9 px-4 border-t border-border bg-background flex items-center justify-between gap-3 text-[12px] text-muted-foreground shrink-0 select-none">
            <span className="tabular-nums">
              第 {pages.length > 0 ? safePageIndex + 1 : 0} / {pages.length} 页 · 版心：{currentBanxinText}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px]">缩放</span>
              <input
                type="range"
                min={60}
                max={140}
                step={5}
                value={zoomPct}
                aria-label="缩放比例"
                onChange={(e) => setZoomPct(Number(e.target.value))}
                className="w-24 h-1.5 accent-primary cursor-pointer"
              />
              <span className="w-10 text-center tabular-nums font-medium text-foreground">
                {zoomPct}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPct(100)}
                className="px-2 py-0.5 rounded border border-border hover:border-primary hover:text-primary text-[11px] cursor-pointer"
              >
                重置
              </button>
              <button
                type="button"
                onClick={() => setZoomPct(90)}
                className="px-2 py-0.5 rounded border border-border hover:border-primary hover:text-primary text-[11px] cursor-pointer"
              >
                适应宽度
              </button>
            </div>
          </div>
        </main>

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
                  className={`w-full text-left px-2.5 py-2 rounded-lg border text-[12px] transition-colors cursor-pointer ${
                    active
                      ? 'border-primary/50 bg-[var(--surface-active)] text-primary font-medium'
                      : 'border-border/70 bg-background/60 text-foreground hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{p.title || `第 ${p.pageNo} 页`}</span>
                    <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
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
