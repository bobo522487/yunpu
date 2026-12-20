import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { errorMessage } from '../../../lib/api';
import {
  buildFlipSpreads,
  extractFlipReaderToc,
  findSpreadIndexForPage,
  resolveDirectionStep,
  resolveSpreadVisualSlots,
  type BookOpenDirection,
} from '../domain/bookFlipReaderModel';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import { generateCompiledPagesPdfBlob } from '../domain/bookPdfGenerator';
import {
  formatBookLayoutSpecSummary,
  searchCompiledPages,
} from '../domain/bookReaderSearch';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { BookFlipReaderSpreadView } from './BookFlipReaderSpreadView';
import {
  BookUnifiedReaderSidebar,
  type UnifiedReaderSidebarTab,
} from './BookUnifiedReaderSidebar';
import { BookUnifiedReaderTopBar } from './BookUnifiedReaderTopBar';

const BASE_PAGE_WIDTH = 560;
const BASE_PAGE_HEIGHT = 792;
const MIN_ZOOM = 25;
const MAX_ZOOM = 200;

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

function triggerPdfPrint(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.src = url;
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      iframe.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
}

export interface BookUnifiedReaderStageProps {
  title: string;
  book: BookRecord;
  pages: CompiledPage[];
  layout: BookLayoutConfig;
  resolvedHall: string;
  pdfFileName: string;
  pdfMode?: 'print' | 'proof';
  defaultProofWatermark?: boolean;
  /** True when embedded inside BookWorkspace (viewer role) rather than full-viewport route */
  embedded?: boolean;
  /** True for read-only viewer role: hides download, print, and layout switcher */
  readOnlyViewer?: boolean;
  onBack?: () => void;
  /** Optional slice-mode layout switcher */
  availableBooks?: readonly BookRecord[];
  selectedBookId?: string | null;
  onSelectBook?: (bookId: string) => void;
}

