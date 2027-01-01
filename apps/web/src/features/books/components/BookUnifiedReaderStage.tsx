import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { errorMessage } from '../../../lib/api';
import { useElementFullscreen } from '../../../hooks/useElementFullscreen';
import { downloadBlob, printPdfBlob } from '../../../lib/browserFileActions';
import {
  clampViewportZoomPercent,
  computeViewportFitZoomPercent,
  DEFAULT_MAX_ZOOM_PERCENT,
  DEFAULT_MIN_ZOOM_PERCENT,
  stepViewportZoomPercent,
} from '../../../lib/viewportZoom';
import {
  buildFlipSpreads,
  extractFlipReaderToc,
  findSpreadIndexForPage,
  resolveDirectionStep,
  resolveSpreadVisualSlots,
  type BookOpenDirection,
} from '../domain/bookFlipReaderModel';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';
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

export interface BookReaderToolbarState {
  currentPageNumber: number;
  totalPages: number;
  zoomPct: number;
  fitMode: 'page' | 'width';
  spreadMode: boolean;
  showProofWatermark: boolean;
  isFullscreen: boolean;
  sidebarOpen: boolean;
}

export interface BookUnifiedReaderStageHandle {
  jumpToPageNumber: (pageNo: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  setZoomPct: (pct: number) => void;
  toggleFitMode: () => void;
  toggleSpreadMode: () => void;
  toggleProofWatermark: () => void;
  openSearch: () => void;
  toggleFullscreen: () => void;
  openProperties: () => void;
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
  /** 嵌入成书工作台右栏模式：默认收起阅读器内侧边栏、精简顶栏 */
  compactWorkbench?: boolean;
  /** 默认是否开启双页对开模式（独立阅读器默认 true；分屏工作台传 false 默认单页预览） */
  defaultSpreadMode?: boolean;
  /** 分屏工作台下点击「收起预览」图标按钮的回调 */
  onCollapsePreview?: () => void;
  /** 外部联动跳页（1-based 页码），配合 targetPageSeq 触发 */
  targetPageNumber?: number | null;
  /** 递增序号，用于同页重复点击也能触发跳转 */
  targetPageSeq?: number;
  /** 右侧翻页时同步当前可见页的 1-based 物理页索引，用于左侧目录双向高亮 */
  onActivePagesChange?: (activePages1Based: number[]) => void;
  /** 隐藏内层阅读器顶栏（ADR-0196：由外层 48px 工作台唯一顶栏接管，避免双顶栏堆叠） */
  hideTopBar?: boolean;
  /** 供外层唯一顶栏驱动阅读器画布的命令句柄 */
  stageHandleRef?: React.Ref<BookUnifiedReaderStageHandle>;
  /** 向上同步页码、缩放、单双页、校样水印等顶栏状态 */
  onToolbarStateChange?: (state: BookReaderToolbarState) => void;
  /** 是否开启编辑态画布组件点选与就地编辑（ADR-0201，预览模式保持关闭） */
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
  compactWorkbench = false,
  defaultSpreadMode = true,
  onCollapsePreview,
  targetPageNumber = null,
  targetPageSeq = 0,
  onActivePagesChange,
  hideTopBar = false,
  stageHandleRef,
  onToolbarStateChange,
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
  const layoutOpts = useMemo(() => resolveBookLayoutOptions(layout), [layout]);
  const openDirection: BookOpenDirection = layoutOpts.openDirection;
  const basePageHeight = useMemo(() => {
    const paperMm = resolvePaperDimensionsMm(layout.paperSize);
    return Math.round((BASE_PAGE_WIDTH * paperMm.heightMm) / paperMm.widthMm);
  }, [layout.paperSize]);
  const specSummary = useMemo(
    () => formatBookLayoutSpecSummary(layout),
    [layout],
  );

  const [sidebarOpen, setSidebarOpen] = useState(!compactWorkbench);
  const [sidebarTab, setSidebarTab] =
    useState<UnifiedReaderSidebarTab>('outline');
  const [spreadMode, setSpreadMode] = useState(defaultSpreadMode);
  const [fitMode, setFitMode] = useState<'page' | 'width'>('page');
  const [autoFit, setAutoFit] = useState<boolean>(true);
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
      const isRotatedQuarter = rotationDeg % 180 !== 0;
      const neededW = isRotatedQuarter
        ? basePageHeight
        : spreadMode
          ? BASE_PAGE_WIDTH * 2
          : BASE_PAGE_WIDTH;
      const neededH = isRotatedQuarter
        ? spreadMode
          ? BASE_PAGE_WIDTH * 2
          : BASE_PAGE_WIDTH
        : basePageHeight;

      setZoomPct(
        computeViewportFitZoomPercent({
          mode,
          viewportWidth: el.clientWidth,
          viewportHeight: el.clientHeight,
          contentWidth: neededW,
          contentHeight: neededH,
          paddingX: compactWorkbench ? 48 : 136,
          paddingY: compactWorkbench ? 28 : 40,
          minUsableWidth: compactWorkbench ? 220 : 320,
          minUsableHeight: compactWorkbench ? 240 : 320,
          rounding: 'floor-even',
        }),
      );
    },
    [spreadMode, rotationDeg, basePageHeight, compactWorkbench],
  );

  useEffect(() => {
    if (!autoFit) return;
    computeFitZoom(fitMode);
  }, [autoFit, computeFitZoom, fitMode, sidebarOpen]);

  useEffect(() => {
    if (!autoFit) return;
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      computeFitZoom(fitMode);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [autoFit, computeFitZoom, fitMode]);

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

  const lastHandledTargetSeqRef = useRef(0);
  const jumpToPageIndexRef = useRef(jumpToPageIndex);
  jumpToPageIndexRef.current = jumpToPageIndex;

  useEffect(() => {
    if (
      typeof targetPageNumber === 'number' &&
      Number.isFinite(targetPageNumber) &&
      targetPageNumber >= 1 &&
      targetPageSeq > 0 &&
      targetPageSeq !== lastHandledTargetSeqRef.current
    ) {
      lastHandledTargetSeqRef.current = targetPageSeq;
      jumpToPageIndexRef.current(targetPageNumber - 1);
    }
  }, [targetPageNumber, targetPageSeq]);

  const onActivePagesChangeRef = useRef(onActivePagesChange);
  onActivePagesChangeRef.current = onActivePagesChange;

  useEffect(() => {
    onActivePagesChangeRef.current?.(activePageIndices.map((idx) => idx + 1));
  }, [activePageIndices]);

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

  const {
    fallbackFullscreen,
    effectiveFullscreen,
    toggleFullscreen: handleToggleFullscreen,
  } = useElementFullscreen(rootRef);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 分屏工作台下仅在焦点位于预览区内部时响应快捷键，避免劫持中栏编辑与表单输入（ADR-0190）
      if (compactWorkbench) {
        const root = rootRef.current;
        const activeEl = document.activeElement;
        const eventInRoot =
          root != null &&
          ((e.target instanceof Node && root.contains(e.target)) ||
            (activeEl != null && root.contains(activeEl)));
        if (!eventInRoot) return;
      }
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
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        triggerFlip(1);
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        triggerFlip(-1);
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
  }, [compactWorkbench, goSide, triggerFlip, spreads.length, handleOpenSearch, propertiesOpen]);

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
      downloadBlob(result.blob, pdfFileName);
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
      printPdfBlob(result.blob);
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
  const flipEnterSide: 'left' | 'right' | null =
    flipAnim === 'none'
      ? null
      : openDirection === 'right'
        ? flipAnim === 'next'
          ? 'left'
          : 'right'
        : flipAnim === 'next'
          ? 'right'
          : 'left';
  const flipTransformStyle: React.CSSProperties = {};

  const handleZoomIn = useCallback(() => {
    setAutoFit(false);
    setZoomPct((z) => stepViewportZoomPercent(z, 1));
  }, []);

  const handleZoomOut = useCallback(() => {
    setAutoFit(false);
    setZoomPct((z) => stepViewportZoomPercent(z, -1));
  }, []);

  const handleSetZoom = useCallback((next: number) => {
    setAutoFit(false);
    setZoomPct(clampViewportZoomPercent(next));
  }, []);

  const handleToggleFit = useCallback(() => {
    const next = fitMode === 'page' ? 'width' : 'page';
    setAutoFit(true);
    setFitMode(next);
    computeFitZoom(next);
  }, [fitMode, computeFitZoom]);

  const handleToggleProof = useCallback(() => {
    setShowProofWatermark((v) => !v);
  }, []);

  useImperativeHandle(
    stageHandleRef,
    () => ({
      jumpToPageNumber: (pageNo: number) => jumpToPageIndex(pageNo - 1),
      zoomIn: handleZoomIn,
      zoomOut: handleZoomOut,
      setZoomPct: handleSetZoom,
      toggleFitMode: handleToggleFit,
      toggleSpreadMode: handleToggleSpreadMode,
      toggleProofWatermark: handleToggleProof,
      openSearch: handleOpenSearch,
      toggleFullscreen: () => void handleToggleFullscreen(),
      openProperties: () => setPropertiesOpen(true),
    }),
    [
      jumpToPageIndex,
      handleZoomIn,
      handleZoomOut,
      handleSetZoom,
      handleToggleFit,
      handleToggleSpreadMode,
      handleToggleProof,
      handleOpenSearch,
      handleToggleFullscreen,
    ],
  );

  const onToolbarStateChangeRef = useRef(onToolbarStateChange);
  onToolbarStateChangeRef.current = onToolbarStateChange;

  useEffect(() => {
    onToolbarStateChangeRef.current?.({
      currentPageNumber,
      totalPages: pages.length,
      zoomPct,
      fitMode,
      spreadMode,
      showProofWatermark,
      isFullscreen: effectiveFullscreen,
      sidebarOpen,
    });
  }, [
    currentPageNumber,
    pages.length,
    zoomPct,
    fitMode,
    spreadMode,
    showProofWatermark,
    effectiveFullscreen,
    sidebarOpen,
  ]);

  return (
    <div
      ref={rootRef}
      tabIndex={compactWorkbench ? -1 : undefined}
      data-testid={embedded ? 'book-viewer-reader' : 'unified-pdf-reader'}
      className={`${fallbackFullscreen ? 'fixed inset-0 z-50 h-screen w-screen' : embedded ? 'flex-1 h-full' : 'h-screen w-screen'} flex flex-col bg-[var(--lineage-canvas-bg)] text-foreground overflow-hidden select-none focus:outline-none`}
    >
      {/* Top Toolbar (hidden when hoisted into BookWorkspace 48px single topbar per ADR-0196) */}
      {!hideTopBar && <BookUnifiedReaderTopBar
        title={title}
        specSummary={specSummary}
        readOnlyViewer={readOnlyViewer}
        embedded={embedded}
        compactWorkbench={compactWorkbench}
        onCollapsePreview={onCollapsePreview}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        currentPageNumber={currentPageNumber}
        totalPages={pages.length}
        onJumpToPageNumber={(pageNo) => jumpToPageIndex(pageNo - 1)}
        zoomPct={zoomPct}
        minZoom={DEFAULT_MIN_ZOOM_PERCENT}
        maxZoom={DEFAULT_MAX_ZOOM_PERCENT}
        onZoomIn={() => {
          setAutoFit(false);
          setZoomPct((z) => stepViewportZoomPercent(z, 1));
        }}
        onZoomOut={() => {
          setAutoFit(false);
          setZoomPct((z) => stepViewportZoomPercent(z, -1));
        }}
        onSetZoomPct={(next) => {
          setAutoFit(false);
          setZoomPct(clampViewportZoomPercent(next));
        }}
        fitMode={fitMode}
        onToggleFitMode={() => {
          const next = fitMode === 'page' ? 'width' : 'page';
          setAutoFit(true);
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
        isFullscreen={effectiveFullscreen}
        onToggleFullscreen={() => void handleToggleFullscreen()}
        onOpenProperties={() => setPropertiesOpen(true)}
      />}

      {/* Body: Left Dual-Column Sidebar + Right Theme-Adaptive Stage */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        <BookUnifiedReaderSidebar
          open={sidebarOpen}
          activeTab={sidebarTab}
          onChangeTab={setSidebarTab}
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
          className="relative flex-1 min-w-0 h-full overflow-auto bg-[var(--lineage-canvas-bg)] flex items-center justify-center p-5 sm:p-7"
        >
          {pages.length === 0 ? (
            <div className="text-sm text-muted-foreground">当前文档暂无可预览页面</div>
          ) : (
            <BookFlipReaderSpreadView
              basePageWidth={BASE_PAGE_WIDTH}
              basePageHeight={basePageHeight}
              scale={scale}
              rotationDeg={rotationDeg}
              showProofWatermark={showProofWatermark}
              pages={pages}
              book={book}
              layout={layout}
              resolvedHall={resolvedHall}
              openDirection={openDirection}
              slots={slots}
              spreadMode={spreadMode}
              isCover={currentSpread.isCover}
              isBackCover={currentSpread.isBackCover}
              flipTransformStyle={flipTransformStyle}
              isFlipping={flipAnim !== 'none'}
              flipEnterSide={flipEnterSide}
              flipAnimKey={safeSpreadIdx}
              canGoLeft={canGoLeft}
              canGoRight={canGoRight}
              leftDelta={leftDelta}
              rightDelta={rightDelta}
              onGoSide={goSide}
              onJumpToPageIndex={jumpToPageIndex}
              designMode={designMode}
              canWrite={canWrite}
              selectedComponentId={selectedComponentId}
              onSelectComponent={onSelectComponent}
              onCommitComponentText={onCommitComponentText}
              onHideComponent={onHideComponent}
              onResetComponentStyle={onResetComponentStyle}
              onUpdateComponentBox={onUpdateComponentBox}
              onReorderCanvasWidgets={onReorderCanvasWidgets}
              onCopyCanvasWidget={onCopyCanvasWidget}
            />
          )}

          {/* Toast feedback */}
          {toastMsg && (
            <div
              role="status"
              className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-md bg-popover/95 border border-border text-[13px] text-popover-foreground shadow-lg"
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
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setPropertiesOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg bg-popover border border-border text-popover-foreground shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border/80 flex items-center justify-between">
              <h2 className="text-[14px] font-medium text-foreground">
                文档属性
              </h2>
              <button
                type="button"
                onClick={() => setPropertiesOpen(false)}
                aria-label="关闭文档属性"
                className="h-7 w-7 rounded-full flex items-center justify-center text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <dl className="px-4 py-3.5 space-y-2.5 text-[13px]">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground shrink-0">文档标题</dt>
                <dd className="text-right truncate">{title}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground shrink-0">装帧形式</dt>
                <dd>{specSummary.bindingLabel}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground shrink-0">世系体例</dt>
                <dd>{specSummary.styleLabel}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground shrink-0">纸张规格</dt>
                <dd className="tabular-nums">
                  {specSummary.paperLabel} ({specSummary.dimensionsMm})
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground shrink-0">开本方向</dt>
                <dd>{openDirection === 'right' ? '古籍右开' : '现代左开'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground shrink-0">总页数</dt>
                <dd className="tabular-nums">{pages.length} 页</dd>
              </div>
              {resolvedHall && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground shrink-0">堂号</dt>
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
