import { resolveBookProseTypography } from '@yunpu/shared';
import type { BookLayoutConfig } from '../types';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import {
  getBookFontStack,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  ptToPx,
  resolveDensityToken,
} from './bookTypesettingSpec';

/**
 * 文本测量与单轨道字体度量 seam（Canvas-first + SSR/Node 确定性兜底，P3-2A）。
 */

export interface TextMeasurer {
  setFont(fontSpec: string): void;
  measureWidth(text: string): number;
}

/**
 * Deterministic CJK/ASCII glyph-width measurer for Node tests, SSR, and any
 * environment where Canvas 2D is unavailable.
 */
export function createDeterministicTextMeasurer(
  initialFontPx = 12,
): TextMeasurer {
  let fontPx = initialFontPx;
  const parseFontPx = (fontSpec: string): number => {
    const match = fontSpec.match(/(\d+(?:\.\d+)?)px/);
    return match ? Number(match[1]) : fontPx;
  };
  return {
    setFont(fontSpec: string) {
      fontPx = parseFontPx(fontSpec);
    },
    measureWidth(text: string) {
      let width = 0;
      for (const ch of Array.from(text)) {
        const code = ch.codePointAt(0) ?? 0;
        if (code === 0x3000) {
          width += fontPx;
        } else if (code <= 0x7f) {
          width += fontPx * 0.54;
        } else {
          width += fontPx * 1.02;
        }
      }
      return width;
    },
  };
}

export function createCanvasTextMeasurer(
  ctx: { font: string; measureText(text: string): { readonly width: number } },
): TextMeasurer {
  return {
    setFont(fontSpec: string) {
      ctx.font = fontSpec;
    },
    measureWidth(text: string) {
      return ctx.measureText(text).width;
    },
  };
}

export function resolveDefaultTextMeasurer(): TextMeasurer {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      return createCanvasTextMeasurer(ctx);
    }
  }
  return createDeterministicTextMeasurer();
}

export function wrapHorizontalText(
  measurer: TextMeasurer,
  text: string,
  maxWidth: number,
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let cur = '';
  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(cur);
      cur = '';
      continue;
    }
    const next = cur + ch;
    if (measurer.measureWidth(next) > maxWidth && cur.length > 0) {
      lines.push(cur);
      cur = ch;
    } else {
      cur = next;
    }
  }
  if (cur.length > 0) lines.push(cur);
  return lines.length > 0 ? lines : [''];
}

export interface ArticleMetrics {
  font: string;
  headingFont: string;
  bodyFont: number;
  titleFont: number;
  authorFont: number;
  headingSizePx: { h1: number; h2: number; h3: number };
  bodyLineH: number;
  bodyParaGap: number;
  isVertical: boolean;
}

export function resolveArticleMetrics(
  layout: BookLayoutConfig,
  pxPerMm: number,
): ArticleMetrics {
  const opts = resolveBookLayoutOptions(layout);
  const token = resolveDensityToken(layout.density);
  const pt = layout.proseTypography;
  const bodyPt = pt?.body?.fontSizePt ?? token.bodyPt;
  const bodyFont = ptToPx(bodyPt, pxPerMm);
  const bodyFontFamily = pt?.body?.fontFamily ?? layout.fontFamily;
  const headingFont = pt?.h1?.fontFamily
    ? getBookFontStack(pt.h1.fontFamily)
    : PDF_HEADING_FONT_STACK;
  const lineRatio = pt?.lineHeight ?? token.lineHeightRatio;
  return {
    font: getBookFontStack(bodyFontFamily),
    headingFont,
    bodyFont,
    titleFont: ptToPx(
      pt?.h1?.fontSizePt ?? PDF_TYPOGRAPHY_PT.article.pageTitle,
      pxPerMm,
    ),
    authorFont: ptToPx(PDF_TYPOGRAPHY_PT.article.author, pxPerMm),
    headingSizePx: {
      h1: ptToPx(pt?.h1?.fontSizePt ?? PDF_TYPOGRAPHY_PT.article.h1, pxPerMm),
      h2: ptToPx(pt?.h2?.fontSizePt ?? PDF_TYPOGRAPHY_PT.article.h2, pxPerMm),
      h3: ptToPx(pt?.h3?.fontSizePt ?? PDF_TYPOGRAPHY_PT.article.h3, pxPerMm),
    },
    bodyLineH: Math.round(bodyFont * lineRatio),
    bodyParaGap: Math.round(bodyFont * 0.4),
    isVertical:
      opts.headerStyle !== 'style_3' &&
      opts.headerStyle !== 'none' &&
      layout.bindingStyle === 'thread',
  };
}

