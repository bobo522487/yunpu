import { describe, expect, test } from 'vitest';
import {
  clampContextMenuPosition,
  shouldShowSelectionBubbleMenu,
} from './articleFormatting';

describe('articleFormatting helpers', () => {
  test('shouldShowSelectionBubbleMenu hides in preview, IME composing, empty or image selection', () => {
    expect(
      shouldShowSelectionBubbleMenu({
        isPreview: false,
        isComposing: false,
        selectionEmpty: false,
        isImageSelected: false,
        selectedText: '苏氏族谱',
      }),
    ).toBe(true);

    expect(
      shouldShowSelectionBubbleMenu({
        isPreview: true,
        isComposing: false,
        selectionEmpty: false,
        isImageSelected: false,
        selectedText: '苏氏族谱',
      }),
    ).toBe(false);

    expect(
      shouldShowSelectionBubbleMenu({
        isPreview: false,
        isComposing: true,
        selectionEmpty: false,
        isImageSelected: false,
        selectedText: '苏氏族谱',
      }),
    ).toBe(false);

    expect(
      shouldShowSelectionBubbleMenu({
        isPreview: false,
        isComposing: false,
        selectionEmpty: true,
        isImageSelected: false,
        selectedText: '',
      }),
    ).toBe(false);

    expect(
      shouldShowSelectionBubbleMenu({
        isPreview: false,
        isComposing: false,
        selectionEmpty: false,
        isImageSelected: true,
        selectedText: '图片',
      }),
    ).toBe(false);
  });

  test('clampContextMenuPosition keeps menu inside viewport edges', () => {
    expect(
      clampContextMenuPosition({
        x: 120,
        y: 200,
        menuWidth: 200,
        menuHeight: 280,
        viewportWidth: 1280,
        viewportHeight: 800,
      }),
    ).toEqual({ left: 120, top: 200 });

    expect(
      clampContextMenuPosition({
        x: 1250,
        y: 780,
        menuWidth: 200,
        menuHeight: 280,
        viewportWidth: 1280,
        viewportHeight: 800,
      }),
    ).toEqual({ left: 1072, top: 512 });
  });
});
