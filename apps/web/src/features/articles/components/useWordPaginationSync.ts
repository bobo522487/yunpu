import {
  useEffect,
  useLayoutEffect,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { Editor } from '@tiptap/react';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import {
  DEFAULT_ARTICLE_SHEET_SPEC,
  type PaginatedSheetDimensions,
} from '../domain/articleBookLayout';
import { getStablePaginationPageCount } from '../extensions/StablePaginationPlus';
import {
  computeVerticalLayoutMetrics,
  computeVerticalStackedPageCount,
} from '../domain/articleVerticalLayout';

interface UseWordPaginationSyncOptions {
  editor: Editor | null;
  articleId: string;
  writingMode: ArticleWritingMode;
  setPaginatedPageCount: Dispatch<SetStateAction<number>>;
  setCurrentPage: Dispatch<SetStateAction<number>>;
  sheetSpec?: PaginatedSheetDimensions;
}

export function useWordPaginationSync({
  editor,
  articleId,
  writingMode,
  setPaginatedPageCount,
  setCurrentPage,
  sheetSpec = DEFAULT_ARTICLE_SHEET_SPEC,
}: UseWordPaginationSyncOptions): void {
  const verticalMetrics = computeVerticalLayoutMetrics(sheetSpec);
  const verticalContentHeight = verticalMetrics.contentHeight;
  const verticalColumnGap = verticalMetrics.columnGap;

  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const isVert = writingMode === 'vertical';
    editor.view.dom.classList.toggle('is-vertical', isVert);
    // In vertical mode, CSS Multi-column along the vertical-rl inline axis handles
    // native top-to-bottom pagination; disable PaginationPlus float spacers so
    // they do not conflict with vertical-rl columns (ADR-0067 rev3).
    const cmds = editor.commands as unknown as {
      enablePagination?: () => boolean;
      disablePagination?: () => boolean;
    };
    if (isVert) {
      cmds.disablePagination?.();
    } else {
      cmds.enablePagination?.();
    }
  }, [editor, writingMode]);

  // Sync live top-to-bottom page count:
  // - Vertical: CSS Multi-column scrollHeight observer
  // - Horizontal: thin React adapter over StablePaginationPlus's authoritative pageCount
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const root = editor.view.dom;

    if (writingMode === 'vertical') {
      let rafId = 0;
      const syncVertical = () => {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          if (editor.isDestroyed) return;
          const count = computeVerticalStackedPageCount(
            root.scrollHeight,
            verticalContentHeight,
            verticalColumnGap,
          );
          setPaginatedPageCount(count);
          setCurrentPage((prev) => Math.min(prev, count));
        });
      };
      syncVertical();
      const mutationObserver = new MutationObserver(syncVertical);
      mutationObserver.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      const resizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(syncVertical)
          : null;
      resizeObserver?.observe(root);
      editor.on('update', syncVertical);
      return () => {
        cancelAnimationFrame(rafId);
        mutationObserver.disconnect();
        resizeObserver?.disconnect();
        editor.off('update', syncVertical);
      };
    }

    let lastSyncedCount = -1;
    const syncHorizontal = () => {
      if (editor.isDestroyed) return;
      const count = getStablePaginationPageCount(editor.state);
      if (count === lastSyncedCount) return;
      lastSyncedCount = count;
      setPaginatedPageCount(count);
      setCurrentPage((prev) => Math.min(prev, count));
    };

    syncHorizontal();
    editor.on('transaction', syncHorizontal);

    return () => {
      editor.off('transaction', syncHorizontal);
    };
  }, [
    editor,
    articleId,
    writingMode,
    setPaginatedPageCount,
    setCurrentPage,
    verticalContentHeight,
    verticalColumnGap,
  ]);
}
