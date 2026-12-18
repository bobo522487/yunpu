import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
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
import { errorMessage } from '../../../lib/api';
import { useProjectQuery } from '../../dashboard/queries';
import { useBookEditionsQuery, useBooksQuery } from '../queries';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
} from '../bookFormat';
import {
  buildFlipSpreads,
  extractFlipReaderToc,
  findSpreadIndexForPage,
  resolveDirectionStep,
  resolvePageBanxinSide,
  resolveSpreadVisualSlots,
  type BookOpenDirection,
} from '../domain/bookFlipReaderModel';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import { isUnnumberedFrontBackPage } from '../domain/bookTypesettingEngine';
import { generateBookPdfBlob } from '../domain/bookPdfGenerator';
import type { BookEdition, BookRecord } from '../types';
import { CompiledPageRenderer } from './CompiledPageRenderer';

const BASE_PAGE_WIDTH = 560;
const BASE_PAGE_HEIGHT = 792;
const MIN_ZOOM = 50;
const MAX_ZOOM = 150;

function triggerPdfDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

interface BookFlipReaderStageProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
}

export const BookFlipReaderStage: React.FC<BookFlipReaderStageProps> = ({
  book,
  edition,
  resolvedHall,
}) => {
  const pages = useMemo(() => edition.pages ?? [], [edition.pages]);
  const layout = edition.layoutSnapshot ?? book.layoutConfig;
  const layoutOpts = useMemo(() => resolveBookLayoutOptions(layout), [layout]);
  const openDirection: BookOpenDirection = layoutOpts.openDirection;

  const [spreadMode, setSpreadMode] = useState(true);
  const [tocOpen, setTocOpen] = useState(false);
  const [zoomPct, setZoomPct] = useState(90);
  const [spreadIdx, setSpreadIdx] = useState(0);
  const [flipAnim, setFlipAnim] = useState<'none' | 'next' | 'prev'>('none');
  const [jumpInput, setJumpInput] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const spreads = useMemo(
    () => buildFlipSpreads(pages.length, spreadMode),
    [pages.length, spreadMode],
  );
  const safeSpreadIdx = Math.min(
    Math.max(0, spreadIdx),
    Math.max(0, spreads.length - 1),
  );
  const currentSpread = useMemo(
    () => spreads[safeSpreadIdx] ?? { indices: [0] },
    [spreads, safeSpreadIdx],
  );
  const slots = useMemo(
    () => resolveSpreadVisualSlots(currentSpread, openDirection),
    [currentSpread, openDirection],
  );
  const tocItems = useMemo(() => extractFlipReaderToc(pages), [pages]);

  useEffect(() => {
    document.title = `${book.bookName} · 在线翻阅`;
  }, [book.bookName]);

  useEffect(
    () => () => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    [],
  );

  // Auto-fit zoom on initial viewport mount
  const fitToViewport = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    const availW = Math.max(320, el.clientWidth - 112);
    const availH = Math.max(320, el.clientHeight - 48);
    const neededW = spreadMode ? BASE_PAGE_WIDTH * 2 : BASE_PAGE_WIDTH;
    const ratio = Math.min(availW / neededW, availH / BASE_PAGE_HEIGHT);
    const nextPct = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, Math.floor((ratio * 100) / 5) * 5),
    );
    setZoomPct(nextPct);
  }, [spreadMode]);

  useEffect(() => {
    fitToViewport();
  }, [fitToViewport]);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? '' : curr));
    }, 3200);
  }, []);

  const triggerFlip = useCallback(
    (delta: -1 | 1) => {
      const next = safeSpreadIdx + delta;
      if (next < 0 || next >= spreads.length) return;
      setSpreadIdx(next);
      setFlipAnim(delta > 0 ? 'next' : 'prev');
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
      animTimerRef.current = setTimeout(() => setFlipAnim('none'), 260);
    },
    [safeSpreadIdx, spreads.length],
  );

  const goSide = useCallback(
    (side: 'left' | 'right') => {
      const delta = resolveDirectionStep(side, openDirection);
      triggerFlip(delta);
    },
    [openDirection, triggerFlip],
  );

  const jumpToPageIndex = useCallback(
    (pageIndex: number) => {
      const targetSpread = findSpreadIndexForPage(spreads, pageIndex);
      if (targetSpread !== safeSpreadIdx) {
        setFlipAnim(targetSpread > safeSpreadIdx ? 'next' : 'prev');
        if (animTimerRef.current) clearTimeout(animTimerRef.current);
        animTimerRef.current = setTimeout(() => setFlipAnim('none'), 260);
      }
      setSpreadIdx(targetSpread);
    },
    [spreads, safeSpreadIdx],
  );

  const handleToggleSpreadMode = () => {
    const anchorPage = currentSpread.indices.find((i): i is number => typeof i === 'number') ?? 0;
    const nextSpreadMode = !spreadMode;
    const nextSpreads = buildFlipSpreads(pages.length, nextSpreadMode);
    setSpreadMode(nextSpreadMode);
    setSpreadIdx(findSpreadIndexForPage(nextSpreads, anchorPage));
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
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
        e.preventDefault();
        goSide('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goSide('right');
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSpreadIdx(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSpreadIdx(Math.max(0, spreads.length - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goSide, spreads.length]);

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setDownloadProgress({ current: 0, total: pages.length || 1 });
    try {
      const { blob } = await generateBookPdfBlob(book, edition, {
        mode: 'proof',
        resolvedHall,
        onProgress: (current, total) => setDownloadProgress({ current, total }),
      });
      triggerPdfDownload(
        `${book.bookName}-${edition.createdAt.slice(0, 10)}.pdf`,
        blob,
      );
      notify('已导出谱书 PDF 文档');
    } catch (err) {
      notify(`导出 PDF 失败：${errorMessage(err)}`);
    } finally {
      setDownloadingPdf(false);
      setDownloadProgress(null);
    }
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number.parseInt(jumpInput.trim(), 10);
    if (!Number.isFinite(num) || num < 1 || num > pages.length) {
      setJumpInput('');
      return;
    }
    jumpToPageIndex(num - 1);
    setJumpInput('');
  };

  const scale = zoomPct / 100;
  const leftDelta = resolveDirectionStep('left', openDirection);
  const rightDelta = resolveDirectionStep('right', openDirection);
  const canGoLeft =
    safeSpreadIdx + leftDelta >= 0 && safeSpreadIdx + leftDelta < spreads.length;
  const canGoRight =
    safeSpreadIdx + rightDelta >= 0 &&
    safeSpreadIdx + rightDelta < spreads.length;

  const numericSpreadPages = currentSpread.indices.filter(
    (i): i is number => typeof i === 'number',
  );
  const formatSlotLabel = (idx: number | null | undefined) => {
    if (idx === null) return '衬页';
    if (typeof idx !== 'number') return '';
    const pg = pages[idx];
    if (pg?.type === 'title_page') return `第 ${idx + 1} 页（扉页）`;
    if (pg?.type === 'copyright') return `第 ${idx + 1} 页（版权）`;
    if (pg?.type === 'cover') return `第 ${idx + 1} 页（封面）`;
    if (pg?.type === 'back_cover') return `第 ${idx + 1} 页（封底）`;
    return `第 ${idx + 1} 页`;
  };
  const pageRangeLabel =
    slots.singleIndex !== undefined
      ? formatSlotLabel(slots.singleIndex)
      : openDirection === 'right'
        ? `左 ${formatSlotLabel(slots.leftIndex)} · 右 ${formatSlotLabel(slots.rightIndex)}`
        : numericSpreadPages.length === 2
          ? `第 ${numericSpreadPages[0] + 1}-${numericSpreadPages[1] + 1} 页`
          : formatSlotLabel(numericSpreadPages[0] ?? 0);

  const flipTransformStyle: React.CSSProperties =
    flipAnim === 'next'
      ? {
          transform: `rotateY(${openDirection === 'right' ? '4deg' : '-4deg'}) scale(0.992)`,
          opacity: 0.92,
        }
      : flipAnim === 'prev'
        ? {
            transform: `rotateY(${openDirection === 'right' ? '-4deg' : '4deg'}) scale(0.992)`,
            opacity: 0.92,
          }
        : { transform: 'rotateY(0deg) scale(1)', opacity: 1 };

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
            width: `${Math.round(BASE_PAGE_WIDTH * scale)}px`,
            height: `${Math.round(BASE_PAGE_HEIGHT * scale)}px`,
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
          width: `${Math.round(BASE_PAGE_WIDTH * scale)}px`,
          height: `${Math.round(BASE_PAGE_HEIGHT * scale)}px`,
        }}
      >
        <div
          style={{
            width: `${BASE_PAGE_WIDTH}px`,
            height: `${BASE_PAGE_HEIGHT}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
          className="h-full min-h-0 flex flex-col overflow-hidden"
        >
          <CompiledPageRenderer
            page={page}
            book={book}
            layout={layout}
            resolvedHall={resolvedHall}
            banxinSide={
              shadowSide ??
              resolvePageBanxinSide(pageIndex, pages.length, openDirection)
            }
            onJumpToPage={(pageNo) => {
              const interiorIdx = pages.findIndex(
                (item) => !isUnnumberedFrontBackPage(item.type) && item.pageNo === pageNo,
              );
              const targetIdx =
                interiorIdx >= 0
                  ? interiorIdx
                  : pages.findIndex((item) => item.pageNo === pageNo);
              if (targetIdx >= 0) jumpToPageIndex(targetIdx);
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

  const downloadPct =
    downloadProgress && downloadProgress.total > 0
      ? Math.round((downloadProgress.current / downloadProgress.total) * 100)
      : null;

  return (
    <div
      data-testid="book-flip-reader-page"
      className="h-screen w-screen flex flex-col overflow-hidden bg-[#1e1b18] text-stone-100 select-none"
    >
      {/* Top Toolbar */}
      <header className="h-13 shrink-0 border-b border-stone-800 bg-[#171412] px-3 md:px-5 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setTocOpen((v) => !v)}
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
                {book.bookName}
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
            onClick={handleToggleSpreadMode}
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
            onClick={() => setZoomPct((z) => Math.max(MIN_ZOOM, z - 10))}
            disabled={zoomPct <= MIN_ZOOM}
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
            onClick={() => setZoomPct((z) => Math.min(MAX_ZOOM, z + 10))}
            disabled={zoomPct >= MAX_ZOOM}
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
            onClick={fitToViewport}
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
            onClick={() => void handleDownloadPdf()}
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

      {/* Main Body */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Collapsible TOC Drawer */}
        {tocOpen && (
          <aside
            data-testid="flip-reader-toc-drawer"
            className="w-64 shrink-0 border-r border-stone-800 bg-[#171412] flex flex-col overflow-hidden z-10"
          >
            <div className="px-3.5 py-2.5 border-b border-stone-800 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-stone-200">
                谱书目录
              </span>
              <button
                type="button"
                onClick={() => setTocOpen(false)}
                className="p-1 rounded text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
                aria-label="关闭目录"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {tocItems.map((item) => {
                const active = currentSpread.indices.includes(item.pageIndex);
                return (
                  <button
                    key={`${item.pageIndex}-${item.label}`}
                    type="button"
                    onClick={() => jumpToPageIndex(item.pageIndex)}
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
        )}

        {/* Reading Stage */}
        <div
          ref={stageRef}
          className="flex-1 min-w-0 min-h-0 relative flex items-center justify-center overflow-auto p-4 md:p-6"
          style={{ perspective: '2200px' }}
        >
          {/* Left Page-Turn Arrow */}
          <button
            type="button"
            onClick={() => goSide('left')}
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
                onClick={() => goSide('left')}
                aria-label={leftDelta > 0 ? '点击左侧翻至下一页' : '点击左侧翻至上一页'}
                className="absolute inset-y-0 left-0 w-10 bg-transparent hover:bg-black/5 cursor-pointer"
              />
            )}
            {canGoRight && (
              <button
                type="button"
                onClick={() => goSide('right')}
                aria-label={rightDelta > 0 ? '点击右侧翻至下一页' : '点击右侧翻至上一页'}
                className="absolute inset-y-0 right-0 w-10 bg-transparent hover:bg-black/5 cursor-pointer"
              />
            )}
          </div>

          {/* Right Page-Turn Arrow */}
          <button
            type="button"
            onClick={() => goSide('right')}
            disabled={!canGoRight}
            data-testid="flip-reader-right-arrow"
            title={rightDelta > 0 ? '下一页（向右翻）' : '上一页'}
            aria-label={rightDelta > 0 ? '下一页' : '上一页'}
            className="fixed md:absolute right-3 md:right-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 rounded-full bg-stone-900/80 border border-stone-700/80 text-stone-200 flex items-center justify-center shadow-lg hover:bg-stone-800 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <ChevronRight size={22} />
          </button>
        </div>
      </div>

      {/* Bottom Status & Page Jump Bar */}
      <footer className="h-10 shrink-0 border-t border-stone-800 bg-[#171412] px-4 flex items-center justify-between gap-4 text-[12px] text-stone-400">
        <div className="flex items-center gap-3 tabular-nums">
          <span className="text-stone-200 font-medium">{pageRangeLabel}</span>
          <span>共 {pages.length} 页</span>
        </div>

        <form onSubmit={handleJumpSubmit} className="flex items-center gap-2">
          <label htmlFor="flip-page-jump" className="text-[12px] text-stone-400">
            跳至
          </label>
          <input
            id="flip-page-jump"
            type="number"
            min={1}
            max={Math.max(1, pages.length)}
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
            placeholder={String((numericSpreadPages[0] ?? 0) + 1)}
            className="w-14 h-6 rounded border border-stone-700 bg-stone-900 px-2 text-center text-[12px] text-stone-100 tabular-nums focus:outline-none focus:border-amber-500"
          />
          <span className="text-[12px] text-stone-500">页</span>
        </form>

        <div className="hidden sm:block text-[12px] text-stone-500">
          支持键盘 ← / → 左右翻页
        </div>
      </footer>
    </div>
  );
};

interface BookFlipReaderPageProps {
  projectId: string;
  bookId: string;
  editionId: string;
}

export const BookFlipReaderPage: React.FC<BookFlipReaderPageProps> = ({
  projectId,
  bookId,
  editionId,
}) => {
  const { data: project } = useProjectQuery(projectId);
  const { data: books = [], isLoading: booksLoading } =
    useBooksQuery(projectId);
  const { data: editions = [], isLoading: editionsLoading } =
    useBookEditionsQuery(projectId, bookId);

  const book = useMemo(
    () => books.find((b) => b.id === bookId) ?? null,
    [books, bookId],
  );
  const edition = useMemo(
    () => editions.find((e) => e.id === editionId) ?? null,
    [editions, editionId],
  );

  if (booksLoading || editionsLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#1e1b18] text-stone-300 gap-2 text-[14px]">
        <Loader2 size={18} className="animate-spin" />
        <span>正在打开谱书…</span>
      </div>
    );
  }

  if (!book || !edition) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#1e1b18] text-stone-300 gap-3 px-6 text-center">
        <p className="text-[15px] font-medium text-stone-100">
          未找到对应的谱书版本
        </p>
        <p className="text-[13px] text-stone-400">
          该谱书版本可能已被删除，或当前账号无权限查看。
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => window.close()}
          className="mt-1 border-stone-700 text-stone-200 hover:bg-stone-800"
        >
          关闭窗口
        </Button>
      </div>
    );
  }

  const resolvedHall = book.hallName || project?.hallName || '';

  return (
    <BookFlipReaderStage
      book={book}
      edition={edition}
      resolvedHall={resolvedHall}
    />
  );
};
