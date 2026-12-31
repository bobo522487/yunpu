import React from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { stepZoom } from '../domain/articleEditorSessionHelpers';

export interface ArticleZoomPillProps {
  zoom: number;
  minZoom: number;
  maxZoom: number;
  resetTitle: string;
  outlineOpen: boolean;
  pageIndicator?: {
    currentPage: number;
    pageCount: number;
  };
  onChangeZoom: (updater: (prev: number) => number) => void;
  onResetZoom: () => void;
  onFitWidth: () => void;
}

export const ArticleZoomPill: React.FC<ArticleZoomPillProps> = ({
  zoom,
  minZoom,
  maxZoom,
  resetTitle,
  outlineOpen,
  pageIndicator,
  onChangeZoom,
  onResetZoom,
  onFitWidth,
}) => {
  return (
    <div
      data-no-print="true"
      data-testid="article-pages-zoom-pill"
      className={`absolute bottom-4 z-20 flex items-center gap-1 rounded-full border border-border bg-white/95 dark:bg-card/95 px-2 py-1 text-[11.5px] shadow-[var(--shadow-popover)] backdrop-blur-xs select-none transition-[right] duration-150 ${
        outlineOpen ? 'right-[256px]' : 'right-4'
      }`}
    >
      {pageIndicator && (
        <>
          <span className="px-1.5 text-muted-foreground tabular-nums">
            {pageIndicator.currentPage} / {pageIndicator.pageCount}
          </span>
          <div className="h-3.5 w-px bg-border" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        aria-label="缩小"
        title="缩小"
        onClick={() =>
          onChangeZoom((z) => stepZoom(z, -0.1, minZoom, maxZoom))
        }
        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
      >
        <Minus size={12.5} />
      </button>
      <button
        type="button"
        title={resetTitle}
        onClick={onResetZoom}
        className="min-w-[40px] cursor-pointer text-center font-medium tabular-nums text-foreground hover:text-primary"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        aria-label="放大"
        title="放大"
        onClick={() =>
          onChangeZoom((z) => stepZoom(z, 0.1, minZoom, maxZoom))
        }
        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
      >
        <Plus size={12.5} />
      </button>
      <button
        type="button"
        aria-label="适合宽度"
        title="适合宽度"
        onClick={onFitWidth}
        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground"
      >
        <Maximize2 size={12} />
      </button>
    </div>
  );
};
