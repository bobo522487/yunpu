import { Extension } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textIndent: {
      setTextIndent: (textIndent: '0' | '2em' | null) => ReturnType;
    };
  }
}

export const TextIndent = Extension.create({
  name: 'textIndent',

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          textIndent: {
            default: null,
            parseHTML: (element) => {
              const raw = element.style.textIndent?.trim();
              if (!raw) return null;
              if (/^0(?:px|em|rem|%)?$/i.test(raw)) return '0';
              return raw;
            },
            renderHTML: (attributes) => {
              if (!attributes.textIndent) return {};
              return { style: `text-indent: ${attributes.textIndent}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setTextIndent:
        (textIndent) =>
        ({ commands }) => {
          const updatedParagraph = commands.updateAttributes('paragraph', {
            textIndent,
          });
          const updatedHeading = commands.updateAttributes('heading', {
            textIndent,
          });
          return updatedParagraph || updatedHeading;
        },
    };
  },
});