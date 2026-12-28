import React from 'react';
import { Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import type { BookReaderToolbarState } from './BookUnifiedReaderStage';

export interface BookCanvasFloatingBarProps {
  readerState: BookReaderToolbarState;
  onJumpToPageNumber?: (pageNo: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleFitMode: () => void;
  onToggleSpreadMode?: () => void;
  onToggleProofWatermark?: () => void;
  onOpenSearch?: () => void;
  onToggleFullscreen: () => void;
}

/**
 * 中央画布底部极简悬浮胶囊条（ADR-0200 / ADR-0211）：
 * 编辑态始终以单页聚焦呈现，仅保留「缩小 / 缩放比例 / 放大」与「全屏」两项高频视图控制，去除页码、对开、水印与搜索冗余控件。
 */
export const BookCanvasFloatingBar: React.FC<BookCanvasFloatingBarProps> = ({
  readerState,
  onZoomIn,
  onZoomOut,
  onToggleFitMode,
  onToggleFullscreen,
}) => (
  <div
    data-testid="book-canvas-floating-bar"
    className="pointer-events-auto hidden lg:inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/95 px-2.5 py-1.5 shadow-[var(--shadow-popover)] backdrop-blur-md"
  >
    {/* 缩放控制 */}
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        data-testid="book-canvas-zoom-out-btn"
        onClick={onZoomOut}
        title="缩小"
        aria-label="缩小"
        className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Minus size={13} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-testid="book-canvas-zoom-pct-btn"
        onClick={onToggleFitMode}
        title={readerState.fitMode === 'page' ? '切换适宽' : '切换适页'}
        className="yp-touch-target h-6 min-w-[44px] cursor-pointer rounded-full px-1.5 text-[12px] text-foreground tabular-nums transition-colors hover:bg-accent"
      >
        {readerState.zoomPct}%
      </button>
      <button
        type="button"
        data-testid="book-canvas-zoom-in-btn"
        onClick={onZoomIn}
        title="放大"
        aria-label="放大"
        className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Plus size={13} aria-hidden="true" />
      </button>
    </div>

    <span className="h-3.5 w-px bg-border/80" aria-hidden="true" />

    {/* 全屏切换 */}
    <button
      type="button"
      data-testid="book-canvas-fullscreen-btn"
      onClick={onToggleFullscreen}
      title={readerState.isFullscreen ? '退出全屏' : '全屏'}
      aria-label={readerState.isFullscreen ? '退出全屏' : '全屏'}
      className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      {readerState.isFullscreen ? (
        <Minimize2 size={13} aria-hidden="true" />
      ) : (
        <Maximize2 size={13} aria-hidden="true" />
      )}
    </button>
  </div>
);
