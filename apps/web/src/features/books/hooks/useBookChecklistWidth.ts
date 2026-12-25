import { useCallback, useRef, useState } from 'react';
import { useResizable } from '../../../hooks/useResizable';
import {
  clampPaneWidth,
  clearPersistedPaneWidth,
  loadPersistedPaneWidth,
  savePersistedPaneWidth,
} from './persistedPaneWidth';

const STORAGE_KEY = 'yunpu:book-checklist-width';
export const DEFAULT_BOOK_CHECKLIST_WIDTH = 260;
export const MIN_BOOK_CHECKLIST_WIDTH = 220;
export const MAX_BOOK_CHECKLIST_WIDTH = 380;

/**
 * 管理谱书工作台左侧常驻目录大纲宽度（默认 260px，220–380px 可拖拽，双击复位）。
 */
export function useBookChecklistWidth() {
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [leftOffset, setLeftOffset] = useState(0);
  const [width, setWidth] = useState<number>(() =>
    loadPersistedPaneWidth(
      STORAGE_KEY,
      MIN_BOOK_CHECKLIST_WIDTH,
      MAX_BOOK_CHECKLIST_WIDTH,
      DEFAULT_BOOK_CHECKLIST_WIDTH,
    ),
  );

  const handleWidthChange = useCallback((next: number) => {
    const clamped = clampPaneWidth(
      next,
      MIN_BOOK_CHECKLIST_WIDTH,
      MAX_BOOK_CHECKLIST_WIDTH,
      DEFAULT_BOOK_CHECKLIST_WIDTH,
    );
    setWidth(clamped);
    savePersistedPaneWidth(STORAGE_KEY, clamped);
  }, []);

  const {
    isResizing,
    startResizing: rawStartResizing,
    setWidth: setResizableWidth,
  } = useResizable({
    initialWidth: width,
    minWidth: MIN_BOOK_CHECKLIST_WIDTH,
    maxWidth: MAX_BOOK_CHECKLIST_WIDTH,
    edge: 'left',
    leftOffset,
    onWidthChange: handleWidthChange,
  });

  const startResizing = useCallback(() => {
    const rect = splitContainerRef.current?.getBoundingClientRect();
    setLeftOffset(rect ? Math.round(rect.left) : 0);
    rawStartResizing();
  }, [rawStartResizing]);

  const resetWidth = useCallback(() => {
    setResizableWidth(DEFAULT_BOOK_CHECKLIST_WIDTH);
    clearPersistedPaneWidth(STORAGE_KEY);
  }, [setResizableWidth]);

  return {
    splitContainerRef,
    width,
    minWidth: MIN_BOOK_CHECKLIST_WIDTH,
    maxWidth: MAX_BOOK_CHECKLIST_WIDTH,
    isResizing,
    startResizing,
    resetWidth,
  };
}
