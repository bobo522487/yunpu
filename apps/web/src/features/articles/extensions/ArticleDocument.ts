import { Node } from '@tiptap/core';

export type ArticleWritingMode = 'horizontal' | 'vertical';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    articleDocument: {
      setWritingMode: (mode: ArticleWritingMode) => ReturnType;
    };
  }
}

/**
 * Custom TipTap root `doc` node that persists `writingMode` ('horizontal' | 'vertical')
 * directly inside `contentJson.attrs` (zero backend schema migration required, ADR-0060).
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
    };
  },

  addCommands() {
    return {
      setWritingMode:
        (mode: ArticleWritingMode) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setDocAttribute('writingMode', mode);
            dispatch(tr);
          }
          return true;
        },
    };
  },
});
