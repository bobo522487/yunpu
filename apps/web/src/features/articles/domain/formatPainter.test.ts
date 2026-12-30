import '../extensions/articleSchema.happy-dom';
import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { createArticleExtensions } from '../extensions/createArticleExtensions';
import { applyTextFormat, captureTextFormat } from './formatPainter';

if (typeof globalThis.requestAnimationFrame === 'undefined') {
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0) as unknown as number;
}

describe('formatPainter', () => {
  it('captures inline marks and applies them cleanly while unsetting inactive marks', () => {
    const editor = new Editor({
      extensions: createArticleExtensions({ withPagination: false }),
      content: '<p>甲乙丙丁戊己</p>',
    });

    // Style source range (甲乙) with bold + red color + custom font size
    editor
      .chain()
      .setTextSelection({ from: 1, to: 3 })
      .setBold()
      .setColor('#991B1B')
      .setFontSize('24px')
      .run();

    // Style target range (丙丁) with italic + underline
    editor
      .chain()
      .setTextSelection({ from: 3, to: 5 })
      .setItalic()
      .setUnderline()
      .run();

    // Capture from 甲乙
    editor.chain().setTextSelection({ from: 1, to: 3 }).run();
    const captured = captureTextFormat(editor);
    expect(captured).toMatchObject({
      bold: true,
      italic: false,
      underline: false,
      strike: false,
      color: '#991B1B',
      fontSize: '24px',
      headingLevel: null,
    });

    // Apply to 丙丁
    editor.chain().setTextSelection({ from: 3, to: 5 }).run();
    const applied = applyTextFormat(editor, captured!);
    expect(applied).toBe(true);

    expect(editor.isActive('bold')).toBe(true);
    expect(editor.isActive('italic')).toBe(false);
    expect(editor.isActive('underline')).toBe(false);
    expect(editor.getAttributes('textStyle')).toMatchObject({
      color: '#991B1B',
      fontSize: '24px',
    });

    editor.destroy();
  });

  it('copies heading level when brushing from a heading onto a paragraph', () => {
    const editor = new Editor({
      extensions: createArticleExtensions({ withPagination: false }),
      content: '<h1>第一章</h1><p>第二章</p>',
    });

    editor.chain().setTextSelection(2).run();
    const captured = captureTextFormat(editor);
    expect(captured?.headingLevel).toBe(1);

    // Click inside paragraph "第二章"
    editor.chain().setTextSelection(7).run();
    expect(applyTextFormat(editor, captured!)).toBe(true);
    expect(editor.isActive('heading', { level: 1 })).toBe(true);

    editor.destroy();
  });

  it('returns false when applying identical paragraph format to an empty selection', () => {
    const editor = new Editor({
      extensions: createArticleExtensions({ withPagination: false }),
      content: '<p>测试文本</p>',
    });
    const captured = captureTextFormat(editor);
    expect(captured).not.toBeNull();
    expect(applyTextFormat(editor, captured!)).toBe(false);
    editor.destroy();
  });
});
