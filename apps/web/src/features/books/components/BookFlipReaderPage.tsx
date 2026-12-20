import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';
import { useProjectQuery } from '../../dashboard/queries';
import { useBookEditionQuery, useBooksQuery } from '../queries';
import {
  buildFlipSpreads,
  extractFlipReaderToc,
  findSpreadIndexForPage,
  resolveDirectionStep,
  resolveSpreadVisualSlots,
  type BookOpenDirection,
} from '../domain/bookFlipReaderModel';
import { resolveBookLayoutOptions } from '../domain/bookLayoutPresets';
import { generateBookPdfBlob } from '../domain/bookPdfGenerator';
import type { BookEdition, BookRecord } from '../types';
import {
  BookFlipReaderFooter,
  BookFlipReaderHeader,
  BookFlipReaderTocDrawer,
} from './BookFlipReaderBars';
import { BookFlipReaderSpreadView } from './BookFlipReaderSpreadView';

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
    () => buildFlipSpreads(pages.length, spreadMode, pages),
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
    const anchorPage =
      currentSpread.indices.find((i): i is number => typeof i === 'number') ??
      0;
    const nextSpreadMode = !spreadMode;
    const nextSpreads = buildFlipSpreads(pages.length, nextSpreadMode, pages);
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
    if (pg?.type === 'cover_inside') return `第 ${idx + 1} 页（封面内页）`;
    if (pg?.type === 'title_page') return `第 ${idx + 1} 页（扉页）`;
    if (pg?.type === 'copyright') return `第 ${idx + 1} 页（版权）`;
    if (pg?.type === 'cover') return `第 ${idx + 1} 页（封面）`;
    if (pg?.type === 'blank_spacer') return `第 ${idx + 1} 页（空白衬页）`;
    if (pg?.type === 'back_cover_inside') return `第 ${idx + 1} 页（封底内页）`;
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

  const downloadPct =
    downloadProgress && downloadProgress.total > 0
      ? Math.round((downloadProgress.current / downloadProgress.total) * 100)
      : null;

  return (
    <div
      data-testid="book-flip-reader-page"
      className="h-screen w-screen flex flex-col overflow-hidden bg-[#1e1b18] text-stone-100 select-none"
    >
      <BookFlipReaderHeader
        bookName={book.bookName}
        edition={edition}
        openDirection={openDirection}
        tocOpen={tocOpen}
        onToggleToc={() => setTocOpen((v) => !v)}
        toastMsg={toastMsg}
        spreadMode={spreadMode}
        onToggleSpreadMode={handleToggleSpreadMode}
        zoomPct={zoomPct}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        onZoomOut={() => setZoomPct((z) => Math.max(MIN_ZOOM, z - 10))}
        onZoomIn={() => setZoomPct((z) => Math.min(MAX_ZOOM, z + 10))}
        onFitToViewport={fitToViewport}
        downloadingPdf={downloadingPdf}
        downloadPct={downloadPct}
        onDownloadPdf={() => void handleDownloadPdf()}
      />

      {/* Main Body */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {tocOpen && (
          <BookFlipReaderTocDrawer
            tocItems={tocItems}
            currentSpreadIndices={currentSpread.indices}
            onJumpToPageIndex={jumpToPageIndex}
            onClose={() => setTocOpen(false)}
          />
        )}

        {/* Reading Stage */}
        <div
          ref={stageRef}
          className="flex-1 min-w-0 min-h-0 relative flex items-center justify-center overflow-auto p-4 md:p-6"
          style={{ perspective: '2200px' }}
        >
          <BookFlipReaderSpreadView
            basePageWidth={BASE_PAGE_WIDTH}
            basePageHeight={BASE_PAGE_HEIGHT}
            scale={scale}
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
        </div>
      </div>

      <BookFlipReaderFooter
        pageRangeLabel={pageRangeLabel}
        totalPages={pages.length}
        jumpInput={jumpInput}
        jumpPlaceholder={String((numericSpreadPages[0] ?? 0) + 1)}
        onJumpInputChange={setJumpInput}
        onJumpSubmit={handleJumpSubmit}
      />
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
  const { data: edition = null, isLoading: editionLoading } =
    useBookEditionQuery(projectId, bookId, editionId);

  const book = useMemo(
    () => books.find((b) => b.id === bookId) ?? null,
    [books, bookId],
  );

  if (booksLoading || editionLoading) {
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
