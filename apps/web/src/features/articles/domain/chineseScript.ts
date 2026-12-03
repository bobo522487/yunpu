import type { Editor } from '@tiptap/core';

export type ChineseScriptTarget = 'traditional' | 'simplified';

let s2tConverter: ((input: string) => string) | null = null;
let t2sConverter: ((input: string) => string) | null = null;

async function getConverter(
  target: ChineseScriptTarget,
): Promise<(input: string) => string> {
  if (target === 'traditional' && s2tConverter) return s2tConverter;
  if (target === 'simplified' && t2sConverter) return t2sConverter;

  const OpenCC = await import('opencc-js');
  if (target === 'traditional') {
    s2tConverter = OpenCC.Converter({ from: 'cn', to: 't' });
    return s2tConverter;
  }
  t2sConverter = OpenCC.Converter({ from: 't', to: 'cn' });
  return t2sConverter;
}

/**
 * Pure Simplified <-> Traditional Chinese converter backed by lazy-loaded opencc-js.
 */
export async function convertChineseScript(
  text: string,
  target: ChineseScriptTarget,
): Promise<string> {
  if (!text) return text;
  const convert = await getConverter(target);
  return convert(text);
}

/**
 * Converts text nodes inside a TipTap editor (active selection if non-empty,
 * otherwise entire document) in a single undoable ProseMirror transaction.
 * Preserves marks, styles, `@PersonMention`, `figureImage`, tables, and
 * `pageBreak` nodes intact.
 */
export async function convertEditorChineseScript(
  editor: Editor,
  target: ChineseScriptTarget,
): Promise<number> {
  const convert = await getConverter(target);
  if (editor.isDestroyed) return 0;

  const { state, view } = editor;
  const { from, to, empty } = state.selection;
  const rangeFrom = empty ? 0 : from;
  const rangeTo = empty ? state.doc.content.size : to;

  const replacements: Array<{
    from: number;
    to: number;
    text: string;
    marks: typeof state.doc.marks;
  }> = [];

  state.doc.nodesBetween(rangeFrom, rangeTo, (node, pos) => {
    if (!node.isText || !node.text) return;
    const nodeStart = pos;
    const nodeEnd = pos + node.nodeSize;
    const sliceStart = Math.max(rangeFrom, nodeStart);
    const sliceEnd = Math.min(rangeTo, nodeEnd);
    if (sliceStart >= sliceEnd) return;

    const original = node.text.slice(
      sliceStart - nodeStart,
      sliceEnd - nodeStart,
    );
    const converted = convert(original);
    if (converted !== original) {
      replacements.push({
        from: sliceStart,
        to: sliceEnd,
        text: converted,
        marks: node.marks,
      });
    }
  });

  if (replacements.length === 0) return 0;

  const tr = state.tr;
  for (let i = replacements.length - 1; i >= 0; i -= 1) {
    const item = replacements[i];
    tr.replaceWith(
      item.from,
      item.to,
      state.schema.text(item.text, item.marks),
    );
  }

  view.dispatch(tr);
  return replacements.length;
}
