import { describe, expect, test } from 'vitest';
import {
  clampContextMenuPosition,
  DEFAULT_ARTICLE_FONT_SIZE,
  DEFAULT_ARTICLE_HEADING_SIZES,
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
    expect(FONT_FAMILIES).toHaveLength(9);
    expect(getFontFamilyShortLabel(FONT_FAMILIES[0].value)).toBe('思源宋体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[1].value)).toBe('齐伋复刻体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[2].value)).toBe('汇文明朝');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[5].value)).toBe('霞鹜文楷');
    expect(getFontFamilyShortLabel('"QIJIC", serif')).toBe('齐伋复刻体');
    expect(getFontFamilyShortLabel('')).toBe('思源宋体');
    // Legacy OS font stack backward compatibility
    expect(getFontFamilyShortLabel("'Kaiti SC', 'KaiTi', serif")).toBe('霞鹜文楷');
    expect(getFontFamilyShortLabel("'FangSong', 'STFangsong', serif")).toBe('朱雀仿宋');
    expect(getFontSizeShortLabel('32px')).toBe('小初');
    expect(getFontSizeShortLabel('16px')).toBe('四号');

    expect(stepFontSize('16px', 1)).toBe('18px');
    expect(stepFontSize('16px', -1)).toBe('15px');
    expect(stepFontSize('32px', 1)).toBe('36px');
    expect(stepFontSize('36px', 1)).toBe('36px');
    expect(stepFontSize('12px', -1)).toBe('12px');
    expect(DEFAULT_ARTICLE_FONT_SIZE).toBe('16px');
    expect(DEFAULT_ARTICLE_HEADING_SIZES).toEqual({ h1: '21px', h2: '19px', h3: '17px' });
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
