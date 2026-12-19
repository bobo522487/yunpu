import { toChineseNumeral } from '@yunpu/genealogy-core';
import type { BookLayoutConfig, BookPaperSize } from '../types';
import type { BanxinSide } from './bookFlipReaderModel';
import { resolveBookLayoutOptions } from './bookLayoutPresets';

/**
 * 谱书排版物理规格、字体栈、HTML 转义与标题去重纯基础层（ADR-0111 / ADR-0113 / P3-2A）。
 */

export type PublicationFontFamily = BookLayoutConfig['fontFamily'];
export type BookDensity = BookLayoutConfig['density'];

export const PDF_HEADING_FONT_STACK =
  '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Heiti SC", "SimHei", sans-serif';

export const BOOK_SERIF_FONT_STACK =
  '"Noto Serif SC", "Songti SC", "SimSun", serif';

export function getBookFontStack(fontFamily: PublicationFontFamily): string {
  switch (fontFamily) {
    case 'kai':
      return '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", serif';
    case 'fangsong':
      return '"FangSong", "STFangsong", serif';
    case 'hei':
      return PDF_HEADING_FONT_STACK;
    default:
      return BOOK_SERIF_FONT_STACK;
  }
}

export function escapeBookHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeBookHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatCompactPageNo(
  pageNo: number,
  style: BookLayoutConfig['pageNumberStyle'],
): string {
  return style === 'chinese' ? toChineseNumeral(pageNo) : String(pageNo);
}

/**
 * Exact physical paper dimensions in millimeters.
 * Covers k16_185x260 (正度16开), a4_210x297, and thread_185x290 (传统线装).
 */
export function resolvePaperDimensionsMm(
  paperSize: BookPaperSize | string | undefined,
): {
  widthMm: number;
  heightMm: number;
} {
  if (paperSize === 'a4_210x297') {
    return { widthMm: 210, heightMm: 297 };
  }
  if (paperSize === 'thread_185x290') {
    return { widthMm: 185, heightMm: 290 };
  }
  return { widthMm: 185, heightMm: 260 };
}

export function ptToPx(pt: number, pxPerMm: number): number {
  return Math.round(((pt * 25.4) / 72) * pxPerMm);
}

/**
 * Physical typography scale in typographic points (pt) for PDF book generation (ADR-0111).
 * Titles, section/volume headings, inline H1–H3, and generation badges default to Heiti;
 * body prose, TOC items, index rows, and member names use the book's body font (default Songti).
 */
export const PDF_TYPOGRAPHY_PT = {
  article: {
    pageTitle: 18,
    h1: 16,
    h2: 14,
    h3: 13,
    bodyCompact: 10.5,
    bodyStandard: 12,
    bodyLoose: 13.5,
    author: 11,
  },
  toc: {
    title: 18,
    volume: 12.5,
    item: 11,
  },
  index: {
    title: 18,
    cell: 10.5,
    cellMin: 9,
  },
  diaoxian: {
    title: 18,
    genBadge: 11,
    nodeName: 12.5,
    nodeNameMin: 9.5,
  },
  shixi: {
    modernGenHeader: 13,
    modernName: 14,
    modernBody: 12,
    classicalName: 13.5,
    classicalBio: 11.5,
    classicalBioMin: 9.5,
  },
} as const;

export interface DensityTypographyToken {
  bodyPt: number;
  lineHeightRatio: number;
  previewFontPx: number;
  previewLineHeight: number;
  previewClassName: string;
}

/**
 * Dual-track density tokens (ADR-0111 & ADR-0114):
 * Print uses physical pt (10.5 / 12 / 13.5 pt); screen preview uses readable px (12 / 13 / 14 px).
 */
export const BOOK_DENSITY_TOKENS: Record<BookDensity, DensityTypographyToken> = {
  compact: {
    bodyPt: PDF_TYPOGRAPHY_PT.article.bodyCompact,
    lineHeightRatio: 1.4,
    previewFontPx: 12,
    previewLineHeight: 1.6,
    previewClassName: 'text-[12px] leading-[1.6]',
  },
  standard: {
    bodyPt: PDF_TYPOGRAPHY_PT.article.bodyStandard,
    lineHeightRatio: 1.5,
    previewFontPx: 13,
    previewLineHeight: 1.75,
    previewClassName: 'text-[13px] leading-[1.75]',
  },
  loose: {
    bodyPt: PDF_TYPOGRAPHY_PT.article.bodyLoose,
    lineHeightRatio: 1.75,
    previewFontPx: 14,
    previewLineHeight: 1.95,
    previewClassName: 'text-[14px] leading-[1.95]',
  },
};

