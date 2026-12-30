import type { Editor } from '@tiptap/core';

export interface CapturedTextFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: string | null;
  fontFamily: string | null;
  fontSize: string | null;
}

/**
 * Captures inline character formatting marks & textStyle attributes at the
 * current editor selection for the single-row toolbar's Format Painter.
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
  };
}

/**
 * Applies a previously captured character format to the current non-empty
 * selection in a single TipTap command chain, explicitly clearing marks that
 * were inactive in the source.
 */
export function applyTextFormat(
  editor: Editor | null | undefined,
  format: CapturedTextFormat,
): boolean {
  if (!editor || editor.isDestroyed) return false;
  const { empty } = editor.state.selection;
  if (empty) return false;

  const chain = editor.chain().focus();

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

  return chain.run();
}
