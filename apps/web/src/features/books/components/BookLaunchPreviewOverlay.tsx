import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  History,
  Minus,
  Plus,
  Search,
  Stamp,
} from 'lucide-react';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import {
  BookUnifiedReaderStage,
  type BookReaderToolbarState,
  type BookUnifiedReaderStageHandle,
} from './BookUnifiedReaderStage';

export interface BookLaunchPreviewOverlayProps {
  open: boolean;
  book: BookRecord;
  title: string;
  pages: CompiledPage[];
  layout: BookLayoutConfig;
  resolvedHall: string;
  initialPageNumber?: number;
  onExit: () => void;
  onOpenVersionsModal: () => void;
  shareSlot?: React.ReactNode;
  publishSlot?: React.ReactNode;
}

/**
 * 谱书「预览（Launch）」全屏纯净阅览态（ADR-0200，对应 NocoDB Launch）：
 * 隐藏全局 Rail、左侧谱书树与右侧属性检查器，以无干扰方式校样翻阅整册谱书，左上角一键返回编辑。
 */
export const BookLaunchPreviewOverlay: React.FC<
  BookLaunchPreviewOverlayProps
> = ({
  open,
  book,
  title,
  pages,
  layout,
  resolvedHall,
  initialPageNumber = 1,
  onExit,
  onOpenVersionsModal,
  shareSlot,
  publishSlot,
}) => {
  const stageRef = useRef<BookUnifiedReaderStageHandle | null>(null);
  const [toolbarState, setToolbarState] = useState<BookReaderToolbarState>({
    currentPageNumber: initialPageNumber,
    totalPages: pages.length,
    zoomPct: 100,
    fitMode: 'page',
    spreadMode: true,
    showProofWatermark: false,
    isFullscreen: false,
    sidebarOpen: false,
  });
  const [pageDraft, setPageDraft] = useState(String(initialPageNumber));

  useEffect(() => {
    setPageDraft(String(toolbarState.currentPageNumber));
  }, [toolbarState.currentPageNumber]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onExit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onExit]);

  if (!open) return null;

  const totalPages = pages.length;
  const commitPageDraft = () => {
    const parsed = Number.parseInt(pageDraft.trim(), 10);
    if (
      Number.isFinite(parsed) &&
      parsed >= 1 &&
      parsed <= Math.max(1, totalPages)
    ) {
      stageRef.current?.jumpToPageNumber(parsed);
    } else {
      setPageDraft(String(toolbarState.currentPageNumber));
    }
  };

  return (
    <div
      data-testid="book-launch-preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`预览 ${title}`}
      className="fixed inset-0 z-50 flex flex-col bg-background"
    >
      {/* 极简全屏预览顶栏 */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 lg:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            data-testid="book-launch-exit-btn"
            onClick={onExit}
            className="yp-touch-target inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-accent"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>返回编辑</span>
          </button>
          <span className="truncate text-[14px] font-semibold text-foreground">
            {title}
          </span>
          <span className="hidden sm:inline rounded-full bg-muted px-2 py-0.5 text-[12px] text-muted-foreground tabular-nums">
            共 {totalPages} 页
          </span>
        </div>

        {/* 中央翻页与缩放控制 */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 text-[12px] text-muted-foreground tabular-nums">
            <input
              type="text"
              inputMode="numeric"
              aria-label="预览页码"
              value={pageDraft}
              onChange={(e) => setPageDraft(e.target.value)}
              onBlur={commitPageDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitPageDraft();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className="h-7 w-11 rounded-md border border-border/80 bg-background px-1.5 text-center text-[12px] text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <span>/ {totalPages}</span>
          </div>

          <span className="h-4 w-px bg-border/80" aria-hidden="true" />

          <div
            role="group"
            aria-label="阅览模式"
            className="inline-flex items-center rounded-md border border-border/80 bg-[var(--surface-subtle)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={!toolbarState.spreadMode}
              onClick={() => {
                if (toolbarState.spreadMode) {
                  stageRef.current?.toggleSpreadMode();
                }
              }}
              className={`yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-[12px] font-medium transition-colors ${
                !toolbarState.spreadMode
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <FileText size={12} aria-hidden="true" />
              <span>单页</span>
            </button>
            <button
              type="button"
              aria-pressed={toolbarState.spreadMode}
              onClick={() => {
                if (!toolbarState.spreadMode) {
                  stageRef.current?.toggleSpreadMode();
                }
              }}
              className={`yp-touch-target inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-[12px] font-medium transition-colors ${
                toolbarState.spreadMode
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <BookOpen size={12} aria-hidden="true" />
              <span>对开</span>
            </button>
          </div>

          <span className="h-4 w-px bg-border/80" aria-hidden="true" />

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => stageRef.current?.zoomOut()}
              title="缩小"
              aria-label="缩小"
              className="yp-touch-target inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Minus size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => stageRef.current?.toggleFitMode()}
              title={toolbarState.fitMode === 'page' ? '切换适宽' : '切换适页'}
              className="yp-touch-target h-7 min-w-[46px] cursor-pointer rounded-md px-1.5 text-[12px] text-foreground tabular-nums hover:bg-accent"
            >
              {toolbarState.zoomPct}%
            </button>
            <button
              type="button"
              onClick={() => stageRef.current?.zoomIn()}
              title="放大"
              aria-label="放大"
              className="yp-touch-target inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Plus size={13} aria-hidden="true" />
            </button>
          </div>

          <span className="h-4 w-px bg-border/80" aria-hidden="true" />

          <button
            type="button"
            aria-pressed={toolbarState.showProofWatermark}
            onClick={() => stageRef.current?.toggleProofWatermark()}
            title="校样水印"
            aria-label="校样水印"
            className={`yp-touch-target inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors ${
              toolbarState.showProofWatermark
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            <Stamp size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => stageRef.current?.openSearch()}
            title="搜索谱书内容"
            aria-label="搜索谱书内容"
            className="yp-touch-target inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Search size={14} aria-hidden="true" />
          </button>
        </div>

        {/* 右侧：导出 / 分享 / 发布 */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenVersionsModal}
            title="制作与导出"
            aria-label="制作与导出"
            className="yp-touch-target inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <History size={15} aria-hidden="true" />
          </button>
          {shareSlot}
          {publishSlot}
        </div>
      </header>

      {/* 全屏阅览舞台 */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <BookUnifiedReaderStage
          key={`launch-${book.id}`}
          title={title}
          book={book}
          pages={pages}
          layout={layout}
          resolvedHall={resolvedHall}
          pdfFileName={`${book.bookName}.pdf`}
          embedded
          hideTopBar
          stageHandleRef={stageRef}
          onToolbarStateChange={setToolbarState}
          defaultSpreadMode
          defaultProofWatermark={false}
          targetPageNumber={initialPageNumber}
          targetPageSeq={1}
        />
      </div>
    </div>
  );
};
