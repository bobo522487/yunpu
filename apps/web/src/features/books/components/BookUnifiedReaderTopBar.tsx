import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Info,
  Loader2,
  Maximize,
  Menu,
  Minus,
  MoreVertical,
  Plus,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { BookLayoutSpecSummary } from '../domain/bookReaderSearch';

export interface BookUnifiedReaderTopBarProps {
  title: string;
  specSummary: BookLayoutSpecSummary;
  readOnlyViewer?: boolean;
  /** 嵌入成书工作台右栏时的精简顶栏模式（隐藏与主顶栏重复的下载/打印按钮） */
  compactWorkbench?: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;

  /** Page jump (1-based current page number & total pages) */
  currentPageNumber: number;
  totalPages: number;
  onJumpToPageNumber: (pageNo: number) => void;

  /** Zoom controls */
  zoomPct: number;
  minZoom: number;
  maxZoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoomPct: (pct: number) => void;

  /** Fit & Rotate */
  fitMode: 'page' | 'width';
  onToggleFitMode: () => void;
  onRotateCcw: () => void;

  /** Right controls */
  onOpenSearch: () => void;
  downloadingPdf: boolean;
  downloadProgress: { current: number; total: number } | null;
  onDownloadPdf: () => void;
  printingPdf: boolean;
  onPrintPdf: () => void;

  /** Overflow menu actions */
  spreadMode: boolean;
  onToggleSpreadMode: () => void;
  showProofWatermark: boolean;
  onToggleProofWatermark: () => void;
  onToggleFullscreen: () => void;
  onOpenProperties: () => void;
}

