import { Extension } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { shouldSuppressArticlePageTitle } from '../../books/domain/bookTypesettingSpec';
import type { ArticleWritingMode } from './ArticleDocument';

export interface ArticleInjectedHeaderState {
  title: string;
  author: string;
  writingMode: ArticleWritingMode;
  isModernCenter: boolean;
  authorFontPx?: number;
}

export const ARTICLE_INJECTED_HEADER_REFRESH_META =
  'articleInjectedHeaderRefresh';

export const articleInjectedHeaderKey = new PluginKey<DecorationSet>(
  'articleInjectedHeader',
);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getLeadingDocBlockHtml(doc: PmNode): string {
  let html = '';
  doc.forEach((node) => {
    if (html) return;
    if (node.type.name === 'pageBreak') return;
    const text = node.textContent.trim();
    if (!text) return;
    if (node.type.name === 'heading') {
      const level = Number(node.attrs?.level) || 1;
      const tag = level >= 1 && level <= 3 ? `h${level}` : 'h2';
      html = `<${tag}>${escapeHtml(text)}</${tag}>`;
      return;
    }
    html = `<p>${escapeHtml(text)}</p>`;
  });
  return html;
}

/**
 * Pure predicate deciding whether the read-only injected title/author header
 * widget should appear before the first document block (ADR-0189).
 */
export function shouldShowInjectedArticleHeader(
  doc: PmNode,
  state: ArticleInjectedHeaderState | null,
): boolean {
  if (!state) return false;
  const title = state.title.trim();
  if (!title) return false;
  const leadingHtml = getLeadingDocBlockHtml(doc);
  return !shouldSuppressArticlePageTitle(title, leadingHtml);
}

function buildInjectedHeaderDom(state: ArticleInjectedHeaderState): HTMLElement {
  const title = state.title.trim();
  const author = state.author.trim();
  const isVertical = state.writingMode === 'vertical';

  const wrapper = document.createElement('div');
  wrapper.className = `puwen-injected-header${
    state.isModernCenter && !isVertical ? ' is-modern-center' : ''
  }`;
  wrapper.setAttribute('contenteditable', 'false');
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.setAttribute('data-puwen-injected-header', 'true');

  const titleEl = document.createElement('div');
  titleEl.className = 'puwen-injected-header-title';
  titleEl.textContent = title;
  if (!isVertical) {
    titleEl.style.marginBottom = author ? '0.55em' : '1.15em';
  } else if (!author) {
    titleEl.style.marginLeft = '0';
  }
  wrapper.appendChild(titleEl);

  if (author) {
    const authorEl = document.createElement('div');
    authorEl.className = 'puwen-injected-header-author';
    authorEl.textContent = author;
    if (state.authorFontPx && state.authorFontPx > 0) {
      authorEl.style.fontSize = `${state.authorFontPx}px`;
    }
    if (!isVertical) {
      authorEl.style.marginBottom = '1.2em';
    }
    wrapper.appendChild(authorEl);
  }

  return wrapper;
}

function buildDecorationSet(
  doc: PmNode,
  getHeaderState: () => ArticleInjectedHeaderState | null,
): DecorationSet {
  const state = getHeaderState();
  if (!state || !shouldShowInjectedArticleHeader(doc, state)) {
    return DecorationSet.empty;
  }
  const key = [
    state.title.trim(),
    state.author.trim(),
    state.writingMode,
    state.isModernCenter ? 'center' : 'start',
    state.authorFontPx ?? 0,
  ].join('|');

  const widget = Decoration.widget(0, () => buildInjectedHeaderDom(state), {
    side: -1,
    ignoreSelection: true,
    key,
  });
  return DecorationSet.create(doc, [widget]);
}

export interface ArticleInjectedHeaderOptions {
  getHeaderState: () => ArticleInjectedHeaderState | null;
}

/**
 * TipTap extension injecting a read-only title & author header widget at doc
 * position 0 when the document does not already start with a matching heading
 * (`shouldSuppressArticlePageTitle`). Zero mutation to `contentJson`.
 */
export const ArticleInjectedHeader =
  Extension.create<ArticleInjectedHeaderOptions>({
    name: 'articleInjectedHeader',

    addOptions() {
      return {
        getHeaderState: () => null,
      };
    },

    addProseMirrorPlugins() {
      const getHeaderState = this.options.getHeaderState;
      return [
        new Plugin<DecorationSet>({
          key: articleInjectedHeaderKey,
          state: {
            init(_config, editorState) {
              return buildDecorationSet(editorState.doc, getHeaderState);
            },
            apply(tr, prev, _oldState, newState) {
              if (
                tr.docChanged ||
                tr.getMeta(ARTICLE_INJECTED_HEADER_REFRESH_META)
              ) {
                return buildDecorationSet(newState.doc, getHeaderState);
              }
              return prev;
            },
          },
          props: {
            decorations(editorState) {
              return articleInjectedHeaderKey.getState(editorState);
            },
          },
        }),
      ];
    },
  });
