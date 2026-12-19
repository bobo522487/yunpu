import {
  useEffect,
  useLayoutEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { Editor } from '@tiptap/react';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import {
  PAGINATED_SHEET_SPEC,
  type PaginatedSheetDimensions,
} from '../extensions/createArticleExtensions';
import {
  computeVerticalLayoutMetrics,
  computeVerticalStackedPageCount,
} from '../domain/articleVerticalLayout';

interface UseWordPaginationSyncOptions {
  editor: Editor | null;
  articleId: string;
  writingMode: ArticleWritingMode;
  isEditorComposingRef: MutableRefObject<boolean>;
  setPaginatedPageCount: Dispatch<SetStateAction<number>>;
  setCurrentPage: Dispatch<SetStateAction<number>>;
  sheetSpec?: PaginatedSheetDimensions;
}

export function useWordPaginationSync({
  editor,
  articleId,
  writingMode,
  isEditorComposingRef,
  setPaginatedPageCount,
  setCurrentPage,
  sheetSpec = PAGINATED_SHEET_SPEC,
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

  // Sync live top-to-bottom page count (PaginationPlus in horizontal, multi-column scrollHeight in vertical)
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

    let rafId = 0;
    let lastObservedHeight = 0;
    let refreshCount = 0;
    const triggerPaginationReflow = () => {
      if (editor.isDestroyed || isEditorComposingRef.current) return;
      const tr = editor.state.tr.setMeta('paginationSync', Date.now());
      tr.setMeta('addToHistory', false);
      editor.view.dispatch(tr);
    };
    const syncHorizontal = () => {
      const count = Math.max(1, root.querySelectorAll('.rm-page-break').length);
      setPaginatedPageCount(count);
      setCurrentPage((prev) => Math.min(prev, count));
    };
    const scheduleHeightCheck = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        syncHorizontal();
        const nextHeight = Math.round(root.scrollHeight);
        if (nextHeight !== lastObservedHeight && refreshCount < 12) {
          lastObservedHeight = nextHeight;
          refreshCount += 1;
          triggerPaginationReflow();
        }
      });
    };
    syncHorizontal();
    // Kick an initial post-layout reflow for long articles after setContent / mount
    scheduleHeightCheck();
    const observer = new MutationObserver(syncHorizontal);
    observer.observe(root, { childList: true, subtree: true });
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            refreshCount = 0;
            scheduleHeightCheck();
          })
        : null;
    resizeObserver?.observe(root);
    const onMediaLoad = (event: Event) => {
      if ((event.target as HTMLElement | null)?.tagName === 'IMG') {
        refreshCount = 0;
        scheduleHeightCheck();
      }
    };
    root.addEventListener('load', onMediaLoad, true);
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        refreshCount = 0;
        scheduleHeightCheck();
      });
    }
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      resizeObserver?.disconnect();
      root.removeEventListener('load', onMediaLoad, true);
    };
  }, [
    editor,
    articleId,
    writingMode,
    isEditorComposingRef,
    setPaginatedPageCount,
    setCurrentPage,
    verticalContentHeight,
    verticalColumnGap,
  ]);
}
