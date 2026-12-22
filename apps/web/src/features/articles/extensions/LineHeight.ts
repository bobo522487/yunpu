import { Extension } from '@tiptap/core';
import { normalizeLineHeightValue } from '../domain/articleFormatting';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    lineHeight: {
      setLineHeight: (lineHeight: string | null) => ReturnType;
    };
  }
}

export const LineHeight = Extension.create({
  name: 'lineHeight',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element) =>
              normalizeLineHeightValue(element.style.lineHeight),
            renderHTML: (attributes) => {
              if (!attributes.lineHeight) return {};
              return { style: `line-height: ${attributes.lineHeight}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setLineHeight:
        (lineHeight) =>
        ({ tr, state, dispatch }) => {
          const normalized = normalizeLineHeightValue(lineHeight);
          const { from, to } = state.selection;
          let updated = false;

          state.doc.nodesBetween(from, to, (node, pos) => {
            if (node.type.name === 'paragraph' || node.type.name === 'heading') {
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                lineHeight: normalized,
              });
              updated = true;
            }
          });

          if (!updated) {
            const { $from } = state.selection;
            for (let depth = $from.depth; depth > 0; depth -= 1) {
              const node = $from.node(depth);
              if (node.type.name === 'paragraph' || node.type.name === 'heading') {
                tr.setNodeMarkup($from.before(depth), undefined, {
                  ...node.attrs,
                  lineHeight: normalized,
                });
                updated = true;
                break;
              }
            }
          }

          if (updated && dispatch) {
            dispatch(tr);
          }
          return updated;
        },
    };
  },
});
