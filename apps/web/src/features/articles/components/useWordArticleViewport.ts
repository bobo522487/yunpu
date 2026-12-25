import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { useElementFullscreen } from '../../../hooks/useElementFullscreen';
import {
  clampZoomPercent,
  computeCurrentPageFromScroll,
  computeFitZoomPercent,
  type ZoomFitMode,
} from '../domain/articleZoom';
import {
  DEFAULT_ARTICLE_SHEET_SPEC,
  type PaginatedSheetDimensions,
} from '../domain/articleBookLayout';

interface UseWordArticleViewportOptions {
  editorRootRef: RefObject<HTMLDivElement | null>;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  paginatedPageCount: number;
  setCurrentPage: Dispatch<SetStateAction<number>>;
  sheetSpec?: PaginatedSheetDimensions;
  defaultFitMode?: ZoomFitMode;
}

export function useWordArticleViewport({
  editorRootRef,
  scrollContainerRef,
  paginatedPageCount,
  setCurrentPage,
  sheetSpec = DEFAULT_ARTICLE_SHEET_SPEC,
  defaultFitMode = 'custom',
}: UseWordArticleViewportOptions) {
  const [zoomPercent, setZoomPercent] = useState<number>(125);
  const [fitMode, setFitMode] = useState<ZoomFitMode>(defaultFitMode);
  const {
    fallbackFullscreen,
    effectiveFullscreen,
    toggleFullscreen: handleToggleFullscreen,
  } = useElementFullscreen(editorRootRef);

  const recomputeFitZoom = useCallback(
    (mode: Exclude<ZoomFitMode, 'custom'>) => {
      const el = scrollContainerRef.current;
      if (!el) return;
      const next = computeFitZoomPercent(
        mode,
        {
          width: el.clientWidth,
          height: el.clientHeight,
        },
        sheetSpec,
      );
      setZoomPercent(next);
    },
    [scrollContainerRef, sheetSpec],
  );

  // Compute initial fit zoom before first paint when defaultFitMode is non-custom
  useLayoutEffect(() => {
    if (fitMode === 'custom') return;
    recomputeFitZoom(fitMode);
  }, [fitMode, recomputeFitZoom]);

  // Keep fitMode synced when viewport resizes or sheet dimensions change
  useEffect(() => {
    if (fitMode === 'custom') return;
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      recomputeFitZoom(fitMode);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitMode, recomputeFitZoom, scrollContainerRef]);

  const handleChangeZoomPercent = useCallback((nextPercent: number) => {
    setFitMode('custom');
    setZoomPercent(clampZoomPercent(nextPercent));
  }, []);

  const handleSelectFitMode = useCallback(
    (mode: Exclude<ZoomFitMode, 'custom'>) => {
      setFitMode(mode);
      recomputeFitZoom(mode);
    },
    [recomputeFitZoom],
  );

  const handleCanvasScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCurrentPage(
      computeCurrentPageFromScroll(
        el.scrollTop,
        zoomPercent,
        paginatedPageCount,
        sheetSpec,
      ),
    );
  }, [
    scrollContainerRef,
    setCurrentPage,
    zoomPercent,
    paginatedPageCount,
    sheetSpec,
  ]);

  return {
    zoomPercent,
    zoom: zoomPercent / 100,
    fitMode,
    fallbackFullscreen,
    effectiveFullscreen,
    handleToggleFullscreen,
    handleChangeZoomPercent,
    handleSelectFitMode,
    handleCanvasScroll,
  };
}
