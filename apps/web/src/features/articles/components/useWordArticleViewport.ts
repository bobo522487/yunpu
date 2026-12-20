import {
  useCallback,
  useEffect,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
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
}

export function useWordArticleViewport({
  editorRootRef,
  scrollContainerRef,
  paginatedPageCount,
  setCurrentPage,
  sheetSpec = DEFAULT_ARTICLE_SHEET_SPEC,
}: UseWordArticleViewportOptions) {
  const [zoomPercent, setZoomPercent] = useState<number>(125);
  const [fitMode, setFitMode] = useState<ZoomFitMode>('custom');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState<boolean>(false);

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

  // Sync browser native fullscreen state
  useEffect(() => {
    const onFullscreenChange = () => {
      const active = document.fullscreenElement === editorRootRef.current;
      setIsFullscreen(active);
      if (active) setFallbackFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [editorRootRef]);

  // ESC exits fallback fullscreen
  useEffect(() => {
    if (!fallbackFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFallbackFullscreen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [fallbackFullscreen]);

  const handleToggleFullscreen = useCallback(async () => {
    const root = editorRootRef.current;
    if (!root) return;

    if (document.fullscreenElement === root) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsFullscreen(false);
      }
      return;
    }

    if (fallbackFullscreen) {
      setFallbackFullscreen(false);
      return;
    }

    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen();
        return;
      } catch {
        // Fall through to viewport fixed-inset fullscreen
      }
    }
    setFallbackFullscreen(true);
  }, [editorRootRef, fallbackFullscreen]);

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
    effectiveFullscreen: isFullscreen || fallbackFullscreen,
    handleToggleFullscreen,
    handleChangeZoomPercent,
    handleSelectFitMode,
    handleCanvasScroll,
  };
}