export const BookUnifiedReaderStage: React.FC<BookUnifiedReaderStageProps> = ({
  title,
  book,
  pages,
  layout,
  resolvedHall,
  pdfFileName,
  pdfMode = 'print',
  defaultProofWatermark = false,
  embedded = false,
  readOnlyViewer = false,
  onBack,
  availableBooks,
  selectedBookId,
  onSelectBook,
}) => {
  const layoutOpts = useMemo(() => resolveBookLayoutOptions(layout), [layout]);
  const openDirection: BookOpenDirection = layoutOpts.openDirection;
  const specSummary = useMemo(
    () => formatBookLayoutSpecSummary(layout),
    [layout],
  );

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] =
    useState<UnifiedReaderSidebarTab>('outline');
  const [spreadMode, setSpreadMode] = useState(true);
  const [fitMode, setFitMode] = useState<'page' | 'width'>('page');
  const [zoomPct, setZoomPct] = useState(80);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [showProofWatermark, setShowProofWatermark] = useState(
    defaultProofWatermark,
  );
  const [spreadIdx, setSpreadIdx] = useState(0);
  const [flipAnim, setFlipAnim] = useState<'none' | 'next' | 'prev'>('none');
  const [searchQuery, setSearchQuery] = useState('');
  const [propertiesOpen, setPropertiesOpen] = useState(false);

  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [printingPdf, setPrintingPdf] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const spreads = useMemo(
    () => buildFlipSpreads(pages.length, spreadMode, pages),
    [pages, spreadMode],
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
  const searchHits = useMemo(
    () => searchCompiledPages(pages, searchQuery),
    [pages, searchQuery],
  );

  const activePageIndices = useMemo(
    () =>
      currentSpread.indices.filter((i): i is number => typeof i === 'number'),
    [currentSpread],
  );
  const currentPageNumber = (activePageIndices[0] ?? 0) + 1;

  useEffect(() => {
    if (!embedded) {
      document.title = `${title} · 谱书预览`;
    }
  }, [title, embedded]);

  useEffect(
    () => () => {
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    [],
  );

  const computeFitZoom = useCallback(
    (mode: 'page' | 'width') => {
      const el = stageRef.current;
      if (!el) return;
      const availW = Math.max(320, el.clientWidth - 136);
      const availH = Math.max(320, el.clientHeight - 40);
      const isRotatedQuarter = rotationDeg % 180 !== 0;
      const neededW = isRotatedQuarter
        ? BASE_PAGE_HEIGHT
        : spreadMode
          ? BASE_PAGE_WIDTH * 2
          : BASE_PAGE_WIDTH;
      const neededH = isRotatedQuarter
        ? spreadMode
          ? BASE_PAGE_WIDTH * 2
          : BASE_PAGE_WIDTH
        : BASE_PAGE_HEIGHT;

      const ratio =
        mode === 'width'
          ? availW / neededW
          : Math.min(availW / neededW, availH / neededH);
      const nextPct = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Math.floor((ratio * 100) / 2) * 2),
      );
      setZoomPct(nextPct);
    },
    [spreadMode, rotationDeg],
  );

  useEffect(() => {
    computeFitZoom(fitMode);
  }, [computeFitZoom, fitMode, sidebarOpen]);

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
      animTimerRef.current = setTimeout(() => setFlipAnim('none'), 240);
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
      const clamped = Math.max(0, Math.min(pages.length - 1, pageIndex));
      const targetSpread = findSpreadIndexForPage(spreads, clamped);
      if (targetSpread !== safeSpreadIdx) {
        setFlipAnim(targetSpread > safeSpreadIdx ? 'next' : 'prev');
        if (animTimerRef.current) clearTimeout(animTimerRef.current);
        animTimerRef.current = setTimeout(() => setFlipAnim('none'), 240);
      }
      setSpreadIdx(targetSpread);
    },
    [pages.length, spreads, safeSpreadIdx],
  );

  const handleToggleSpreadMode = useCallback(() => {
    const anchorPage = activePageIndices[0] ?? 0;
    const nextSpreadMode = !spreadMode;
    const nextSpreads = buildFlipSpreads(pages.length, nextSpreadMode, pages);
    setSpreadMode(nextSpreadMode);
    setSpreadIdx(findSpreadIndexForPage(nextSpreads, anchorPage));
  }, [activePageIndices, spreadMode, pages]);

  const handleOpenSearch = useCallback(() => {
    setSidebarOpen(true);
    setSidebarTab('search');
    setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 40);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void rootRef.current?.requestFullscreen?.();
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleOpenSearch();
        return;
      }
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
      } else if (e.key === 'Escape' && propertiesOpen) {
        setPropertiesOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goSide, spreads.length, handleOpenSearch, propertiesOpen]);

  const handleDownloadPdf = async () => {
    if (downloadingPdf || pages.length === 0) return;
    setDownloadingPdf(true);
    setDownloadProgress({ current: 0, total: pages.length });
    try {
      const result = await generateCompiledPagesPdfBlob(book, pages, {
        mode: pdfMode,
        layoutSnapshot: layout,
        resolvedHall,
        onProgress: (current, total) => setDownloadProgress({ current, total }),
      });
      triggerPdfDownload(pdfFileName, result.blob);
      notify(`已开始下载 PDF（共 ${result.pageCount} 页）`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        notify(`导出 PDF 失败：${errorMessage(err)}`);
      }
    } finally {
      setDownloadingPdf(false);
      setDownloadProgress(null);
    }
  };

  const handlePrintPdf = async () => {
    if (printingPdf || pages.length === 0) return;
    setPrintingPdf(true);
    try {
      const result = await generateCompiledPagesPdfBlob(book, pages, {
        mode: pdfMode,
        layoutSnapshot: layout,
        resolvedHall,
      });
      triggerPdfPrint(result.blob);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        notify(`准备打印失败：${errorMessage(err)}`);
      }
    } finally {
      setPrintingPdf(false);
    }
  };

  const leftDelta = resolveDirectionStep('left', openDirection);
  const rightDelta = resolveDirectionStep('right', openDirection);
  const canGoLeft =
    safeSpreadIdx + leftDelta >= 0 &&
    safeSpreadIdx + leftDelta < spreads.length;
  const canGoRight =
    safeSpreadIdx + rightDelta >= 0 &&
    safeSpreadIdx + rightDelta < spreads.length;

  const scale = zoomPct / 100;
  const flipTransformStyle: React.CSSProperties =
    flipAnim === 'next'
      ? { transform: 'perspective(1800px) rotateY(-4deg) scale(0.992)', opacity: 0.9 }
      : flipAnim === 'prev'
        ? { transform: 'perspective(1800px) rotateY(4deg) scale(0.992)', opacity: 0.9 }
        : { transform: 'perspective(1800px) rotateY(0deg) scale(1)', opacity: 1 };

  return (
    <div
      ref={rootRef}
      data-testid={embedded ? 'book-viewer-reader' : 'unified-pdf-reader'}
      className={`${embedded ? 'flex-1 h-full' : 'h-screen w-screen'} flex flex-col bg-[#525659] text-[#F1F3F4] overflow-hidden select-none`}
    >
      {/* Top Toolbar (Chrome Native PDF Viewer) */}
      <BookUnifiedReaderTopBar
        title={title}
        embedded={embedded}
        readOnlyViewer={readOnlyViewer}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onBack={onBack}
        currentPageNumber={currentPageNumber}
        totalPages={pages.length}
        onJumpToPageNumber={(pageNo) => jumpToPageIndex(pageNo - 1)}
        zoomPct={zoomPct}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        onZoomIn={() => setZoomPct((z) => Math.min(MAX_ZOOM, z + 10))}
        onZoomOut={() => setZoomPct((z) => Math.max(MIN_ZOOM, z - 10))}
        onSetZoomPct={setZoomPct}
        fitMode={fitMode}
        onToggleFitMode={() => {
          const next = fitMode === 'page' ? 'width' : 'page';
          setFitMode(next);
          computeFitZoom(next);
        }}
        onRotateCcw={() => setRotationDeg((deg) => (deg - 90 + 360) % 360)}
        onOpenSearch={handleOpenSearch}
        downloadingPdf={downloadingPdf}
        downloadProgress={downloadProgress}
        onDownloadPdf={() => void handleDownloadPdf()}
        printingPdf={printingPdf}
        onPrintPdf={() => void handlePrintPdf()}
        spreadMode={spreadMode}
        onToggleSpreadMode={handleToggleSpreadMode}
        showProofWatermark={showProofWatermark}
        onToggleProofWatermark={() => setShowProofWatermark((v) => !v)}
        onToggleFullscreen={handleToggleFullscreen}
        onOpenProperties={() => setPropertiesOpen(true)}
      />

      {/* Body: Left Dual-Column Sidebar + Right #525659 Stage */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        <BookUnifiedReaderSidebar
          open={sidebarOpen}
          activeTab={sidebarTab}
          onChangeTab={setSidebarTab}
          specSummary={specSummary}
          availableBooks={availableBooks}
          selectedBookId={selectedBookId}
          onSelectBook={onSelectBook}
          readOnlyViewer={readOnlyViewer}
          tocItems={tocItems}
          pages={pages}
          book={book}
          layout={layout}
          resolvedHall={resolvedHall}
          openDirection={openDirection}
          activePageIndices={activePageIndices}
          onJumpToPageIndex={jumpToPageIndex}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          searchHits={searchHits}
          searchInputRef={searchInputRef}
        />

        {/* Main Canvas Stage */}
        <main
          ref={stageRef}
          className="relative flex-1 min-w-0 h-full overflow-auto bg-[#525659] flex items-center justify-center p-5 sm:p-7"
        >
          {pages.length === 0 ? (
            <div className="text-sm text-[#DADCE0]">当前文档暂无可预览页面</div>
          ) : (
            <BookFlipReaderSpreadView
              basePageWidth={BASE_PAGE_WIDTH}
              basePageHeight={BASE_PAGE_HEIGHT}
              scale={scale}
              rotationDeg={rotationDeg}
              showProofWatermark={showProofWatermark}
              pages={pages}
              book={book}
              layout={layout}
              resolvedHall={resolvedHall}
              openDirection={openDirection}
              slots={slots}
              flipTransformStyle={flipTransformStyle}
              canGoLeft={canGoLeft}
              canGoRight={canGoRight}
              leftDelta={leftDelta}
              rightDelta={rightDelta}
              onGoSide={goSide}
              onJumpToPageIndex={jumpToPageIndex}
            />
          )}

          {/* Toast feedback */}
          {toastMsg && (
            <div
              role="status"
              className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-md bg-[#202124]/95 border border-white/12 text-[13px] text-[#F1F3F4] shadow-lg"
            >
              {toastMsg}
            </div>
          )}
        </main>
      </div>

      {/* Document Properties Modal */}
      {propertiesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="文档属性"
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setPropertiesOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg bg-[#292A2D] border border-white/12 text-[#E8EAED] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <h2 className="text-[14px] font-medium text-[#F1F3F4]">
                文档属性
              </h2>
              <button
                type="button"
                onClick={() => setPropertiesOpen(false)}
                aria-label="关闭文档属性"
                className="h-7 w-7 rounded-full flex items-center justify-center text-[#9AA0A6] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <dl className="px-4 py-3.5 space-y-2.5 text-[13px]">
              <div className="flex justify-between gap-4">
                <dt className="text-[#9AA0A6] shrink-0">文档标题</dt>
                <dd className="text-right truncate">{title}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9AA0A6] shrink-0">装帧形式</dt>
                <dd>{specSummary.bindingLabel}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9AA0A6] shrink-0">谱系体例</dt>
                <dd>{specSummary.styleLabel}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9AA0A6] shrink-0">纸张规格</dt>
                <dd className="tabular-nums">
                  {specSummary.paperLabel} ({specSummary.dimensionsCm} cm)
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9AA0A6] shrink-0">翻页方向</dt>
                <dd>{openDirection === 'right' ? '古籍右开（向左翻页）' : '现代左开（向右翻页）'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9AA0A6] shrink-0">总页数</dt>
                <dd className="tabular-nums">{pages.length} 页</dd>
              </div>
              {resolvedHall && (
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9AA0A6] shrink-0">堂号</dt>
                  <dd>{resolvedHall}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
};
