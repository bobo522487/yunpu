import { Node } from '@tiptap/core';
import type { ArticleWritingModeOverride } from '@yunpu/shared';
import type { ArticlePageSetup } from '../domain/articlePageSetup';

export type ArticleWritingMode = 'horizontal' | 'vertical';
export type { ArticleWritingModeOverride };

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    articleDocument: {
      setWritingModeOverride: (override: ArticleWritingModeOverride) => ReturnType;
      setPageSetup: (setup: ArticlePageSetup | null) => ReturnType;
    };
  }
}

/**
 * Custom TipTap root `doc` node that persists `writingModeOverride`
 * ('horizontal' | 'vertical' | null), legacy `writingMode`, and standalone
 * `pageSetup` directly inside `contentJson.attrs` (zero backend schema
 * migration required, ADR-0060 / ADR-0185 / ADR-0220).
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
      pageSetup: {
        default: null as ArticlePageSetup | null,
        parseHTML: () => null,
        renderHTML: () => ({}),
      },
    };
  },

  addCommands() {
    return {
      setWritingModeOverride:
        (override: ArticleWritingModeOverride) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setDocAttribute('writingModeOverride', override);
            // 同步清除历史 legacy writingMode='vertical'，避免回退到「随版式」后被旧兜底误判为竖排覆写
            tr.setDocAttribute('writingMode', override ?? 'horizontal');
            dispatch(tr);
          }
          return true;
        },
      setPageSetup:
        (setup: ArticlePageSetup | null) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setDocAttribute('pageSetup', setup);
            dispatch(tr);
          }
          return true;
        },
    };
  },
});
