import type { Editor } from '@tiptap/core';

export interface CapturedTextFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: string | null;
  fontFamily: string | null;
  fontSize: string | null;
  headingLevel: 1 | 2 | 3 | null;
  textAlign: string | null;
}

function readHeadingLevel(editor: Editor): 1 | 2 | 3 | null {
  if (editor.isActive('heading', { level: 1 })) return 1;
  if (editor.isActive('heading', { level: 2 })) return 2;
  if (editor.isActive('heading', { level: 3 })) return 3;
  return null;
}

function readTextAlign(editor: Editor): string | null {
  const blockName = editor.isActive('heading') ? 'heading' : 'paragraph';
  const align = editor.getAttributes(blockName)?.textAlign;
  return typeof align === 'string' && align.trim() ? align.trim() : null;
}

/**
 * Captures inline character formatting marks, textStyle attributes, and block
 * heading/alignment at the current editor selection for the single-row toolbar's
 * Format Painter.
 */
export function captureTextFormat(
  editor: Editor | null | undefined,
): CapturedTextFormat | null {
  if (!editor) return null;
  const textStyle = editor.getAttributes('textStyle') as Record<string, unknown>;
  return {
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    color:
      typeof textStyle?.color === 'string' && textStyle.color.trim()
        ? textStyle.color.trim()
        : null,
    fontFamily:
      typeof textStyle?.fontFamily === 'string' && textStyle.fontFamily.trim()
        ? textStyle.fontFamily.trim()
        : null,
    fontSize:
      typeof textStyle?.fontSize === 'string' && textStyle.fontSize.trim()
        ? textStyle.fontSize.trim()
        : null,
    headingLevel: readHeadingLevel(editor),
    textAlign: readTextAlign(editor),
  };
}

/**
 * Applies a previously captured format to the current selection in a single
 * TipTap command chain, explicitly clearing marks that were inactive in the
 * source. Supports both inline range selections and heading/alignment brush.
 */
export function applyTextFormat(
  editor: Editor | null | undefined,
  format: CapturedTextFormat,
): boolean {
  if (!editor || editor.isDestroyed) return false;
  const { empty, from, to, $from } = editor.state.selection;
  const targetHeadingLevel = readHeadingLevel(editor);
  const targetTextAlign = readTextAlign(editor);
  const blockChanged =
    format.headingLevel !== targetHeadingLevel ||
    (format.textAlign ?? 'left') !== (targetTextAlign ?? 'left');

  if (empty && !blockChanged) return false;

  const chain = editor.chain().focus();

  // Apply heading style when brushing from a heading, or when reverting a heading
  // back to a paragraph on full-block / empty-cursor brush.
  const coversEntireBlock =
    !empty &&
    $from.parent.isTextblock &&
    from <= $from.start() &&
    to >= $from.end();

  if (format.headingLevel !== null) {
    chain.setHeading({ level: format.headingLevel });
  } else if (targetHeadingLevel !== null && (empty || coversEntireBlock)) {
    chain.setParagraph();
  }

  if (format.textAlign) {
    chain.setTextAlign(format.textAlign);
  } else if (targetTextAlign && targetTextAlign !== 'left' && (empty || coversEntireBlock)) {
    chain.setTextAlign('left');
  }

  if (!empty) {
    if (format.bold) chain.setBold();
    else chain.unsetBold();

    if (format.italic) chain.setItalic();
    else chain.unsetItalic();

    if (format.underline) chain.setUnderline();
    else chain.unsetUnderline();

    if (format.strike) chain.setStrike();
    else chain.unsetStrike();

    if (format.color) chain.setColor(format.color);
    else chain.unsetColor();

    if (format.fontFamily) chain.setFontFamily(format.fontFamily);
    else chain.unsetFontFamily();

    if (format.fontSize) chain.setFontSize(format.fontSize);
    else chain.unsetFontSize();
  }

  return chain.run();
}
