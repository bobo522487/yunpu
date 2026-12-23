import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useResizable } from '../../../hooks/useResizable';
import {
  clampPreviewPaneWidth,
  clearSavedPreviewPaneWidth,
  computeIdealSpreadPreviewWidth,
  loadSavedPreviewPaneWidth,
  resolvePreviewPaneBounds,
  savePreviewPaneWidth,
} from '../domain/bookPreviewPaneLayout';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';

/**
 * 管理谱书工作台右侧预览窗的双页贴合默认宽度、桌面端拖拽缩放及 localStorage 持久化。
 */
export function useBookPreviewPaneWidth(
  activeBookId: string,
  paperSize: string | undefined,
) {
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [splitContainerSize, setSplitContainerSize] = useState({
    width: 1280,
    height: 760,
  });
  const [customPreviewWidth, setCustomPreviewWidth] = useState<number | null>(
    () => loadSavedPreviewPaneWidth(),
  );

  useLayoutEffect(() => {
    const el = splitContainerRef.current;
    if (!el) return;
    const update = () => {
      const nextW = Math.round(el.clientWidth);
      const nextH = Math.round(el.clientHeight);
      if (nextW > 0 && nextH > 0) {
        setSplitContainerSize((prev) =>
          prev.width === nextW && prev.height === nextH
            ? prev
            : { width: nextW, height: nextH },
        );
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeBookId]);

  const activePaperMm = useMemo(
    () => resolvePaperDimensionsMm(paperSize),
    [paperSize],
  );
  const bounds = useMemo(
    () => resolvePreviewPaneBounds(splitContainerSize.width),
    [splitContainerSize.width],
  );
  const idealWidth = useMemo(
    () =>
      computeIdealSpreadPreviewWidth({
        containerWidth: splitContainerSize.width,
        containerHeight: splitContainerSize.height,
        paperWidthMm: activePaperMm.widthMm,
        paperHeightMm: activePaperMm.heightMm,
      }),
    [
      splitContainerSize.width,
      splitContainerSize.height,
      activePaperMm.widthMm,
      activePaperMm.heightMm,
    ],
  );
  const width = clampPreviewPaneWidth(
    customPreviewWidth ?? idealWidth,
    splitContainerSize.width,
  );

  const handleWidthChange = useCallback((nextWidth: number) => {
    setCustomPreviewWidth(nextWidth);
    savePreviewPaneWidth(nextWidth);
  }, []);

  const resetWidth = useCallback(() => {
    setCustomPreviewWidth(null);
    clearSavedPreviewPaneWidth();
  }, []);

  const { isResizing, startResizing } = useResizable({
    initialWidth: width,
    minWidth: bounds.minWidth,
    maxWidth: bounds.maxWidth,
    edge: 'right',
    onWidthChange: handleWidthChange,
  });

  return {
    splitContainerRef,
    width,
    bounds,
    isResizing,
    startResizing,
    resetWidth,
  };
}
