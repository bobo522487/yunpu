import React from 'react';
import {
  BookOpen,
  Download,
  FileText,
  List,
  Loader2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
} from '../bookFormat';
import type {
  BookOpenDirection,
  FlipTocItem,
} from '../domain/bookFlipReaderModel';
import type { BookEdition } from '../types';

export interface BookFlipReaderHeaderProps {
  bookName: string;
  edition: BookEdition;
  openDirection: BookOpenDirection;
  tocOpen: boolean;
  onToggleToc: () => void;
  toastMsg: string;
  spreadMode: boolean;
  onToggleSpreadMode: () => void;
  zoomPct: number;
  minZoom: number;
  maxZoom: number;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onFitToViewport: () => void;
  downloadingPdf: boolean;
  downloadPct: number | null;
  onDownloadPdf: () => void;
}

export const BookFlipReaderHeader: React.FC<BookFlipReaderHeaderProps> = ({
  bookName,
  edition,
  openDirection,
  tocOpen,
  onToggleToc,
  toastMsg,
  spreadMode,
  onToggleSpreadMode,
  zoomPct,
  minZoom,
  maxZoom,
  onZoomOut,
  onZoomIn,
  onFitToViewport,
  downloadingPdf,
  downloadPct,
  onDownloadPdf,
}) => (
  <header className="h-13 shrink-0 border-b border-stone-800 bg-[#171412] px-3 md:px-5 flex items-center justify-between gap-3 z-20">
    <div className="flex items-center gap-2.5 min-w-0">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onToggleToc}
        data-testid="flip-reader-toc-toggle"
        className={`h-8 gap-1.5 text-[12px] text-stone-200 hover:bg-stone-800 hover:text-white ${
          tocOpen ? 'bg-stone-800 text-white' : ''
        }`}
      >
        <List size={14} />
        <span className="hidden sm:inline">目录</span>
      </Button>
      <div className="min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-[14px] font-semibold text-stone-100 truncate">
            {bookName}
          </h1>
          <span className="hidden lg:inline text-[12px] text-stone-400 shrink-0">
            {BINDING_LABELS[edition.bindingStyle]} ·{' '}
            {LINEAGE_STYLE_LABELS[edition.lineageStyle]} ·{' '}
            {PAPER_SIZE_LABELS[edition.paperSize]} ·{' '}
            {openDirection === 'right' ? '右开（向左翻）' : '左开（向右翻）'}
          </span>
        </div>
      </div>
      {toastMsg && (
        <span
          role="status"
          aria-live="polite"
          className="hidden md:inline text-[12px] text-amber-300 font-medium truncate"
        >
          {toastMsg}
        </span>
      )}
    </div>

    {/* Center Page & Zoom Controls */}
    <div className="flex items-center gap-1.5 shrink-0">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onToggleSpreadMode}
        data-testid="flip-reader-spread-toggle"
        className="h-8 gap-1.5 text-[12px] text-stone-200 hover:bg-stone-800 hover:text-white"
        title={spreadMode ? '切换为单页模式' : '切换为双页对开模式'}
      >
        {spreadMode ? <BookOpen size={14} /> : <FileText size={14} />}
        <span className="hidden sm:inline">
          {spreadMode ? '双页对开' : '单页'}
        </span>
      </Button>

      <div className="h-4 w-px bg-stone-700 mx-0.5 hidden sm:block" />

      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onZoomOut}
        disabled={zoomPct <= minZoom}
        className="h-8 w-8 text-stone-300 hover:bg-stone-800 hover:text-white"
        title="缩小"
        aria-label="缩小"
      >
        <ZoomOut size={14} />
      </Button>
      <span className="text-[12px] text-stone-300 tabular-nums w-10 text-center">
        {zoomPct}%
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onZoomIn}
        disabled={zoomPct >= maxZoom}
        className="h-8 w-8 text-stone-300 hover:bg-stone-800 hover:text-white"
        title="放大"
        aria-label="放大"
      >
        <ZoomIn size={14} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onFitToViewport}
        className="h-8 w-8 text-stone-300 hover:bg-stone-800 hover:text-white"
        title="适应窗口"
        aria-label="适应窗口"
      >
        <RotateCcw size={13} />
      </Button>
    </div>

    {/* Right Actions */}
    <div className="flex items-center gap-2 shrink-0">
      <Button
        type="button"
        size="sm"
        onClick={onDownloadPdf}
        disabled={downloadingPdf}
        data-testid="flip-reader-download-pdf"
        className="h-8 gap-1.5 text-[12px] bg-[#8B1E1E] hover:bg-[#731818] text-white"
      >
        {downloadingPdf ? (
          <Loader2 size={13} className="animate-spin" />
        ) : (
          <Download size={13} />
        )}
        <span>
          {downloadingPdf
            ? downloadPct !== null
              ? `生成 PDF ${downloadPct}%`
              : '生成中…'
            : '下载 PDF'}
        </span>
      </Button>
    </div>
  </header>
);

