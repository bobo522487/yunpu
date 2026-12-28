import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  resolvePageBanxinSide,
  resolveSingleBookPageReservedSide,
  type BookOpenDirection,
  type SpreadVisualSlots,
} from '../domain/bookFlipReaderModel';
import { isUnnumberedBookPage } from '../domain/bookTypesettingEngine';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { BookCanvasDesignOverlay } from './BookCanvasDesignOverlay';
import { CompiledPageRenderer } from './CompiledPageRenderer';

export interface BookFlipReaderSpreadViewProps {
  basePageWidth: number;
  basePageHeight: number;
  scale: number;
  rotationDeg?: number;
  showProofWatermark?: boolean;
  pages: CompiledPage[];
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall: string;
  openDirection: BookOpenDirection;
  slots: SpreadVisualSlots;
  spreadMode?: boolean;
  isCover?: boolean;
  isBackCover?: boolean;
  flipTransformStyle: React.CSSProperties;
  /** 仅在翻页动画期间挂载 3D 变换过渡，空闲态保持平面合成层避免分数倍缩放下封面重影 */
  isFlipping?: boolean;
  /** 翻页进入方向（控制关键帧翻转与高光扫过方向） */
  flipEnterSide?: 'left' | 'right' | null;
  /** 每次切页递增/变化，用于可靠重新触发 CSS 关键帧 */
  flipAnimKey?: number;
  canGoLeft: boolean;
  canGoRight: boolean;
  leftDelta: -1 | 1;
  rightDelta: -1 | 1;
  onGoSide: (side: 'left' | 'right') => void;
  onJumpToPageIndex: (pageIndex: number) => void;
  /** 是否开启编辑态画布组件点选与就地编辑覆层（ADR-0201） */
  designMode?: boolean;
  canWrite?: boolean;
  selectedComponentId?: string | null;
  onSelectComponent?: (componentId: string | null) => void;
  onCommitComponentText?: (componentId: string, nextValue: string) => void;
  onHideComponent?: (componentId: string) => void;
  onResetComponentStyle?: (componentId: string) => void;
  onUpdateComponentBox?: (
    componentId: string,
    boxPatch: { x?: number; y?: number; width?: number; height?: number },
  ) => void;
  onReorderCanvasWidgets?: (
    nodeId: string,
    activeWidgetId: string,
    overWidgetId: string,
  ) => void;
  onCopyCanvasWidget?: (widgetId: string) => void;
}

export const BookFlipReaderSpreadView: React.FC<
  BookFlipReaderSpreadViewProps
