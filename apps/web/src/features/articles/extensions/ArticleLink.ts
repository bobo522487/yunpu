import { Mark, mergeAttributes } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    link: {
      setLink: (attributes: { href: string; target?: string }) => ReturnType;
      unsetLink: () => ReturnType;
    };
  }
}

export function normalizeLinkHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  if (
    /^(https?:\/\/|mailto:|tel:|\/|#)/i.test(trimmed)
  ) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/**
 * 轻量原生 TipTap 超链接 Mark（兼容官方 link schema，安全过滤危险协议）
 */
export const ArticleLink = Mark.create({
  name: 'link',
  priority: 1000,
  keepOnSplit: false,
  inclusive: false,

  addAttributes() {
    return {
      href: {
        default: null,
      },
      target: {
        default: '_blank',
      },
      rel: {
        default: 'noopener noreferrer nofollow',
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'a[href]:not([href *= "javascript:" i])',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'a',
      mergeAttributes(
        {
          class: 'puwen-link',
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
        },
        HTMLAttributes,
      ),
      0,
    ];
  },

  addCommands() {
    return {
      setLink:
        (attributes) =>
        ({ chain }) => {
          const safeHref = normalizeLinkHref(attributes.href);
          if (!safeHref) return false;
          return chain()
            .setMark(this.name, {
              href: safeHref,
              target: attributes.target ?? '_blank',
              rel: 'noopener noreferrer nofollow',
            })
            .run();
        },
      unsetLink:
        () =>
        ({ chain }) =>
          chain().unsetMark(this.name, { extendEmptyMarkRange: true }).run(),
    };
  },
});
