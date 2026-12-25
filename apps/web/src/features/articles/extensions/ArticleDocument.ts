import { Node } from '@tiptap/core';
import type { ArticleWritingModeOverride } from '@yunpu/shared';

export type ArticleWritingMode = 'horizontal' | 'vertical';
export type { ArticleWritingModeOverride };

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    articleDocument: {
      setWritingMode: (mode: ArticleWritingMode) => ReturnType;
      setWritingModeOverride: (override: ArticleWritingModeOverride) => ReturnType;
    };
  }
}

/**
 * Custom TipTap root `doc` node that persists `writingModeOverride`
 * ('horizontal' | 'vertical' | null) alongside legacy `writingMode` directly
 * inside `contentJson.attrs` (zero backend schema migration required, ADR-0060 / ADR-0185).
 */
export const ArticleDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'block+',

  addAttributes() {
    return {
      writingMode: {
        default: 'horizontal' as ArticleWritingMode,
        parseHTML: (el) =>
          el.getAttribute('data-writing-mode') === 'vertical'
            ? 'vertical'
            : 'horizontal',
        renderHTML: (attrs) =>
          attrs.writingMode === 'vertical'
            ? { 'data-writing-mode': 'vertical' }
            : {},
      },
      writingModeOverride: {
        default: null as ArticleWritingModeOverride,
        parseHTML: (el) => {
          const val = el.getAttribute('data-writing-mode-override');
          return val === 'horizontal' || val === 'vertical' ? val : null;
        },
        renderHTML: (attrs) =>
          attrs.writingModeOverride === 'horizontal' ||
          attrs.writingModeOverride === 'vertical'
            ? { 'data-writing-mode-override': attrs.writingModeOverride }
            : {},
      },
    };
  },

  addCommands() {
    return {
      setWritingMode:
        (mode: ArticleWritingMode) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setDocAttribute('writingModeOverride', mode);
            tr.setDocAttribute('writingMode', mode);
            dispatch(tr);
          }
          return true;
        },
      setWritingModeOverride:
        (override: ArticleWritingModeOverride) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setDocAttribute('writingModeOverride', override);
            tr.setDocAttribute('writingMode', override ?? 'horizontal');
            dispatch(tr);
          }
          return true;
        },
    };
  },
});