export interface BookFlipReaderTocDrawerProps {
  tocItems: FlipTocItem[];
  currentSpreadIndices: ReadonlyArray<number | null>;
  onJumpToPageIndex: (pageIndex: number) => void;
  onClose: () => void;
}

export const BookFlipReaderTocDrawer: React.FC<BookFlipReaderTocDrawerProps> = ({
  tocItems,
  currentSpreadIndices,
  onJumpToPageIndex,
  onClose,
}) => (
  <aside
    data-testid="flip-reader-toc-drawer"
    className="w-64 shrink-0 border-r border-stone-800 bg-[#171412] flex flex-col overflow-hidden z-10"
  >
    <div className="px-3.5 py-2.5 border-b border-stone-800 flex items-center justify-between">
      <span className="text-[13px] font-semibold text-stone-200">谱书目录</span>
      <button
        type="button"
        onClick={onClose}
        className="p-1 rounded text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
        aria-label="关闭目录"
      >
        <X size={14} />
      </button>
    </div>
    <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
      {tocItems.map((item) => {
        const active = currentSpreadIndices.includes(item.pageIndex);
        return (
          <button
            key={`${item.pageIndex}-${item.label}`}
            type="button"
            onClick={() => onJumpToPageIndex(item.pageIndex)}
            className={`w-full text-left px-2.5 py-1.5 rounded text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              active
                ? 'bg-[#8B1E1E]/30 text-amber-200 font-medium'
                : 'text-stone-300 hover:bg-stone-800/80 hover:text-white'
            }`}
          >
            <span className="truncate">{item.label}</span>
            <span className="text-[12px] text-stone-500 tabular-nums shrink-0">
              {item.pageIndex + 1}
            </span>
          </button>
        );
      })}
    </div>
  </aside>
);

export interface BookFlipReaderFooterProps {
  pageRangeLabel: string;
  totalPages: number;
  jumpInput: string;
  jumpPlaceholder: string;
  onJumpInputChange: (value: string) => void;
  onJumpSubmit: (e: React.FormEvent) => void;
}

export const BookFlipReaderFooter: React.FC<BookFlipReaderFooterProps> = ({
  pageRangeLabel,
  totalPages,
  jumpInput,
  jumpPlaceholder,
  onJumpInputChange,
  onJumpSubmit,
}) => (
  <footer className="h-10 shrink-0 border-t border-stone-800 bg-[#171412] px-4 flex items-center justify-between gap-4 text-[12px] text-stone-400">
    <div className="flex items-center gap-3 tabular-nums">
      <span className="text-stone-200 font-medium">{pageRangeLabel}</span>
      <span>共 {totalPages} 页</span>
    </div>

    <form onSubmit={onJumpSubmit} className="flex items-center gap-2">
      <label htmlFor="flip-page-jump" className="text-[12px] text-stone-400">
        跳至
      </label>
      <input
        id="flip-page-jump"
        type="number"
        min={1}
        max={Math.max(1, totalPages)}
        value={jumpInput}
        onChange={(e) => onJumpInputChange(e.target.value)}
        placeholder={jumpPlaceholder}
        className="w-14 h-6 rounded border border-stone-700 bg-stone-900 px-2 text-center text-[12px] text-stone-100 tabular-nums focus:outline-none focus:border-amber-500"
      />
      <span className="text-[12px] text-stone-500">页</span>
    </form>

    <div className="hidden sm:block text-[12px] text-stone-500">
      支持键盘 ← / → 左右翻页
    </div>
  </footer>
);
