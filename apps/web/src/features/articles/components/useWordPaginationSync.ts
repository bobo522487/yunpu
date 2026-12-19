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
  PAGINATION_RESET_META_KEY,
  PAGINATION_SYNC_META_KEY,
} from '../extensions/StablePaginationPlus';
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

const MAX_SYNC_REFLOWS = 6;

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
    let mediaRafId = 0;
    let lastObservedHeight = 0;
    let prevObservedHeight = 0;
    let refreshCount = 0;
    let heightOscillationLocked = false;
    const loadedImageSrcs = new WeakMap<HTMLImageElement, string>();

    const resetReflowBudget = (alsoResetPluginGuard = false) => {
      refreshCount = 0;
      heightOscillationLocked = false;
      prevObservedHeight = 0;
      if (alsoResetPluginGuard && !editor.isDestroyed && !isEditorComposingRef.current) {
        const resetTr = editor.state.tr.setMeta(PAGINATION_RESET_META_KEY, true);
        resetTr.setMeta('addToHistory', false);
        editor.view.dispatch(resetTr);
      }
    };

    const triggerPaginationReflow = () => {
      if (editor.isDestroyed || isEditorComposingRef.current) return;
      const tr = editor.state.tr.setMeta(PAGINATION_SYNC_META_KEY, Date.now());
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
        if (heightOscillationLocked) return;
        const nextHeight = Math.round(root.scrollHeight);
        if (nextHeight !== lastObservedHeight && refreshCount < MAX_SYNC_REFLOWS) {
          // Detect H1 -> H2 -> H1 height bounce and lock immediately (ADR-0133)
          if (
            prevObservedHeight > 0 &&
            Math.abs(nextHeight - prevObservedHeight) <= 4 &&
            Math.abs(nextHeight - lastObservedHeight) > 4
          ) {
            heightOscillationLocked = true;
            return;
          }
          prevObservedHeight = lastObservedHeight;
          lastObservedHeight = nextHeight;
          refreshCount += 1;
          triggerPaginationReflow();
        }
      });
    };

    syncHorizontal();
    // Kick an initial post-layout reflow for long articles after setContent / mount
    scheduleHeightCheck();

    const handleDocUpdate = () => {
      resetReflowBudget(false);
      scheduleHeightCheck();
    };
    editor.on('update', handleDocUpdate);

    const observer = new MutationObserver(syncHorizontal);
    observer.observe(root, { childList: true, subtree: true });

    // ResizeObserver MUST NOT reset refreshCount; otherwise reflow-induced height
    // changes re-arm the loop indefinitely (ADR-0133).
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            scheduleHeightCheck();
          })
        : null;
    resizeObserver?.observe(root);

    // Coalesce concurrent image load events into a single post-load reflow
    const onMediaLoad = (event: Event) => {
      const target = event.target as HTMLImageElement | null;
      if (!target || target.tagName !== 'IMG') return;
      const src = target.currentSrc || target.src || '';
      if (loadedImageSrcs.get(target) === src) return;
      loadedImageSrcs.set(target, src);
      cancelAnimationFrame(mediaRafId);
      mediaRafId = requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        resetReflowBudget(true);
        scheduleHeightCheck();
      });
    };
    root.addEventListener('load', onMediaLoad, true);

    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        if (editor.isDestroyed) return;
        resetReflowBudget(true);
        scheduleHeightCheck();
      });
    }

    return () => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(mediaRafId);
      editor.off('update', handleDocUpdate);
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
