import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  resolvePageBanxinSide,
  type BookOpenDirection,
  type SpreadVisualSlots,
} from '../domain/bookFlipReaderModel';
import { isUnnumberedFrontBackPage } from '../domain/bookTypesettingEngine';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { CompiledPageRenderer } from './CompiledPageRenderer';

export interface BookFlipReaderSpreadViewProps {
  basePageWidth: number;
  basePageHeight: number;
  scale: number;
  pages: CompiledPage[];
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  openDirection: BookOpenDirection;
  slots: SpreadVisualSlots;
  flipTransformStyle: React.CSSProperties;
  canGoLeft: boolean;
  canGoRight: boolean;
  leftDelta: -1 | 1;
  rightDelta: -1 | 1;
  onGoSide: (side: 'left' | 'right') => void;
  onJumpToPageIndex: (pageIndex: number) => void;
}

export const BookFlipReaderSpreadView: React.FC<BookFlipReaderSpreadViewProps> = ({
  basePageWidth,
  basePageHeight,
  scale,
  pages,
  book,
  layout,
  resolvedHall,
  openDirection,
  slots,
  flipTransformStyle,
  canGoLeft,
  canGoRight,
  leftDelta,
  rightDelta,
  onGoSide,
  onJumpToPageIndex,
}) => {
  const renderScaledPage = (
    pageIndex: number | null,
    shadowSide?: 'left' | 'right',
  ) => {
    // 物理纸书素白衬页（封二 / 封三）
    if (pageIndex === null) {
      return (
        <div
          aria-label="衬页"
          className="relative shrink-0 overflow-hidden bg-[#f6f1e6] text-[#8c7b6b]"
          style={{
            width: `${Math.round(basePageWidth * scale)}px`,
            height: `${Math.round(basePageHeight * scale)}px`,
          }}
        >
          {shadowSide === 'left' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-7"
              style={{
                background:
                  'linear-gradient(to left, rgba(20,16,12,0.18), rgba(20,16,12,0.04) 55%, transparent)',
              }}
            />
          )}
          {shadowSide === 'right' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-7"
              style={{
                background:
                  'linear-gradient(to right, rgba(20,16,12,0.18), rgba(20,16,12,0.04) 55%, transparent)',
              }}
            />
          )}
        </div>
      );
    }

    const page = pages[pageIndex];
    if (!page) return null;
    const isFront =
      page.type === 'cover' ||
      page.type === 'title_page' ||
      page.type === 'copyright' ||
      page.type === 'back_cover';

    return (
      <div
        className="relative shrink-0 overflow-hidden bg-white text-[#1c1917]"
        style={{
          width: `${Math.round(basePageWidth * scale)}px`,
          height: `${Math.round(basePageHeight * scale)}px`,
        }}
      >
        <div
          style={{
            width: `${basePageWidth}px`,
            height: `${basePageHeight}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
          className="h-full min-h-0 flex flex-col overflow-hidden"
        >
          <CompiledPageRenderer
            page={page}
            book={book}
            layout={layout}
            allPages={pages}
            resolvedHall={resolvedHall}
            banxinSide={
              shadowSide ??
              resolvePageBanxinSide(pageIndex, pages.length, openDirection)
            }
            onJumpToPage={(pageNo) => {
              const interiorIdx = pages.findIndex(
                (item) =>
                  !isUnnumberedFrontBackPage(item.type) &&
                  item.pageNo === pageNo,
              );
              const targetIdx =
                interiorIdx >= 0
                  ? interiorIdx
                  : pages.findIndex((item) => item.pageNo === pageNo);
              if (targetIdx >= 0) onJumpToPageIndex(targetIdx);
            }}
          />
        </div>
        {/* 中缝书脊阴影，营造纸质对开装订层次 */}
        {shadowSide === 'left' && !isFront && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-7"
            style={{
              background:
                'linear-gradient(to left, rgba(20,16,12,0.18), rgba(20,16,12,0.04) 55%, transparent)',
            }}
          />
        )}
        {shadowSide === 'right' && !isFront && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-7"
            style={{
              background:
                'linear-gradient(to right, rgba(20,16,12,0.18), rgba(20,16,12,0.04) 55%, transparent)',
            }}
          />
        )}
      </div>
    );
  };

  return (
    <>
      {/* Left Page-Turn Arrow */}
      <button
        type="button"
        onClick={() => onGoSide('left')}
        disabled={!canGoLeft}
        data-testid="flip-reader-left-arrow"
        title={leftDelta > 0 ? '下一页（向左翻）' : '上一页'}
        aria-label={leftDelta > 0 ? '下一页' : '上一页'}
        className="fixed md:absolute left-3 md:left-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 rounded-full bg-stone-900/80 border border-stone-700/80 text-stone-200 flex items-center justify-center shadow-lg hover:bg-stone-800 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-all cursor-pointer"
      >
        <ChevronLeft size={22} />
      </button>

      {/* Book Spread Container with 3D Flip Transition */}
      <div
        data-testid="flip-reader-spread"
        className="relative flex items-stretch shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-stone-700/60 transition-[transform,opacity] duration-250 ease-out motion-reduce:transition-none"
        style={flipTransformStyle}
      >
        {slots.singleIndex !== undefined ? (
          renderScaledPage(slots.singleIndex)
        ) : (
          <>
            {slots.leftIndex !== undefined &&
              renderScaledPage(slots.leftIndex, 'left')}
            {/* 中缝脊线 */}
            <div
              aria-hidden="true"
              className="w-[1px] bg-stone-400/50 shrink-0"
            />
            {slots.rightIndex !== undefined &&
              renderScaledPage(slots.rightIndex, 'right')}
          </>
        )}

        {/* Clickable Left/Right Outer Edge Hotspots for Natural Book Turning */}
        {canGoLeft && (
          <button
            type="button"
            onClick={() => onGoSide('left')}
            aria-label={leftDelta > 0 ? '点击左侧翻至下一页' : '点击左侧翻至上一页'}
            className="absolute inset-y-0 left-0 w-10 bg-transparent hover:bg-black/5 cursor-pointer"
          />
        )}
        {canGoRight && (
          <button
            type="button"
            onClick={() => onGoSide('right')}
            aria-label={rightDelta > 0 ? '点击右侧翻至下一页' : '点击右侧翻至上一页'}
            className="absolute inset-y-0 right-0 w-10 bg-transparent hover:bg-black/5 cursor-pointer"
          />
        )}
      </div>

      {/* Right Page-Turn Arrow */}
      <button
        type="button"
        onClick={() => onGoSide('right')}
        disabled={!canGoRight}
        data-testid="flip-reader-right-arrow"
        title={rightDelta > 0 ? '下一页（向右翻）' : '上一页'}
        aria-label={rightDelta > 0 ? '下一页' : '上一页'}
        className="fixed md:absolute right-3 md:right-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 rounded-full bg-stone-900/80 border border-stone-700/80 text-stone-200 flex items-center justify-center shadow-lg hover:bg-stone-800 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-all cursor-pointer"
      >
        <ChevronRight size={22} />
      </button>
    </>
  );
};
