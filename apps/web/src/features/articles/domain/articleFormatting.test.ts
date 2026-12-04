import { describe, expect, test } from 'vitest';
import {
  clampContextMenuPosition,
  FONT_FAMILIES,
  getFontFamilyShortLabel,
  getFontSizeShortLabel,
  shouldShowSelectionBubbleMenu,
  stepFontSize,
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

  test('font/size label lookup and stepFontSize clamp within preset bounds', () => {
    expect(getFontFamilyShortLabel(FONT_FAMILIES[1].value)).toBe('楷体');
    expect(getFontFamilyShortLabel('')).toBe('宋体');
    expect(getFontSizeShortLabel('32px')).toBe('小初');
    expect(getFontSizeShortLabel('16px')).toBe('四号');

    expect(stepFontSize('16px', 1)).toBe('18px');
    expect(stepFontSize('16px', -1)).toBe('15px');
    expect(stepFontSize('32px', 1)).toBe('32px');
    expect(stepFontSize('12px', -1)).toBe('12px');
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
