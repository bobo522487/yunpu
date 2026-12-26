import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export const BOOK_PANE_RATIOS_STORAGE_KEY = 'yunpu:book-pane-ratios';

export const DEFAULT_BOOK_LEFT_RATIO = 0.4;
export const DEFAULT_BOOK_RIGHT_RATIO = 0.2;

export const MIN_BOOK_LEFT_RATIO = 0.2;
export const MAX_BOOK_LEFT_RATIO = 0.55;
export const MIN_BOOK_LEFT_PX = 260;

export const MIN_BOOK_RIGHT_RATIO = 0.15;
export const MAX_BOOK_RIGHT_RATIO = 0.35;
export const MIN_BOOK_RIGHT_PX = 240;

export const MIN_BOOK_CENTER_RATIO = 0.25;
export const MIN_BOOK_CENTER_PX = 320;

export const COLLAPSED_BOOK_LEFT_PX = 40;

export interface BookPaneRatios {
  /** 左栏（谱书内容区/目录大纲）占比，0–1 */
  left: number;
  /** 右栏（属性设置区）占比，0–1 */
  right: number;
}

export interface BookPanePixelBounds {
  minPx: number;
  maxPx: number;
}

const FALLBACK_CONTAINER_WIDTH = 1440;

function roundRatio(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * 计算左栏当前容器宽度下的动态像素边界。
 * 保证左栏 >= max(20%, 260px)、<= 55%，且中栏 >= max(25%, 320px)。
 */
export function computeBookLeftPixelBounds(
  containerWidth: number,
  rightRatio: number,
): BookPanePixelBounds {
  const w = Math.max(containerWidth, 1);
  const rightActualPx = Math.max(MIN_BOOK_RIGHT_PX, w * rightRatio);
  const centerFloorPx = Math.max(MIN_BOOK_CENTER_PX, w * MIN_BOOK_CENTER_RATIO);
  const minPx = Math.round(Math.max(MIN_BOOK_LEFT_PX, w * MIN_BOOK_LEFT_RATIO));
  const rawMaxPx = Math.min(w * MAX_BOOK_LEFT_RATIO, w - rightActualPx - centerFloorPx);
  const maxPx = Math.round(Math.max(minPx, rawMaxPx));
  return { minPx, maxPx };
}

/**
 * 计算右栏当前容器宽度下的动态像素边界。
 * 保证右栏 >= max(15%, 240px)、<= 35%，且中栏 >= max(25%, 320px)。
 */
export function computeBookRightPixelBounds(
  containerWidth: number,
  leftRatio: number,
  leftCollapsed: boolean,
): BookPanePixelBounds {
  const w = Math.max(containerWidth, 1);
  const leftActualPx = leftCollapsed
    ? COLLAPSED_BOOK_LEFT_PX
    : Math.max(MIN_BOOK_LEFT_PX, w * leftRatio);
  const centerFloorPx = Math.max(MIN_BOOK_CENTER_PX, w * MIN_BOOK_CENTER_RATIO);
  const minPx = Math.round(Math.max(MIN_BOOK_RIGHT_PX, w * MIN_BOOK_RIGHT_RATIO));
  const rawMaxPx = Math.min(w * MAX_BOOK_RIGHT_RATIO, w - leftActualPx - centerFloorPx);
  const maxPx = Math.round(Math.max(minPx, rawMaxPx));
  return { minPx, maxPx };
}

/**
 * 归一化持久化或外部输入的左右栏比例，确保合法且满足 4:4:2 约束边界。
 */
export function clampBookPaneRatios(
  candidate: Partial<BookPaneRatios> | null | undefined,
): BookPaneRatios {
  const rawLeft =
    typeof candidate?.left === 'number' && Number.isFinite(candidate.left)
      ? candidate.left
      : DEFAULT_BOOK_LEFT_RATIO;
  const rawRight =
    typeof candidate?.right === 'number' && Number.isFinite(candidate.right)
      ? candidate.right
      : DEFAULT_BOOK_RIGHT_RATIO;

  let left = Math.min(MAX_BOOK_LEFT_RATIO, Math.max(MIN_BOOK_LEFT_RATIO, rawLeft));
  let right = Math.min(MAX_BOOK_RIGHT_RATIO, Math.max(MIN_BOOK_RIGHT_RATIO, rawRight));

  const maxCombined = 1 - MIN_BOOK_CENTER_RATIO;
  if (left + right > maxCombined) {
    const excess = left + right - maxCombined;
    const rightSlack = right - MIN_BOOK_RIGHT_RATIO;
    const trimRight = Math.min(rightSlack, excess);
    right -= trimRight;
    left = Math.max(MIN_BOOK_LEFT_RATIO, left - (excess - trimRight));
  }

  return {
    left: roundRatio(left),
    right: roundRatio(right),
  };
}

export function loadPersistedBookPaneRatios(): BookPaneRatios {
  if (typeof window === 'undefined') {
    return { left: DEFAULT_BOOK_LEFT_RATIO, right: DEFAULT_BOOK_RIGHT_RATIO };
  }
  try {
    const raw = window.localStorage.getItem(BOOK_PANE_RATIOS_STORAGE_KEY);
    if (!raw) {
      return { left: DEFAULT_BOOK_LEFT_RATIO, right: DEFAULT_BOOK_RIGHT_RATIO };
    }
    const parsed = JSON.parse(raw) as Partial<BookPaneRatios> | null;
    return clampBookPaneRatios(parsed);
  } catch {
    return { left: DEFAULT_BOOK_LEFT_RATIO, right: DEFAULT_BOOK_RIGHT_RATIO };
  }
}

export function savePersistedBookPaneRatios(ratios: BookPaneRatios): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      BOOK_PANE_RATIOS_STORAGE_KEY,
      JSON.stringify(ratios),
    );
  } catch {
    // 忽略隐私模式或配额异常
  }
}

