import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  clampContextMenuPosition,
  DEFAULT_ARTICLE_FONT_SIZE,
  DEFAULT_ARTICLE_HEADING_SIZES,
  FONT_FAMILIES,
  LINE_HEIGHT_OPTIONS,
  LINE_HEIGHT_PRESET_VALUES,
  normalizeLineHeightValue,
  resolveSelectionLineHeight,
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
    expect(FONT_FAMILIES.some((f) => /QIJIC|齐伋/i.test(`${f.label}${f.value}`))).toBe(
      false,
    );
    expect(FONT_FAMILIES[0].label).toBe('思源宋体');
    expect(FONT_FAMILIES[0].shortLabel).toBe('思源宋体');
    expect(FONT_FAMILIES[2].value).toContain('ZhaohuaMinA Bold');
    expect(LINE_HEIGHT_PRESET_VALUES).toEqual(['1.2', '1.35', '1.5', '1.75', '2.0']);
    expect(LINE_HEIGHT_OPTIONS.map((o) => o.value)).toEqual([
      'default',
      '1.2',
      '1.35',
      '1.5',
      '1.75',
      '2.0',
    ]);
    expect(normalizeLineHeightValue(2)).toBe('2.0');
    expect(normalizeLineHeightValue('1.35')).toBe('1.35');
    expect(normalizeLineHeightValue('1.8')).toBe('1.8');
    expect(normalizeLineHeightValue('default')).toBeNull();
    expect(FONT_FAMILIES[1].shortLabel).toBe('思源黑体');
    expect(FONT_FAMILIES[2].shortLabel).toBe('朝华标题体');
    expect(FONT_FAMILIES[3].shortLabel).toBe('京华老宋');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[0].value)).toBe('思源宋体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[1].value)).toBe('思源黑体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[2].value)).toBe('朝华标题体');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[3].value)).toBe('京华老宋');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[4].value)).toBe('汇文明朝');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[5].value)).toBe('朱雀仿宋');
    expect(getFontFamilyShortLabel(FONT_FAMILIES[6].value)).toBe('霞鹜文楷');
    // Historical articles using QIJIC keep read-only short label compatibility
    expect(getFontFamilyShortLabel('"QIJIC", serif')).toBe('齐伋复刻体');
    expect(getFontFamilyShortLabel('"ZhaohuaMinA", serif')).toBe('朝华标题体');
    expect(getFontFamilyShortLabel('')).toBe('思源宋体');
    // Standard and legacy OS font stack backward compatibility
    expect(getFontFamilyShortLabel("'Kaiti SC', 'KaiTi', serif")).toBe('霞鹜文楷');
    expect(getFontFamilyShortLabel("'FangSong', 'STFangsong', serif")).toBe('思源宋体');
    expect(getFontFamilyShortLabel("'Zhuque Fangsong', 'FangSong', serif")).toBe('朱雀仿宋');
    expect(getFontFamilyShortLabel("'SimSun', 'Songti SC', serif")).toBe('思源宋体');
    expect(getFontFamilyShortLabel("'SimHei', 'Heiti SC', sans-serif")).toBe('思源黑体');
    expect(getFontFamilyShortLabel("'Noto Serif SC', 'Songti SC', serif")).toBe('思源宋体');
    expect(getFontFamilyShortLabel("'Noto Sans SC', 'PingFang SC', sans-serif")).toBe('思源黑体');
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
    expect(DEFAULT_ARTICLE_HEADING_SIZES).toEqual({ h1: '29px', h2: '21px', h3: '20px' });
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

  test('resolveSelectionLineHeight distinguishes default, uniform explicit, and mixed multi-block selections', () => {
    const makeMockEditor = (
      blocks: Array<{ type: 'paragraph' | 'heading'; lineHeight: string | null }>,
    ) =>
      ({
        state: {
          selection: {
            from: 0,
            to: 10,
            $from: { depth: 0, node: () => null },
          },
          doc: {
            nodesBetween: (
              _from: number,
              _to: number,
              cb: (node: { type: { name: string }; attrs: { lineHeight: string | null } }) => void,
            ) => {
              for (const b of blocks) {
                cb({ type: { name: b.type }, attrs: { lineHeight: b.lineHeight } });
              }
            },
          },
        },
      }) as unknown as Parameters<typeof resolveSelectionLineHeight>[0];

    expect(
      resolveSelectionLineHeight(
        makeMockEditor([
          { type: 'heading', lineHeight: null },
          { type: 'paragraph', lineHeight: null },
        ]),
      ),
    ).toEqual({ kind: 'default' });

    expect(
      resolveSelectionLineHeight(
        makeMockEditor([
          { type: 'heading', lineHeight: '1.35' },
          { type: 'paragraph', lineHeight: '1.35' },
        ]),
      ),
    ).toEqual({ kind: 'explicit', value: '1.35' });

    expect(
      resolveSelectionLineHeight(
        makeMockEditor([
          { type: 'heading', lineHeight: '1.2' },
          { type: 'paragraph', lineHeight: '1.75' },
        ]),
      ),
    ).toEqual({ kind: 'mixed' });

    expect(
      resolveSelectionLineHeight(
        makeMockEditor([
          { type: 'paragraph', lineHeight: '2' },
          { type: 'paragraph', lineHeight: '2.0' },
        ]),
      ),
    ).toEqual({ kind: 'explicit', value: '2.0' });
  });
});

describe('WordToolbar flat layout, Portal popovers, and collapse toggle (ADR-0179 reverted)', () => {
  test('exposes all formatting, script conversion, and writing mode controls directly, uses Portal Popover, and supports toolbar collapse/expand', () => {
    const toolbarSrc = readFileSync(
      resolve(__dirname, '../components/WordToolbar.tsx'),
      'utf-8',
    );
    const editorSrc = readFileSync(
      resolve(__dirname, '../components/WordArticleEditor.tsx'),
      'utf-8',
    );
    expect(toolbarSrc).not.toContain('word-toolbar-more-btn');
    expect(toolbarSrc).not.toContain('word-toolbar-more-menu');
    expect(toolbarSrc).toContain('title="删除线"');
    expect(toolbarSrc).toContain('title="引用块"');
    expect(toolbarSrc).toContain('title="插入分割线"');
    expect(toolbarSrc).toContain('title="转为繁体中文（有选区转选区，否则转全文）"');
    expect(toolbarSrc).toContain('title="古籍竖排编辑（同步至 PDF 预览）"');
    expect(toolbarSrc).toContain('PopoverContent');
    expect(toolbarSrc).toContain('word-toolbar-color-popover');
    expect(toolbarSrc).toContain('word-toolbar-table-popover');
    expect(toolbarSrc).toContain('word-toolbar-collapse-btn');
    expect(editorSrc).toContain('word-toolbar-expand-btn');
    expect(editorSrc).toContain('yunpu:article-toolbar-collapsed');
    expect(toolbarSrc).not.toContain('text-[11px]');
  });
});
