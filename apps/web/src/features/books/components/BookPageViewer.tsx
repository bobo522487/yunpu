import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatBanxinText } from '../bookFormat';
import {
  resolveDirectionStep,
  resolvePageBanxinSide,
  resolveSpreadVisualSlots,
} from '../domain/bookFlipReaderModel';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import {
  CompiledPageRenderer,
  getBookFontStack,
} from './CompiledPageRenderer';

import {
  BOOK_VIEWER_MAX_ZOOM_PCT,
  BOOK_VIEWER_MIN_ZOOM_PCT,
  BOOK_VIEWER_ZOOM_STEP_PCT,
  clampPageIndex,
  clampZoomPct,
  computeStageWidthPx,
  getEndPageIndex,
  resolveJumpPageIndex,
  stepPageIndex,
} from './bookPageViewerUtils';

export interface BookPageViewerProps {
  book: BookRecord;
  pages: CompiledPage[];
  layout: BookLayoutConfig;
  resolvedHall: string;
  activePageIndex?: number;
  onPageIndexChange?: (index: number) => void;
  resetKey?: string;
  spreadMode?: boolean;
  keyboardNavigation?: boolean;
  emptyMessage?: string;
  className?: string;
}

/**
 * 统一谱书页面阅读器深核：
 * 承接 560px 基准页宽 + CSS zoom（50%–160%）、键盘导航（ArrowLeft / ArrowRight / Home / End）、
 * 页码边界夹紧、目录页跳转、底部版心状态栏与 CompiledPageRenderer 渲染舞台。
 */
