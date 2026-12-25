import { useCallback, useRef, useState } from 'react';
import { useResizable } from '../../../hooks/useResizable';

const SETTINGS_STORAGE_KEY = 'yunpu:book-edit-pane-width';
const ARTICLE_STORAGE_KEY = 'yunpu:book-article-edit-width';

export const DEFAULT_SETTINGS_EDIT_WIDTH = 400;
export const MIN_SETTINGS_EDIT_WIDTH = 320;
export const MAX_SETTINGS_EDIT_WIDTH = 560;

export const DEFAULT_ARTICLE_EDIT_WIDTH = 580;
export const MIN_ARTICLE_EDIT_WIDTH = 440;
export const MAX_ARTICLE_EDIT_WIDTH = 960;

export const WIDE_SPLIT_BREAKPOINT_PX = 1600;

function clamp(raw: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

function loadWidth(key: string, min: number, max: number, fallback: number): number {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return clamp(Number(raw), min, max, fallback);
  } catch {
    return fallback;
  }
}

function saveWidth(key: string, value: number): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, String(value));
  } catch {
    // 忽略隐私模式下 localStorage 不可用
  }
}

/**
 * 解析分屏预览面板是否默认展开（ADR-0190）：
 * - 非谱文节点（设置 / 章节 / 支系 / 空白衬页）：始终默认展开右侧单页预览；
 * - 谱文节点：仅在宽屏（>=1600px）默认展开，中窄屏默认收起以保编辑宽度。
 */
export function resolveBookSplitPreviewOpen(params: {
  isArticle: boolean;
  isWideViewport: boolean;
  articleOverride: boolean | null;
  settingsOpen: boolean;
}): boolean {
  if (params.isArticle) {
    return params.articleOverride ?? params.isWideViewport;
  }
  return params.settingsOpen;
}

/**
 * 管理谱书工作台中栏「编辑区」可拖拽宽度（按设置态 / 谱文态分别持久化）。
 */
export function useBookEditPaneWidth(isArticle: boolean) {
  const editPaneContainerRef = useRef<HTMLDivElement | null>(null);
  const [leftOffset, setLeftOffset] = useState(0);
  const [settingsWidth, setSettingsWidth] = useState<number>(() =>
    loadWidth(
      SETTINGS_STORAGE_KEY,
      MIN_SETTINGS_EDIT_WIDTH,
      MAX_SETTINGS_EDIT_WIDTH,
      DEFAULT_SETTINGS_EDIT_WIDTH,
    ),
  );
  const [articleWidth, setArticleWidth] = useState<number>(() =>
    loadWidth(
      ARTICLE_STORAGE_KEY,
      MIN_ARTICLE_EDIT_WIDTH,
      MAX_ARTICLE_EDIT_WIDTH,
      DEFAULT_ARTICLE_EDIT_WIDTH,
    ),
  );

  const activeMin = isArticle ? MIN_ARTICLE_EDIT_WIDTH : MIN_SETTINGS_EDIT_WIDTH;
  const activeMax = isArticle ? MAX_ARTICLE_EDIT_WIDTH : MAX_SETTINGS_EDIT_WIDTH;
  const activeDefault = isArticle
    ? DEFAULT_ARTICLE_EDIT_WIDTH
    : DEFAULT_SETTINGS_EDIT_WIDTH;
  const activeWidth = isArticle ? articleWidth : settingsWidth;

  const handleWidthChange = useCallback(
    (next: number) => {
      if (isArticle) {
        const clamped = clamp(
          next,
          MIN_ARTICLE_EDIT_WIDTH,
          MAX_ARTICLE_EDIT_WIDTH,
          DEFAULT_ARTICLE_EDIT_WIDTH,
        );
        setArticleWidth(clamped);
        saveWidth(ARTICLE_STORAGE_KEY, clamped);
      } else {
        const clamped = clamp(
          next,
          MIN_SETTINGS_EDIT_WIDTH,
          MAX_SETTINGS_EDIT_WIDTH,
          DEFAULT_SETTINGS_EDIT_WIDTH,
        );
        setSettingsWidth(clamped);
        saveWidth(SETTINGS_STORAGE_KEY, clamped);
      }
    },
    [isArticle],
  );

  const { isResizing, startResizing: rawStartResizing } = useResizable({
    initialWidth: activeWidth,
    minWidth: activeMin,
    maxWidth: activeMax,
    edge: 'left',
    leftOffset,
    onWidthChange: handleWidthChange,
  });

  const startResizing = useCallback(() => {
    const rect = editPaneContainerRef.current?.getBoundingClientRect();
    setLeftOffset(rect ? Math.round(rect.left) : 0);
    rawStartResizing();
  }, [rawStartResizing]);

  const resetWidth = useCallback(() => {
    const storageKey = isArticle ? ARTICLE_STORAGE_KEY : SETTINGS_STORAGE_KEY;
    if (isArticle) {
      setArticleWidth(DEFAULT_ARTICLE_EDIT_WIDTH);
    } else {
      setSettingsWidth(DEFAULT_SETTINGS_EDIT_WIDTH);
    }
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(storageKey);
      }
    } catch {
      // 忽略异常
    }
  }, [isArticle]);

  return {
    editPaneContainerRef,
    width: activeWidth,
    defaultWidth: activeDefault,
    minWidth: activeMin,
    maxWidth: activeMax,
    isResizing,
    startResizing,
    resetWidth,
  };
}
