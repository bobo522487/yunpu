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

export interface RegisterTypographyMetrics {
  bodyFontFamily: string;
  bodyFontPx: number;
  bodyFontPt: number;
  nameFontFamily: string;
  nameFontPx: number;
  headingFontFamily: string;
  headingFontPx: number;
  titleFontFamily: string;
  titleFontPx: number;
  lineHeight: number;
}

/**
 * 世系表排版字体与字号单一真相源：严格直读「版式设置 → 字体设置」(`proseTypography`)，
 * 禁止硬编码覆盖或按栏高/容器自动放大缩小。
 */
export function resolveRegisterTypography(
  layout: Pick<BookLayoutConfig, 'fontFamily' | 'proseTypography'>,
  pxPerMm: number,
): RegisterTypographyMetrics {
  const prose = resolveBookProseTypography(layout);
  return {
    bodyFontFamily: getBookFontStack(prose.body.fontFamily),
    bodyFontPx: ptToPx(prose.body.fontSizePt, pxPerMm),
    bodyFontPt: prose.body.fontSizePt,
    nameFontFamily: getBookFontStack(prose.h3.fontFamily),
    nameFontPx: ptToPx(prose.h3.fontSizePt, pxPerMm),
    headingFontFamily: getBookFontStack(prose.h2.fontFamily),
    headingFontPx: ptToPx(prose.h2.fontSizePt, pxPerMm),
    titleFontFamily: getBookFontStack(prose.h1.fontFamily),
    titleFontPx: ptToPx(prose.h1.fontSizePt, pxPerMm),
    lineHeight: prose.lineHeight,
  };
}
