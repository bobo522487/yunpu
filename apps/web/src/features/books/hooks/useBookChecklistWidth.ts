import { useCallback, useRef, useState } from 'react';
import { useResizable } from '../../../hooks/useResizable';

const STORAGE_KEY = 'yunpu:book-checklist-width';
export const DEFAULT_BOOK_CHECKLIST_WIDTH = 300;
export const MIN_BOOK_CHECKLIST_WIDTH = 240;
export const MAX_BOOK_CHECKLIST_WIDTH = 420;

function clampWidth(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_BOOK_CHECKLIST_WIDTH;
  return Math.min(
    MAX_BOOK_CHECKLIST_WIDTH,
    Math.max(MIN_BOOK_CHECKLIST_WIDTH, Math.round(raw)),
  );
}

function loadSavedWidth(): number {
  try {
    if (typeof window === 'undefined') return DEFAULT_BOOK_CHECKLIST_WIDTH;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BOOK_CHECKLIST_WIDTH;
    return clampWidth(Number(raw));
  } catch {
    return DEFAULT_BOOK_CHECKLIST_WIDTH;
  }
}

function saveWidth(width: number): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, String(width));
  } catch {
    // 忽略隐私模式下 localStorage 不可用
  }
}

/**
 * 管理谱书工作台左侧常驻目录大纲宽度（默认 300px，240–420px 可拖拽，双击复位）。
 */
export function useBookChecklistWidth() {
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [leftOffset, setLeftOffset] = useState(0);
  const [width, setWidth] = useState<number>(() => loadSavedWidth());

  const handleWidthChange = useCallback((next: number) => {
    const clamped = clampWidth(next);
    setWidth(clamped);
    saveWidth(clamped);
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
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // 忽略异常
    }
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