export const BookPageViewer: React.FC<BookPageViewerProps> = ({
  book,
  pages,
  layout,
  resolvedHall,
  activePageIndex,
  onPageIndexChange,
  resetKey,
  spreadMode = false,
  keyboardNavigation = true,
  emptyMessage = '当前谱书暂无可阅览页面',
  className = '',
}) => {
  const [internalPageIndex, setInternalPageIndex] = useState(0);
  const [zoomPct, setZoomPct] = useState(100);

  const isControlled = activePageIndex !== undefined;
  const rawPageIndex = isControlled ? activePageIndex : internalPageIndex;
  const safePageIndex = clampPageIndex(rawPageIndex, pages.length);

  const commitPageIndex = useCallback(
    (nextIndex: number) => {
      const clamped = clampPageIndex(nextIndex, pages.length);
      if (!isControlled) {
        setInternalPageIndex(clamped);
      }
      onPageIndexChange?.(clamped);
    },
    [isControlled, onPageIndexChange, pages.length],
  );

  useEffect(() => {
    if (resetKey === undefined) return;
    if (!isControlled) {
      setInternalPageIndex(0);
    }
    setZoomPct(100);
  }, [resetKey, isControlled]);

  const openDirection = resolveBookLayoutOptions(layout).openDirection;
  const leftDelta = resolveDirectionStep('left', openDirection);
  const rightDelta = resolveDirectionStep('right', openDirection);

  useEffect(() => {
    if (!keyboardNavigation) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        commitPageIndex(
          stepPageIndex(safePageIndex, leftDelta, pages.length, spreadMode),
        );
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        commitPageIndex(
          stepPageIndex(safePageIndex, rightDelta, pages.length, spreadMode),
        );
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        commitPageIndex(
          stepPageIndex(safePageIndex, -1, pages.length, spreadMode),
        );
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        commitPageIndex(
          stepPageIndex(safePageIndex, 1, pages.length, spreadMode),
        );
      } else if (e.key === 'Home') {
        e.preventDefault();
        commitPageIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        commitPageIndex(getEndPageIndex(pages.length, spreadMode));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    keyboardNavigation,
    safePageIndex,
    leftDelta,
    rightDelta,
    pages.length,
    spreadMode,
    commitPageIndex,
  ]);

  const visiblePages: CompiledPage[] = spreadMode
    ? pages.slice(safePageIndex, safePageIndex + 2)
    : pages.slice(safePageIndex, safePageIndex + 1);
  const orderedPages: Array<{
    page: CompiledPage;
    pageIndex: number;
    slotSide?: 'left' | 'right';
  }> = (() => {
    if (spreadMode && visiblePages.length === 2) {
      const slots = resolveSpreadVisualSlots(
        { indices: [safePageIndex, safePageIndex + 1] },
        openDirection,
      );
      const result: Array<{
        page: CompiledPage;
        pageIndex: number;
        slotSide: 'left' | 'right';
      }> = [];
      if (typeof slots.leftIndex === 'number' && pages[slots.leftIndex]) {
        result.push({
          page: pages[slots.leftIndex],
          pageIndex: slots.leftIndex,
          slotSide: 'left',
        });
      }
      if (typeof slots.rightIndex === 'number' && pages[slots.rightIndex]) {
        result.push({
          page: pages[slots.rightIndex],
          pageIndex: slots.rightIndex,
          slotSide: 'right',
        });
      }
      return result;
    }
    return visiblePages.map((page, offset) => ({
      page,
      pageIndex: safePageIndex + offset,
    }));
  })();
  const currentPage: CompiledPage | null = visiblePages[0] ?? null;

  const resolvedBookTitle = book.headerName || book.bookName;
  const resolvedVolume = (book.volumeNo ?? '').trim();
  const currentBanxinText = formatBanxinText({
    bookName: resolvedBookTitle,
    volumeNo: resolvedVolume,
    pageNo: currentPage?.pageNo ?? 1,
    hallName: resolvedHall,
    showHeaderName: layout.showHeaderName,
    showHallName: layout.showHallName,
    pageNumberStyle: layout.pageNumberStyle,
  });

  const handleJumpToPage = useCallback(
    (pageNo: number) => {
      const targetIdx = resolveJumpPageIndex(pages, pageNo, spreadMode);
      if (targetIdx >= 0) {
        commitPageIndex(targetIdx);
      }
    },
    [pages, spreadMode, commitPageIndex],
  );

  const safeZoomPct = clampZoomPct(zoomPct);
  const canGoPrev = safePageIndex > 0;
  const canGoNext = safePageIndex < getEndPageIndex(pages.length, spreadMode);
  const canGoLeft = leftDelta > 0 ? canGoNext : canGoPrev;
  const canGoRight = rightDelta > 0 ? canGoNext : canGoPrev;

  const pageRangeLabel =
    pages.length === 0
      ? '0'
      : visiblePages.length > 1
        ? `${safePageIndex + 1}–${safePageIndex + visiblePages.length}`
        : `${safePageIndex + 1}`;

  return (
    <main
      data-testid="book-page-viewer"
      className={`flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden ${className}`}
    >
      <div className="flex-1 min-h-0 relative overflow-auto p-6 flex items-start justify-center">
        <button
          type="button"
          disabled={!canGoLeft}
          onClick={() =>
            commitPageIndex(
              stepPageIndex(safePageIndex, leftDelta, pages.length, spreadMode),
            )
          }
          title={leftDelta > 0 ? '下一页 (←)' : '上一页 (←)'}
          aria-label={leftDelta > 0 ? '下一页' : '上一页'}
          className="sticky top-1/2 -translate-y-1/2 left-2 mr-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm hover:border-primary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer shrink-0 z-10 print:hidden"
        >
          <ChevronLeft size={18} />
        </button>

        {orderedPages.length > 0 ? (
          <div
            style={{
              width: `${computeStageWidthPx(safeZoomPct, orderedPages.length)}px`,
              fontFamily: getBookFontStack(layout.fontFamily),
            }}
            className="shrink-0 transition-[width] duration-150"
          >
            <div
              style={
                safeZoomPct !== 100
                  ? { zoom: safeZoomPct / 100 }
                  : undefined
              }
              className={
                orderedPages.length > 1 ? 'flex items-stretch gap-4' : ''
              }
            >
              {orderedPages.map(({ page, pageIndex, slotSide }) => (
                <article
                  key={`${pageIndex}-${page.pageNo}`}
                  data-spread-slot={slotSide}
                  className="w-[560px] min-h-[790px] bg-[#fffdf8] dark:bg-card text-[#1f1a14] dark:text-foreground border border-[#cfc8ba] dark:border-border shadow-[0_8px_30px_-8px_rgba(0,0,0,0.12)] p-7 flex flex-col box-border shrink-0"
                >
                  <CompiledPageRenderer
                    page={page}
                    book={book}
                    layout={layout}
                    allPages={pages}
                    resolvedHall={page.hallName || resolvedHall}
                    banxinSide={
                      slotSide ??
                      resolvePageBanxinSide(
                        pageIndex,
                        pages.length,
                        openDirection,
                        pages,
                      )
                    }
                    onJumpToPage={handleJumpToPage}
                  />
                </article>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-16 text-[13px] text-muted-foreground">
            {emptyMessage}
          </div>
        )}

        <button
          type="button"
          disabled={!canGoRight}
          onClick={() =>
            commitPageIndex(
              stepPageIndex(safePageIndex, rightDelta, pages.length, spreadMode),
            )
          }
          title={rightDelta > 0 ? '下一页 (→)' : '上一页 (→)'}
          aria-label={rightDelta > 0 ? '下一页' : '上一页'}
          className="sticky top-1/2 -translate-y-1/2 right-2 ml-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm hover:border-primary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer shrink-0 z-10 print:hidden"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="h-9 px-4 border-t border-border bg-background flex items-center justify-between gap-3 text-[12px] text-muted-foreground shrink-0 select-none print:hidden">
        <span className="tabular-nums truncate">
          第 {pageRangeLabel} / {pages.length} 页 · 版心：{currentBanxinText}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px]">缩放</span>
          <input
            type="range"
            min={BOOK_VIEWER_MIN_ZOOM_PCT}
            max={BOOK_VIEWER_MAX_ZOOM_PCT}
            step={BOOK_VIEWER_ZOOM_STEP_PCT}
            value={safeZoomPct}
            aria-label="缩放比例"
            onChange={(e) => setZoomPct(clampZoomPct(Number(e.target.value)))}
            className="w-24 h-1.5 accent-primary cursor-pointer"
          />
          <span className="w-10 text-center tabular-nums font-medium text-foreground">
            {safeZoomPct}%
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
  );
};