export function clearPersistedBookPaneRatios(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BOOK_PANE_RATIOS_STORAGE_KEY);
  } catch {
    // 忽略隐私模式或配额异常
  }
}

/**
 * 管理谱书工作台三栏百分比比例（默认 4:4:2：左 40% / 中 40% / 右 20%）。
 * 拖动任意分割线时按容器实时宽度动态夹紧，确保三栏均有可读最小宽度；双击任意分割线复位为 4:4:2。
 */
export function useBookPaneRatios(options: { leftCollapsed: boolean }) {
  const { leftCollapsed } = options;
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [ratios, setRatios] = useState<BookPaneRatios>(() =>
    loadPersistedBookPaneRatios(),
  );
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : FALLBACK_CONTAINER_WIDTH,
  );
  const [resizingSide, setResizingSide] = useState<'left' | 'right' | null>(null);

  const ratiosRef = useRef(ratios);
  useEffect(() => {
    ratiosRef.current = ratios;
  }, [ratios]);

  useEffect(() => {
    const el = splitContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setContainerWidth(Math.round(rect.width));
      }
    };

    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  useEffect(() => {
    if (!resizingSide) {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      return;
    }

    let rafId = 0;

    const handleMouseMove = (e: MouseEvent) => {
      const el = splitContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const w = rect.width;
      if (w <= 0) return;

      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const current = ratiosRef.current;
        if (resizingSide === 'left') {
          const bounds = computeBookLeftPixelBounds(w, current.right);
          const rawPx = e.clientX - rect.left;
          const clampedPx = Math.min(bounds.maxPx, Math.max(bounds.minPx, rawPx));
          const next = clampBookPaneRatios({
            left: clampedPx / w,
            right: current.right,
          });
          setRatios(next);
          savePersistedBookPaneRatios(next);
        } else {
          const bounds = computeBookRightPixelBounds(
            w,
            current.left,
            leftCollapsed,
          );
          const rawPx = rect.right - e.clientX;
          const clampedPx = Math.min(bounds.maxPx, Math.max(bounds.minPx, rawPx));
          const next = clampBookPaneRatios({
            left: current.left,
            right: clampedPx / w,
          });
          setRatios(next);
          savePersistedBookPaneRatios(next);
        }
      });
    };

    const handleMouseUp = () => setResizingSide(null);

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [resizingSide, leftCollapsed]);

  const leftBounds = useMemo(
    () => computeBookLeftPixelBounds(containerWidth, ratios.right),
    [containerWidth, ratios.right],
  );
  const rightBounds = useMemo(
    () => computeBookRightPixelBounds(containerWidth, ratios.left, leftCollapsed),
    [containerWidth, ratios.left, leftCollapsed],
  );

  const leftWidthPx = Math.round(
    Math.max(MIN_BOOK_LEFT_PX, containerWidth * ratios.left),
  );
  const rightWidthPx = Math.round(
    Math.max(MIN_BOOK_RIGHT_PX, containerWidth * ratios.right),
  );

  const startResizingLeft = useCallback(() => setResizingSide('left'), []);
  const startResizingRight = useCallback(() => setResizingSide('right'), []);

  const resetRatios = useCallback(() => {
    const defaults: BookPaneRatios = {
      left: DEFAULT_BOOK_LEFT_RATIO,
      right: DEFAULT_BOOK_RIGHT_RATIO,
    };
    setRatios(defaults);
    clearPersistedBookPaneRatios();
  }, []);

  return {
    splitContainerRef,
    leftRatio: ratios.left,
    rightRatio: ratios.right,
    leftWidthPx,
    rightWidthPx,
    leftMinPx: leftBounds.minPx,
    leftMaxPx: leftBounds.maxPx,
    rightMinPx: rightBounds.minPx,
    rightMaxPx: rightBounds.maxPx,
    isResizingLeft: resizingSide === 'left',
    isResizingRight: resizingSide === 'right',
    startResizingLeft,
    startResizingRight,
    resetRatios,
  };
}
