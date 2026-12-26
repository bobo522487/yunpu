import { useCallback, useRef, useState } from 'react';
import { useResizable } from '../../../hooks/useResizable';
import {
  clampPaneWidth,
  clearPersistedPaneWidth,
  loadPersistedPaneWidth,
  savePersistedPaneWidth,
} from './persistedPaneWidth';

const SETTINGS_STORAGE_KEY = 'yunpu:book-edit-pane-width';
const ARTICLE_STORAGE_KEY = 'yunpu:book-article-edit-width';
const INSPECTOR_STORAGE_KEY = 'yunpu:book-inspector-pane-width';

export const DEFAULT_SETTINGS_EDIT_WIDTH = 400;
export const MIN_SETTINGS_EDIT_WIDTH = 320;
export const MAX_SETTINGS_EDIT_WIDTH = 560;

export const DEFAULT_ARTICLE_EDIT_WIDTH = 580;
export const MIN_ARTICLE_EDIT_WIDTH = 440;
export const MAX_ARTICLE_EDIT_WIDTH = 960;

export const DEFAULT_INSPECTOR_WIDTH = 340;
export const MIN_INSPECTOR_WIDTH = 280;
export const MAX_INSPECTOR_WIDTH = 480;

export const WIDE_SPLIT_BREAKPOINT_PX = 1600;

export interface UseBookEditPaneWidthOptions {
  /** 面板所在侧边：'left'（默认，样式工作台等）或 'right'（ADR-0196 右侧属性检查器） */
  edge?: 'left' | 'right';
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
 * 管理谱书工作台编辑/属性检查器可拖拽宽度（按模式持久化）。
 */
export function useBookEditPaneWidth(
  isArticle: boolean,
  options: UseBookEditPaneWidthOptions = {},
) {
  const edge = options.edge ?? 'left';
  const isRightInspector = edge === 'right';
  const editPaneContainerRef = useRef<HTMLDivElement | null>(null);
  const [leftOffset, setLeftOffset] = useState(0);

  const [inspectorWidth, setInspectorWidth] = useState<number>(() =>
    loadPersistedPaneWidth(
      INSPECTOR_STORAGE_KEY,
      MIN_INSPECTOR_WIDTH,
      MAX_INSPECTOR_WIDTH,
      DEFAULT_INSPECTOR_WIDTH,
    ),
  );
  const [settingsWidth, setSettingsWidth] = useState<number>(() =>
    loadPersistedPaneWidth(
      SETTINGS_STORAGE_KEY,
      MIN_SETTINGS_EDIT_WIDTH,
      MAX_SETTINGS_EDIT_WIDTH,
      DEFAULT_SETTINGS_EDIT_WIDTH,
    ),
  );
  const [articleWidth, setArticleWidth] = useState<number>(() =>
    loadPersistedPaneWidth(
      ARTICLE_STORAGE_KEY,
      MIN_ARTICLE_EDIT_WIDTH,
      MAX_ARTICLE_EDIT_WIDTH,
      DEFAULT_ARTICLE_EDIT_WIDTH,
    ),
  );

  const activeMin = isRightInspector
    ? MIN_INSPECTOR_WIDTH
    : isArticle
      ? MIN_ARTICLE_EDIT_WIDTH
      : MIN_SETTINGS_EDIT_WIDTH;
  const activeMax = isRightInspector
    ? MAX_INSPECTOR_WIDTH
    : isArticle
      ? MAX_ARTICLE_EDIT_WIDTH
      : MAX_SETTINGS_EDIT_WIDTH;
  const activeDefault = isRightInspector
    ? DEFAULT_INSPECTOR_WIDTH
    : isArticle
      ? DEFAULT_ARTICLE_EDIT_WIDTH
      : DEFAULT_SETTINGS_EDIT_WIDTH;
  const activeWidth = isRightInspector
    ? inspectorWidth
    : isArticle
      ? articleWidth
      : settingsWidth;

  const handleWidthChange = useCallback(
    (next: number) => {
      if (isRightInspector) {
        const clamped = clampPaneWidth(
          next,
          MIN_INSPECTOR_WIDTH,
          MAX_INSPECTOR_WIDTH,
          DEFAULT_INSPECTOR_WIDTH,
        );
        setInspectorWidth(clamped);
        savePersistedPaneWidth(INSPECTOR_STORAGE_KEY, clamped);
        return;
      }
      if (isArticle) {
        const clamped = clampPaneWidth(
          next,
          MIN_ARTICLE_EDIT_WIDTH,
          MAX_ARTICLE_EDIT_WIDTH,
          DEFAULT_ARTICLE_EDIT_WIDTH,
        );
        setArticleWidth(clamped);
        savePersistedPaneWidth(ARTICLE_STORAGE_KEY, clamped);
      } else {
        const clamped = clampPaneWidth(
          next,
          MIN_SETTINGS_EDIT_WIDTH,
          MAX_SETTINGS_EDIT_WIDTH,
          DEFAULT_SETTINGS_EDIT_WIDTH,
        );
        setSettingsWidth(clamped);
        savePersistedPaneWidth(SETTINGS_STORAGE_KEY, clamped);
      }
    },
    [isRightInspector, isArticle],
  );

  const { isResizing, startResizing: rawStartResizing } = useResizable({
    initialWidth: activeWidth,
    minWidth: activeMin,
    maxWidth: activeMax,
    edge,
    leftOffset,
    onWidthChange: handleWidthChange,
  });

  const startResizing = useCallback(() => {
    if (!isRightInspector) {
      const rect = editPaneContainerRef.current?.getBoundingClientRect();
      setLeftOffset(rect ? Math.round(rect.left) : 0);
    }
    rawStartResizing();
  }, [isRightInspector, rawStartResizing]);

  const resetWidth = useCallback(() => {
    if (isRightInspector) {
      setInspectorWidth(DEFAULT_INSPECTOR_WIDTH);
      clearPersistedPaneWidth(INSPECTOR_STORAGE_KEY);
      return;
    }
    const storageKey = isArticle ? ARTICLE_STORAGE_KEY : SETTINGS_STORAGE_KEY;
    if (isArticle) {
      setArticleWidth(DEFAULT_ARTICLE_EDIT_WIDTH);
    } else {
      setSettingsWidth(DEFAULT_SETTINGS_EDIT_WIDTH);
    }
    clearPersistedPaneWidth(storageKey);
  }, [isRightInspector, isArticle]);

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
