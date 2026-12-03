import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  ARTICLE_PAGE_SPEC,
  planMeasuredPages,
  type MeasuredBlockInput,
  type MeasuredPagePlan,
} from '../domain/articlePagination';

export const BLOCK_PAGINATION_KEY = new PluginKey<{
  decorations: DecorationSet;
  signature: string;
}>('blockPagination');

export interface BlockPaginationOptions {
  /** Called whenever real DOM-measured page slices change */
  onPlanChange?: (plan: MeasuredPagePlan) => void;
  /** Current writing direction for measuring block advance axis */
  getWritingMode?: () => 'horizontal' | 'vertical';
}

function createPageSpacerElement(
  endedPageNumber: number,
  nextPageNumber: number,
  remainingPx: number,
  isVertical: boolean,
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = isVertical
    ? 'puwen-auto-page-break is-vertical'
    : 'puwen-auto-page-break';
  wrapper.setAttribute('contenteditable', 'false');
  wrapper.setAttribute('data-ended-page', String(endedPageNumber));
  wrapper.setAttribute('data-next-page', String(nextPageNumber));

  const padEnd = document.createElement('div');
  padEnd.className = 'puwen-auto-page-pad-end';
  if (isVertical) {
    padEnd.style.width = `${remainingPx + ARTICLE_PAGE_SPEC.padXPx}px`;
  } else {
    padEnd.style.height = `${remainingPx + ARTICLE_PAGE_SPEC.padYPx}px`;
  }

  const gap = document.createElement('div');
  gap.className = 'puwen-auto-page-gap';
  if (isVertical) {
    gap.style.width = `${ARTICLE_PAGE_SPEC.pageGapPx}px`;
  } else {
    gap.style.height = `${ARTICLE_PAGE_SPEC.pageGapPx}px`;
  }

  const leftTag = document.createElement('span');
  leftTag.textContent = `第 ${endedPageNumber} 页`;
  const rightTag = document.createElement('span');
  rightTag.textContent = `第 ${nextPageNumber} 页`;
  gap.appendChild(leftTag);
  gap.appendChild(rightTag);

  const padStart = document.createElement('div');
  padStart.className = 'puwen-auto-page-pad-start';
  if (isVertical) {
    padStart.style.width = `${ARTICLE_PAGE_SPEC.padXPx}px`;
  } else {
    padStart.style.height = `${ARTICLE_PAGE_SPEC.padYPx}px`;
  }

  wrapper.appendChild(padEnd);
  wrapper.appendChild(gap);
  wrapper.appendChild(padStart);
  return wrapper;
}

/**
 * ProseMirror block-level pagination extension (ADR-0060).
 * Measures top-level DOM block sizes and inserts non-editable page-break
 * Decoration widgets strictly BETWEEN blocks so text lines are never sliced.
 */
export const BlockPagination = Extension.create<BlockPaginationOptions>({
  name: 'blockPagination',

  addOptions() {
    return {
      onPlanChange: undefined,
      getWritingMode: () => 'horizontal',
    };
  },

  addProseMirrorPlugins() {
    const onPlanChange = this.options.onPlanChange;
    const getWritingMode =
      this.options.getWritingMode ?? (() => 'horizontal' as const);

    return [
      new Plugin({
        key: BLOCK_PAGINATION_KEY,
        state: {
          init() {
            return {
              decorations: DecorationSet.empty,
              signature: '',
            };
          },
          apply(tr, prev) {
            const meta = tr.getMeta(BLOCK_PAGINATION_KEY) as
              | { decorations: DecorationSet; signature: string }
              | undefined;
            if (meta) {
              return meta;
            }
            if (tr.docChanged) {
              return {
                decorations: prev.decorations.map(tr.mapping, tr.doc),
                signature: prev.signature,
              };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return BLOCK_PAGINATION_KEY.getState(state)?.decorations;
          },
        },
        view(editorView) {
          let rafId = 0;

          const measureAndPaginate = () => {
            rafId = 0;
            if (editorView.isDestroyed) return;

            const isVertical = getWritingMode() === 'vertical';
            const doc = editorView.state.doc;
            const blocks: MeasuredBlockInput[] = [];
            let idx = 0;

            doc.forEach((node, offset) => {
              const dom = editorView.nodeDOM(offset);
              let sizePx = 28;
              if (dom instanceof HTMLElement) {
                const style = window.getComputedStyle(dom);
                if (isVertical) {
                  const ml = parseFloat(style.marginLeft) || 0;
                  const mr = parseFloat(style.marginRight) || 0;
                  sizePx = dom.getBoundingClientRect().width + ml + mr;
                } else {
                  const mt = parseFloat(style.marginTop) || 0;
                  const mb = parseFloat(style.marginBottom) || 0;
                  sizePx = dom.getBoundingClientRect().height + mt + mb;
                }
              }
              blocks.push({
                index: idx,
                pos: offset,
                type: node.type.name,
                sizePx: Math.max(1, Math.round(sizePx)),
              });
              idx += 1;
            });

            const page1Budget = isVertical
              ? ARTICLE_PAGE_SPEC.innerWidthPx - 64
              : ARTICLE_PAGE_SPEC.innerHeightPx -
                ARTICLE_PAGE_SPEC.page1TitleReservePx;
            const subsequentBudget = isVertical
              ? ARTICLE_PAGE_SPEC.innerWidthPx
              : ARTICLE_PAGE_SPEC.innerHeightPx;

            const plan = planMeasuredPages(blocks, page1Budget, subsequentBudget);
            const signature = `${isVertical ? 'v' : 'h'}:${plan.slices
              .map((s) => `${s.startBlockIndex}-${s.endBlockIndex}`)
              .join(',')}:${plan.spacers
              .map((sp) => `${sp.beforePos}@${sp.remainingPx}`)
              .join(',')}`;

            const prev = BLOCK_PAGINATION_KEY.getState(editorView.state);
            if (prev?.signature === signature) return;

            const widgets = plan.spacers.map((sp) =>
              Decoration.widget(
                sp.beforePos,
                () =>
                  createPageSpacerElement(
                    sp.endedPageNumber,
                    sp.nextPageNumber,
                    sp.remainingPx,
                    isVertical,
                  ),
                {
                  side: -1,
                  ignoreSelection: true,
                  key: `pg-break-${sp.endedPageNumber}-${sp.beforePos}`,
                },
              ),
            );

            const decorations = DecorationSet.create(doc, widgets);
            const tr = editorView.state.tr
              .setMeta(BLOCK_PAGINATION_KEY, { decorations, signature })
              .setMeta('addToHistory', false);
            editorView.dispatch(tr);
            onPlanChange?.(plan);
          };

          const schedule = () => {
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(measureAndPaginate);
          };

          let ro: ResizeObserver | null = null;
          if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(() => schedule());
            ro.observe(editorView.dom);
          }

          let lastWritingMode = getWritingMode();
          schedule();

          return {
            update(view, prevState) {
              const currentMode = getWritingMode();
              if (!view.state.doc.eq(prevState.doc) || currentMode !== lastWritingMode) {
                lastWritingMode = currentMode;
                schedule();
              }
            },
            destroy() {
              if (rafId) cancelAnimationFrame(rafId);
              ro?.disconnect();
            },
          };
        },
      }),
    ];
  },
});
