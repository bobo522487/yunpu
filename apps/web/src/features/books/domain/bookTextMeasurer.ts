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

export interface VerticalCombineToken {
  text: string;
  combineUpright: boolean;
  weight: number;
}

/**
 * 将竖排文本中的连续阿拉伯数字按两位一组拆分为纵中横（正立横排）单元：
 * - `70` → `[{ text: '70', combineUpright: true, weight: 1 }]`
 * - `1189` → `[{ text: '11', combineUpright: true, weight: 1 }, { text: '89', combineUpright: true, weight: 1 }]`
 * - `123` → `[{ text: '12', combineUpright: true, weight: 1 }, { text: '3', combineUpright: false, weight: 1 }]`
 * 其余字符按单字输出，ASCII 空格占 `0.5` 高度权重。
 */
export function tokenizeVerticalCombineText(
  text: string,
): VerticalCombineToken[] {
  if (!text) return [];
  const tokens: VerticalCombineToken[] = [];
  const chars = Array.from(text);
  let i = 0;

  while (i < chars.length) {
    const ch = chars[i];
    if (ch >= '0' && ch <= '9') {
      let end = i;
      while (end < chars.length && chars[end] >= '0' && chars[end] <= '9') {
        end += 1;
      }
      const runLen = end - i;
      if (runLen === 1) {
        tokens.push({ text: ch, combineUpright: false, weight: 1.0 });
      } else {
        for (let pos = i; pos < end; pos += 2) {
          if (pos + 1 < end) {
            tokens.push({
              text: chars[pos] + chars[pos + 1],
              combineUpright: true,
              weight: 1.0,
            });
          } else {
            tokens.push({
              text: chars[pos],
              combineUpright: false,
              weight: 1.0,
            });
          }
        }
      }
      i = end;
      continue;
    }

    if (ch === '\n') {
      tokens.push({ text: '\n', combineUpright: false, weight: 0 });
    } else {
      tokens.push({
        text: ch,
        combineUpright: false,
        weight: ch === ' ' ? 0.5 : 1.0,
      });
    }
    i += 1;
  }

  return tokens;
}

export function splitVerticalCombineSpans<
  T extends { text: string; bold: boolean },
>(
  spans: readonly T[],
): Array<{ text: string; bold: boolean; combineUpright?: boolean }> {
  const out: Array<{ text: string; bold: boolean; combineUpright?: boolean }> =
    [];
  for (const span of spans) {
    for (const token of tokenizeVerticalCombineText(span.text)) {
      if (token.combineUpright) {
        out.push({
          text: token.text,
          bold: span.bold,
          combineUpright: true,
        });
      } else {
        const prev = out[out.length - 1];
        if (prev && !prev.combineUpright && prev.bold === span.bold) {
          prev.text += token.text;
        } else {
          out.push({ text: token.text, bold: span.bold });
        }
      }
    }
  }
  return out;
}