export const BookUnifiedReaderTopBar: React.FC<BookUnifiedReaderTopBarProps> = ({
  title,
  specSummary,
  readOnlyViewer = false,
  compactWorkbench = false,
  sidebarOpen,
  onToggleSidebar,
  currentPageNumber,
  totalPages,
  onJumpToPageNumber,
  zoomPct,
  minZoom,
  maxZoom,
  onZoomIn,
  onZoomOut,
  onSetZoomPct,
  fitMode,
  onToggleFitMode,
  onRotateCcw,
  onOpenSearch,
  downloadingPdf,
  downloadProgress,
  onDownloadPdf,
  printingPdf,
  onPrintPdf,
  spreadMode,
  onToggleSpreadMode,
  showProofWatermark,
  onToggleProofWatermark,
  onToggleFullscreen,
  onOpenProperties,
}) => {
  const [pageDraft, setPageDraft] = useState(String(currentPageNumber));
  const [zoomDraft, setZoomDraft] = useState(`${zoomPct}%`);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPageDraft(String(currentPageNumber));
  }, [currentPageNumber]);

  useEffect(() => {
    setZoomDraft(`${zoomPct}%`);
  }, [zoomPct]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const commitPageDraft = () => {
    const parsed = Number.parseInt(pageDraft.trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= totalPages) {
      onJumpToPageNumber(parsed);
    } else {
      setPageDraft(String(currentPageNumber));
    }
  };

  const commitZoomDraft = () => {
    const parsed = Number.parseInt(zoomDraft.replace('%', '').trim(), 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(minZoom, Math.min(maxZoom, parsed));
      onSetZoomPct(clamped);
      setZoomDraft(`${clamped}%`);
    } else {
      setZoomDraft(`${zoomPct}%`);
    }
  };

  return (
    <header
      data-testid="unified-reader-topbar"
      className={`relative z-30 ${compactWorkbench ? "h-11" : "h-14"} px-2.5 sm:px-3 bg-card/95 backdrop-blur-xs text-foreground border-b border-border/80 flex items-center justify-between gap-2 shrink-0 select-none`}
    >
      {/* Left: Sidebar Menu Toggle + Document Title + Compact Layout Spec */}
      <div className="flex items-center gap-1 min-w-0 flex-1">

        <button
          type="button"
          onClick={onToggleSidebar}
          data-testid="unified-reader-menu-toggle"
          title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          aria-label={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          aria-expanded={sidebarOpen}
          className="yp-touch-target h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent active:bg-[var(--surface-active)] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Menu size={18} />
        </button>

        <h1
          title={title}
          className="ml-1 text-[14px] font-medium text-foreground truncate"
        >
          {title}
        </h1>

        <div
          data-testid="unified-reader-spec-bar"
          title={specSummary.compactSummary}
          className="hidden lg:flex items-center gap-3 ml-3 text-[12px] text-muted-foreground shrink-0 whitespace-nowrap tabular-nums"
        >
          <span>
            {specSummary.bindingLabel} {specSummary.styleLabel}
          </span>
          <span>{specSummary.dimensionsMm}</span>
        </div>
      </div>

      {/* Center: Chrome Native Page Jump | Zoom | Fit | Rotate */}
      <div className="flex items-center gap-1 shrink-0">
        {/* Page indicator & jump */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitPageDraft();
          }}
          className="flex items-center gap-1.5 text-[13px]"
        >
          <input
            type="text"
            inputMode="numeric"
            aria-label="当前页码"
            value={pageDraft}
            onChange={(e) => setPageDraft(e.target.value)}
            onBlur={commitPageDraft}
            onFocus={(e) => e.currentTarget.select()}
            className="w-10 h-6 px-1 rounded-md bg-[var(--surface-subtle)] text-foreground text-center text-[13px] tabular-nums border border-border/80 focus:border-primary focus:bg-background focus:outline-none"
          />
          <span className="text-muted-foreground tabular-nums">/ {totalPages}</span>
        </form>

        <span
          aria-hidden="true"
          className="hidden sm:inline-block h-4 w-px bg-border mx-1.5"
        />

        {/* Zoom controls */}
        <div className="hidden sm:flex items-center gap-1">
          <button
            type="button"
            onClick={onZoomOut}
            disabled={zoomPct <= minZoom}
            title="缩小"
            aria-label="缩小"
            className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Minus size={15} />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitZoomDraft();
            }}
          >
            <input
              type="text"
              aria-label="缩放比例"
              value={zoomDraft}
              onChange={(e) => setZoomDraft(e.target.value)}
              onBlur={commitZoomDraft}
              onFocus={(e) => e.currentTarget.select()}
              className="w-[52px] h-6 px-1 rounded-md bg-[var(--surface-subtle)] text-foreground text-center text-[13px] tabular-nums border border-border/80 focus:border-primary focus:bg-background focus:outline-none"
            />
          </form>

          <button
            type="button"
            onClick={onZoomIn}
            disabled={zoomPct >= maxZoom}
            title="放大"
            aria-label="放大"
            className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={15} />
          </button>
        </div>

        <span
          aria-hidden="true"
          className="hidden md:inline-block h-4 w-px bg-border mx-1.5"
        />

        {/* Fit to page / Fit to width (Chrome native icon style) */}
        <button
          type="button"
          onClick={onToggleFitMode}
          title={fitMode === 'page' ? '适合页宽' : '适合整页'}
          aria-label={fitMode === 'page' ? '适合页宽' : '适合整页'}
          className="hidden md:flex h-8 w-8 rounded-full items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {fitMode === 'page' ? (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="5" width="18" height="14" rx="1.5" />
              <path d="M8 12h8" />
              <path d="M10 9.5L7.5 12 10 14.5" />
              <path d="M14 9.5l2.5 2.5-2.5 2.5" />
            </svg>
          ) : (
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="5" y="3" width="14" height="18" rx="1.5" />
              <path d="M12 8v8" />
              <path d="M9.5 10L12 7.5 14.5 10" />
              <path d="M9.5 14L12 16.5 14.5 14" />
            </svg>
          )}
        </button>

        {/* Rotate counterclockwise 90° */}
        <button
          type="button"
          onClick={onRotateCcw}
          title="逆时针旋转"
          aria-label="逆时针旋转"
          className="hidden md:flex h-8 w-8 rounded-full items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RotateCcw size={16} />
        </button>
      </div>

      {/* Right: Search + Download + Print + More Menu */}
      <div className="flex items-center justify-end gap-0.5 flex-1">
        <button
          type="button"
          onClick={onOpenSearch}
          data-testid="unified-reader-search-btn"
          title="搜索全文 (Ctrl+F)"
          aria-label="搜索全文"
          className="yp-touch-target h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent active:bg-[var(--surface-active)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search size={17} />
        </button>

        {!readOnlyViewer && !compactWorkbench && (
          <>
            <button
              type="button"
              onClick={onDownloadPdf}
              disabled={downloadingPdf || totalPages === 0}
              data-testid="unified-reader-download-btn"
              title={
                downloadingPdf && downloadProgress
                  ? `正在生成 PDF (${downloadProgress.current}/${downloadProgress.total})`
                  : '下载 PDF'
              }
              aria-label="下载 PDF"
              className="yp-touch-target h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent active:bg-[var(--surface-active)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {downloadingPdf ? (
                <Loader2 size={17} className="animate-spin text-primary" />
              ) : (
                <Download size={17} />
              )}
            </button>

            <button
              type="button"
              onClick={onPrintPdf}
              disabled={printingPdf || totalPages === 0}
              data-testid="unified-reader-print-btn"
              title={printingPdf ? '正在准备打印…' : '打印'}
              aria-label="打印"
              className="yp-touch-target h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent active:bg-[var(--surface-active)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {printingPdf ? (
                <Loader2 size={17} className="animate-spin text-primary" />
              ) : (
                <Printer size={17} />
              )}
            </button>
          </>
        )}

        {/* Overflow menu (⋮) */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            data-testid="unified-reader-more-btn"
            title="更多操作"
            aria-label="更多操作"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="yp-touch-target h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent active:bg-[var(--surface-active)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MoreVertical size={17} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              data-testid="unified-reader-more-menu"
              className="absolute right-0 mt-1.5 w-52 rounded-lg bg-popover border border-border py-1.5 shadow-[var(--shadow-popover)] text-[13px] text-popover-foreground z-50"
            >
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={spreadMode}
                onClick={() => {
                  onToggleSpreadMode();
                  setMenuOpen(false);
                }}
                className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-accent transition-colors cursor-pointer text-left"
              >
                <span>双页视图</span>
                {spreadMode && <Check size={15} className="text-primary" />}
              </button>

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={showProofWatermark}
                onClick={() => {
                  onToggleProofWatermark();
                  setMenuOpen(false);
                }}
                className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-accent transition-colors cursor-pointer text-left"
              >
                <span>校对水印</span>
                {showProofWatermark && (
                  <Check size={15} className="text-primary" />
                )}
              </button>

              <div className="my-1 h-px bg-border/80" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleFullscreen();
                  setMenuOpen(false);
                }}
                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-accent transition-colors cursor-pointer text-left"
              >
                <Maximize size={14} className="text-muted-foreground" />
                <span>演示 / 全屏模式</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenProperties();
                  setMenuOpen(false);
                }}
                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-accent transition-colors cursor-pointer text-left"
              >
                <Info size={14} className="text-muted-foreground" />
                <span>文档属性</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