export const REGISTER_FIXED_FONT_SIZE_PT = 12;

export interface RegisterTypographyMetrics {
  bodyFontFamily: string;
  bodyFontPx: number;
  bodyFontPt: number;
  nameFontFamily: string;
  nameFontPx: number;
  headingFontFamily: string;
  headingFontPx: number;
  plaqueFontPx: number;
  titleFontFamily: string;
  titleFontPx: number;
  lineHeight: number;
}

/**
 * 世系表排版字体与字号单一真相源：
 * - 字体家族与行距直读「版式设置 → 字体设置」(`proseTypography`)；
 * - 正文、人物名、房派小标、跨页引注与世数框字号统一固定为小四（12pt），不放大不缩小。
 */
export function resolveRegisterTypography(
  layout: Pick<BookLayoutConfig, 'fontFamily' | 'proseTypography'>,
  pxPerMm: number,
): RegisterTypographyMetrics {
  const prose = resolveBookProseTypography(layout);
  const fixedPx = ptToPx(REGISTER_FIXED_FONT_SIZE_PT, pxPerMm);
  return {
    bodyFontFamily: getBookFontStack(prose.body.fontFamily),
    bodyFontPx: fixedPx,
    bodyFontPt: REGISTER_FIXED_FONT_SIZE_PT,
    nameFontFamily: getBookFontStack(prose.h3.fontFamily),
    nameFontPx: fixedPx,
    headingFontFamily: getBookFontStack(prose.h2.fontFamily),
    headingFontPx: fixedPx,
    plaqueFontPx: fixedPx,
    titleFontFamily: getBookFontStack(prose.h1.fontFamily),
    titleFontPx: ptToPx(prose.h1.fontSizePt, pxPerMm),
    lineHeight: prose.lineHeight,
  };
}

export const VERTICAL_ASCII_HEIGHT_WEIGHT = 0.56;
export const VERTICAL_ASCII_SPACE_WEIGHT = 0.4;

const VERTICAL_CJK_PUNCT_MAP: Readonly<Record<string, string>> = {
  '（': '︵',
  '）': '︶',
  '【': '︻',
  '】': '︼',
  '《': '︽',
  '》': '︾',
  '〈': '︿',
  '〉': '﹀',
  '「': '﹁',
  '」': '﹂',
  '『': '﹃',
  '』': '﹄',
  '—': '︱',
  '－': '︱',
  '…': '︙',
};

/**
 * 竖排世系表标点映射（遵循 GB/T 15835 第 13 条）：
 * 仅映射全角中文括号/书名号/破折号等为竖排形态，保留半角 ASCII `(` `)` 等符号与数字/字母顺时针转 90°。
 */
export function mapVerticalRegisterPunctuation(text: string): string {
  if (!text) return text;
  const compact = text.replace(/\s*·\s*/g, '·');
  let out = '';
  for (const ch of compact) {
    out += VERTICAL_CJK_PUNCT_MAP[ch] ?? ch;
  }
  return out;
}

export interface VerticalTextToken {
  text: string;
  sideways: boolean;
  weight: number;
}

/**
 * GB/T 15835《出版物上数字用法》第 13 条竖排分词：
 * - 汉字与全角标点保持直立（`sideways: false`，高度权重 `1.0`）；
 * - 阿拉伯数字、外文字母与半角 ASCII 符号顺时针旋转 90°（`sideways: true`，权重 `0.56`）；
 * - ASCII 空格权重 `0.4`。
 */
export function tokenizeVerticalRegisterText(
  text: string,
): VerticalTextToken[] {
  if (!text) return [];
  const tokens: VerticalTextToken[] = [];
  for (const ch of Array.from(text)) {
    if (ch === '\n') {
      tokens.push({ text: '\n', sideways: false, weight: 0 });
      continue;
    }
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0x20) {
      tokens.push({
        text: ch,
        sideways: true,
        weight: VERTICAL_ASCII_SPACE_WEIGHT,
      });
    } else if (code >= 0x21 && code <= 0x7e) {
      tokens.push({
        text: ch,
        sideways: true,
        weight: VERTICAL_ASCII_HEIGHT_WEIGHT,
      });
    } else {
      tokens.push({ text: ch, sideways: false, weight: 1.0 });
    }
  }
  return tokens;
}