> = ({
  basePageWidth,
  basePageHeight,
  scale,
  rotationDeg = 0,
  showProofWatermark = false,
  pages,
  book,
  layout,
  resolvedHall,
  openDirection,
  slots,
  spreadMode = false,
  isCover = false,
  isBackCover = false,
  flipTransformStyle,
  isFlipping = false,
  flipEnterSide = null,
  flipAnimKey = 0,
  canGoLeft,
  canGoRight,
  leftDelta,
  rightDelta,
  onGoSide,
  onJumpToPageIndex,
  designMode = false,
  canWrite = false,
  selectedComponentId = null,
  onSelectComponent,
  onCommitComponentText,
  onHideComponent,
  onResetComponentStyle,
  onUpdateComponentBox,
  onReorderCanvasWidgets,
  onCopyCanvasWidget,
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
          className="relative shrink-0 overflow-hidden bg-white text-[#8c7b6b]"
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
                  'linear-gradient(to left, rgba(20,16,12,0.14), rgba(20,16,12,0.03) 55%, transparent)',
              }}
            />
          )}
          {shadowSide === 'right' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-7"
              style={{
                background:
                  'linear-gradient(to right, rgba(20,16,12,0.14), rgba(20,16,12,0.03) 55%, transparent)',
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
        <BookCanvasDesignOverlay
          enabled={designMode && Boolean(onSelectComponent)}
          canWrite={canWrite}
          book={book}
          layout={layout}
          resolvedHall={resolvedHall}
          selectedComponentId={selectedComponentId}
          onSelectComponent={onSelectComponent ?? (() => undefined)}
          onCommitText={onCommitComponentText}
          onHideComponent={onHideComponent}
          scale={scale}
          onResetStyle={onResetComponentStyle}
          onUpdateComponentBox={onUpdateComponentBox}
          onReorderCanvasWidgets={onReorderCanvasWidgets}
          onCopyCanvasWidget={onCopyCanvasWidget}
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
              highlightedField={designMode ? selectedComponentId : null}
              banxinSide={
                shadowSide ??
                resolvePageBanxinSide(pageIndex, pages.length, openDirection, pages)
              }
              onJumpToPage={(pageNo) => {
                const interiorIdx = pages.findIndex(
                  (item) =>
                    !isUnnumberedBookPage(item) &&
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
        </BookCanvasDesignOverlay>

        {/* 中缝书脊阴影，营造纸质对开装订层次 */}
        {shadowSide === 'left' && !isFront && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-7"
            style={{
              background:
                'linear-gradient(to left, rgba(20,16,12,0.14), rgba(20,16,12,0.03) 55%, transparent)',
            }}
          />
        )}
        {shadowSide === 'right' && !isFront && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-7"
            style={{
              background:
                'linear-gradient(to right, rgba(20,16,12,0.14), rgba(20,16,12,0.03) 55%, transparent)',
            }}
          />
        )}
      </div>
    );
  };

  const reservedSide =
    slots.singleIndex !== undefined
      ? resolveSingleBookPageReservedSide({
          spreadMode,
          isCover,
          isBackCover,
          openDirection,
        })
      : null;

  const renderReservedSlot = () => (
    <div
      data-testid="flip-reader-reserved-slot"
      aria-label={isCover ? '封面单独成页预留位置' : '封底单独成页预留位置'}
      className="relative shrink-0 flex items-center justify-center rounded-[2px] border border-dashed border-border/60 bg-transparent text-[12px] text-muted-foreground/75 select-none"
      style={{
        width: `${Math.round(basePageWidth * scale)}px`,
        height: `${Math.round(basePageHeight * scale)}px`,
      }}
    >
      <span>{isCover ? '封面单独成页' : '封底单独成页'}</span>
    </div>
  );

  const paperElevationClass =
    'shadow-[0_12px_32px_rgba(15,23,42,0.14),0_2px_8px_rgba(15,23,42,0.08)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.48)] ring-1 ring-black/10 dark:ring-black/25';

  const flipAnimClass =
    isFlipping && flipEnterSide === 'right'
      ? 'yp-book-flip-from-right'
      : isFlipping && flipEnterSide === 'left'
        ? 'yp-book-flip-from-left'
        : '';

  const flipSheenClass =
    isFlipping && flipEnterSide === 'right'
      ? 'yp-book-flip-sheen-from-right'
      : isFlipping && flipEnterSide === 'left'
        ? 'yp-book-flip-sheen-from-left'
        : '';

  const combinedStyle: React.CSSProperties = {
    ...flipTransformStyle,
    transform:
      rotationDeg !== 0
        ? `${flipTransformStyle.transform ? `${flipTransformStyle.transform} ` : ''}rotate(${rotationDeg}deg)`
        : flipTransformStyle.transform,
  };
  const spreadLayerKey = `${layout.bindingStyle}-${layout.paperSize}-${openDirection}`;

  return (
    <>
      {/* Left Floating Page-Turn Arrow (hidden in single-page design mode, ADR-0211) */}
      {!designMode && (
        <button
          type="button"
          onClick={() => onGoSide('left')}
          disabled={!canGoLeft}
          data-testid="flip-reader-left-arrow"
          title={leftDelta > 0 ? '下一页 (←)' : '上一页 (←)'}
          aria-label={leftDelta > 0 ? '下一页' : '上一页'}
          className="fixed md:absolute left-3 md:left-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 rounded-full bg-card/90 backdrop-blur-xs border border-border/80 text-foreground flex items-center justify-center shadow-[var(--shadow-card)] hover:bg-card hover:border-primary/40 hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-[background-color,border-color,color,opacity] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft size={22} />
        </button>
      )}

      {/* Book Spread Container */}
      <div
        key={spreadLayerKey}
        data-testid="flip-reader-spread"
        className={`relative flex items-stretch ${
          reservedSide ? 'bg-transparent' : paperElevationClass
        } ${
          isFlipping
            ? 'transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none'
            : ''
        }`}
        style={combinedStyle}
      >
        <div
          key={isFlipping ? `flip-${flipAnimKey}-${flipEnterSide ?? 'idle'}` : 'flip-idle'}
          className={`relative flex items-stretch ${flipAnimClass}`}
        >
          {slots.singleIndex !== undefined ? (
            reservedSide ? (
              <>
                {reservedSide === 'left' && (
                  <>
                    {renderReservedSlot()}
                    <div aria-hidden="true" className="w-[1px] shrink-0" />
                  </>
                )}
                <div className={paperElevationClass}>
                  {renderScaledPage(slots.singleIndex)}
                </div>
                {reservedSide === 'right' && (
                  <>
                    <div aria-hidden="true" className="w-[1px] shrink-0" />
                    {renderReservedSlot()}
                  </>
                )}
              </>
            ) : (
              renderScaledPage(slots.singleIndex)
            )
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

          {/* 翻页高光扫过层（仅翻页动画瞬间可见） */}
          {flipSheenClass && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 overflow-hidden ${flipSheenClass}`}
            />
          )}
        </div>

        {/* 校对专用稿水印层（仅在开启校对水印时叠加） */}
        {showProofWatermark && (
          <div
            aria-hidden="true"
            data-testid="unified-reader-proof-watermark"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div
              className="px-3 py-1.5 text-[15px] tracking-[0.45em] font-serif text-stone-900/20 select-none"
              style={{ writingMode: 'vertical-rl' }}
            >
              校对专用稿
            </div>
          </div>
        )}

        {/* Clickable Left/Right Outer Edge Hotspots (hidden in design mode) */}
        {!designMode && canGoLeft && (
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => onGoSide('left')}
            className="absolute left-0 top-0 bottom-0 w-10 cursor-pointer bg-transparent hover:bg-black/[0.03] transition-colors"
          />
        )}
        {!designMode && canGoRight && (
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => onGoSide('right')}
            className="absolute right-0 top-0 bottom-0 w-10 cursor-pointer bg-transparent hover:bg-black/[0.03] transition-colors"
          />
        )}
      </div>

      {/* Right Floating Page-Turn Arrow (hidden in single-page design mode, ADR-0211) */}
      {!designMode && (
        <button
          type="button"
          onClick={() => onGoSide('right')}
          disabled={!canGoRight}
          data-testid="flip-reader-right-arrow"
          title={rightDelta > 0 ? '下一页 (→)' : '上一页 (→)'}
          aria-label={rightDelta > 0 ? '下一页' : '上一页'}
          className="fixed md:absolute right-3 md:right-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 rounded-full bg-card/90 backdrop-blur-xs border border-border/80 text-foreground flex items-center justify-center shadow-[var(--shadow-card)] hover:bg-card hover:border-primary/40 hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-[background-color,border-color,color,opacity] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight size={22} />
        </button>
      )}
    </>
  );
};
