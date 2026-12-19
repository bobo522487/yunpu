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
    expect(FONT_FAMILIES).toHaveLength(12);
    expect(FONT_FAMILIES[0].shortLabel).toBe('宋体');
    expect(FONT_FAMILIES[1].shortLabel).toBe('仿宋');
    expect(FONT_FAMILIES[2].shortLabel).toBe('黑体');
    expect(FONT_FAMILIES[3].shortLabel).toBe('思源宋体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[0].value)).toBe('宋体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[1].value)).toBe('仿宋');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[2].value)).toBe('黑体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[3].value)).toBe('思源宋体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[4].value)).toBe('齐伋复刻体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[5].value)).toBe('汇文明朝');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[8].value)).toBe('霞鹜文楷');
    expect(getFontFamilyShortLabel('"QIJIC", serif')).toBe('齐伋复刻体');
    expect(getFontFamilyShortLabel('')).toBe('宋体');
    // Standard and legacy OS font stack backward compatibility
    expect(getFontFamilyShortLabel("'Kaiti SC', 'KaiTi', serif")).toBe('霞鹜文楷');
    expect(getFontFamilyShortLabel("'FangSong', 'STFangsong', serif")).toBe('仿宋');
    expect(getFontFamilyShortLabel("'Zhuque Fangsong', 'FangSong', serif")).toBe('朱雀仿宋');
    expect(getFontFamilyShortLabel("'SimSun', 'Songti SC', serif")).toBe('宋体');
    expect(getFontFamilyShortLabel("'SimHei', 'Heiti SC', sans-serif")).toBe('黑体');
    expect(getFontFamilyShortLabel("'Noto Serif SC', 'Songti SC', serif")).toBe('思源宋体');
    expect(getFontFamilyShortLabel("'Noto Sans SC', 'PingFang SC', sans-serif")).toBe('思源黑体');
    expect(getFontFamilyShortLabel("'SimSun', 'Noto Serif SC', serif")).toBe('宋体');
    expect(getFontFamilyShortLabel("'SimHei', 'Noto Sans SC', sans-serif")).toBe('黑体');
    expect(getFontSizeShortLabel('32px')).toBe('小一');
    expect(getFontSizeShortLabel('24px')).toBe('小二');
    expect(getFontSizeShortLabel('21px')).toBe('三号');
    expect(getFontSizeShortLabel('20px')).toBe('小三');
    expect(getFontSizeShortLabel('19px')).toBe('四号');
    expect(getFontSizeShortLabel('16px')).toBe('小四');

    expect(stepFontSize('19px', 1)).toBe('20px');
    expect(stepFontSize('19px', -1)).toBe('16px');
    expect(stepFontSize('35px', 1)).toBe('48px');
    expect(stepFontSize('48px', 1)).toBe('48px');
    expect(stepFontSize('12px', -1)).toBe('12px');
    expect(DEFAULT_ARTICLE_FONT_SIZE).toBe('19px');
    expect(DEFAULT_ARTICLE_HEADING_SIZES).toEqual({ h1: '24px', h2: '20px', h3: '19px' });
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
