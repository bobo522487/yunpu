import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  FileText,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Search,
  Stamp,
} from 'lucide-react';
import type { BookReaderToolbarState } from './BookUnifiedReaderStage';

export interface BookCanvasFloatingBarProps {
  readerState: BookReaderToolbarState;
  onJumpToPageNumber: (pageNo: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleFitMode: () => void;
  onToggleSpreadMode: () => void;
  onToggleProofWatermark: () => void;
  onOpenSearch: () => void;
  onToggleFullscreen: () => void;
}

/**
 * 中央画布底部悬浮控制胶囊条（ADR-0200）：
 * 将翻页、单页/对开、缩放、校样水印、搜索与全屏从顶栏下沉至画布底部，保持 48px 顶栏极简清爽。
 */
export const BookCanvasFloatingBar: React.FC<BookCanvasFloatingBarProps> = ({
  readerState,
  onJumpToPageNumber,
  onZoomIn,
  onZoomOut,
  onToggleFitMode,
  onToggleSpreadMode,
  onToggleProofWatermark,
  onOpenSearch,
  onToggleFullscreen,
}) => {
  const [pageDraft, setPageDraft] = useState(
    String(readerState.currentPageNumber),
  );

  useEffect(() => {
    setPageDraft(String(readerState.currentPageNumber));
  }, [readerState.currentPageNumber]);

  const commitPageDraft = () => {
    const parsed = Number.parseInt(pageDraft.trim(), 10);
    if (
      Number.isFinite(parsed) &&
      parsed >= 1 &&
      parsed <= Math.max(1, readerState.totalPages)
    ) {
      onJumpToPageNumber(parsed);
    } else {
      setPageDraft(String(readerState.currentPageNumber));
    }
  };

  return (
    <div
      data-testid="book-canvas-floating-bar"
      className="pointer-events-auto hidden lg:inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/95 px-3 py-1.5 shadow-[var(--shadow-popover)] backdrop-blur-md"
    >
      {/* 页码跳转 */}
      <div className="flex items-center gap-1 text-[12px] text-muted-foreground tabular-nums">
        <input
          type="text"
          inputMode="numeric"
          aria-label="当前页码"
          data-testid="book-topbar-page-input"
          value={pageDraft}
          onChange={(e) => setPageDraft(e.target.value)}
          onBlur={commitPageDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitPageDraft();
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="h-6 w-10 rounded-md border border-border/80 bg-background px-1 text-center text-[12px] text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <span>/ {readerState.totalPages}</span>
      </div>

      <span className="h-3.5 w-px bg-border/80" aria-hidden="true" />

      {/* 单页 / 对开切换 */}
      <div
        role="group"
        aria-label="阅览模式"
        className="inline-flex items-center rounded-full border border-border/75 bg-[var(--surface-subtle)] p-0.5"
      >
        <button
          type="button"
          data-testid="book-topbar-single-page-btn"
          aria-pressed={!readerState.spreadMode}
          onClick={() => {
            if (readerState.spreadMode) onToggleSpreadMode();
          }}
          className={`yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[12px] font-medium transition-colors ${
            !readerState.spreadMode
              ? 'bg-card text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <FileText size={12} aria-hidden="true" />
          <span>单页</span>
        </button>
        <button
          type="button"
          data-testid="book-topbar-spread-page-btn"
          aria-pressed={readerState.spreadMode}
          onClick={() => {
            if (!readerState.spreadMode) onToggleSpreadMode();
          }}
          className={`yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[12px] font-medium transition-colors ${
            readerState.spreadMode
              ? 'bg-card text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <BookOpen size={12} aria-hidden="true" />
          <span>对开</span>
        </button>
      </div>

      <span className="h-3.5 w-px bg-border/80" aria-hidden="true" />

      {/* 缩放控制 */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={onZoomOut}
          title="缩小"
          aria-label="缩小"
          className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Minus size={13} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleFitMode}
          title={readerState.fitMode === 'page' ? '切换适宽' : '切换适页'}
          className="yp-touch-target h-6 min-w-[44px] cursor-pointer rounded-full px-1.5 text-[12px] text-foreground tabular-nums transition-colors hover:bg-accent"
        >
          {readerState.zoomPct}%
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          title="放大"
          aria-label="放大"
          className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Plus size={13} aria-hidden="true" />
        </button>
      </div>

      <span className="h-3.5 w-px bg-border/80" aria-hidden="true" />

      {/* 校样水印 / 搜索 / 全屏 */}
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          data-testid="book-topbar-proof-btn"
          aria-pressed={readerState.showProofWatermark}
          onClick={onToggleProofWatermark}
          title="校样水印"
          aria-label="校样水印"
          className={`yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors ${
            readerState.showProofWatermark
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          }`}
        >
          <Stamp size={13} aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="book-topbar-search-btn"
          onClick={onOpenSearch}
          title="搜索谱书内容 (Ctrl+F)"
          aria-label="搜索谱书内容"
          className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Search size={13} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleFullscreen}
          title={readerState.isFullscreen ? '退出全屏' : '全屏校样'}
          aria-label={readerState.isFullscreen ? '退出全屏' : '全屏校样'}
          className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {readerState.isFullscreen ? (
            <Minimize2 size={13} aria-hidden="true" />
          ) : (
            <Maximize2 size={13} aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
};