export function resolveDensityToken(
  density: BookDensity,
): DensityTypographyToken {
  return BOOK_DENSITY_TOKENS[density] ?? BOOK_DENSITY_TOKENS.standard;
}

export interface ContentBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function computePageContentBox(
  w: number,
  h: number,
  layout: BookLayoutConfig,
  pxPerMm: number,
  banxinSide?: BanxinSide,
): ContentBox {
  const opts = resolveBookLayoutOptions(layout);
  if (opts.headerStyle === 'style_3') {
    const padX = Math.round(w * 0.085);
    const topY = Math.round(h * 0.06);
    const botY = Math.round(h * 0.945);
    const headerFontPx = ptToPx(9, pxPerMm);
    const metaFontPx = ptToPx(8.5, pxPerMm);
    const ruleY = topY + Math.round(headerFontPx * 0.65);
    const footerRuleY = botY - Math.round(metaFontPx * 1.15);
    const contentTop = ruleY + Math.round(pxPerMm * 5);
    return {
      x: padX,
      y: contentTop,
      w: w - padX * 2,
      h: footerRuleY - Math.round(pxPerMm * 4) - contentTop,
    };
  }
  const marginX = Math.round(w * 0.068);
  const marginY = Math.round(h * 0.052);
  const frameW = w - marginX * 2;
  const frameH = h - marginY * 2;
  const innerX = marginX + 10;
  const innerY = marginY + 10;
  const innerW = frameW - 20;
  const innerH = frameH - 20;
  const railW = Math.round(w * 0.064);
  const railOnLeft = banxinSide
    ? banxinSide === 'left'
    : opts.openDirection === 'right';
  const railX = railOnLeft ? innerX : innerX + innerW - railW;
  const contentPad = Math.round(w * 0.024);
  const contentX = railOnLeft ? railX + railW + contentPad : innerX + contentPad;
  const contentW = innerW - railW - contentPad * 2;
  return {
    x: contentX,
    y: innerY + contentPad,
    w: contentW,
    h: innerH - contentPad * 2,
  };
}

function normalizeHeadingForCompare(text: string): string {
  return text
    .replace(/[《》「」『』【】\s\u3000]/g, '')
    .trim()
    .toLowerCase();
}

function stripTagsQuick(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .trim();
}

export interface LeadingArticleHeading {
  tag: 'h1' | 'h2' | 'h3';
  text: string;
}

export function getLeadingArticleHeading(
  html?: string,
): LeadingArticleHeading | null {
  if (!html) return null;
  const trimmed = html
    .replace(/^(?:\s|<p>\s*(?:<br\s*\/?>|&nbsp;)*\s*<\/p>)+/i, '')
    .trim();
  const match = trimmed.match(/^<(h[1-3])(?:\s[^>]*)?>([\s\S]*?)<\/\1>/i);
  if (!match) return null;
  const tag = match[1].toLowerCase() as 'h1' | 'h2' | 'h3';
  const text = stripTagsQuick(match[2]).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return { tag, text };
}

/**
 * ADR-0113: 正文开头标题优先去重。
 * 若谱文正文首块本身为 `<h1>`，或首块 `<h2>` 与目录标题 `pageTitle` 同名，
 * 则由正文首块承担页面主标题，不再额外重复绘制 `pageTitle`。
 */
export function shouldSuppressArticlePageTitle(
  pageTitle?: string,
  contentHtml?: string,
): boolean {
  const title = (pageTitle || '').trim();
  if (!title) return true;
  const leading = getLeadingArticleHeading(contentHtml);
  if (!leading) return false;
  if (leading.tag === 'h1') return true;
  if (
    leading.tag === 'h2' &&
    normalizeHeadingForCompare(leading.text) ===
      normalizeHeadingForCompare(title)
  ) {
    return true;
  }
  return false;
}

/**
 * Preserves author-configured typography (font-size, line-height, font-family,
 * color, alignment) from the Puwen editor for WYSIWYG parity between editor,
 * book preview, and book PDF (ADR-0124). Paste sanitization still strips noisy
 * external inline styles inside `WordArticleEditor`.
 */
export function normalizeBookArticleHtml(html?: string): string {
  return html ?? '';
}
