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
 * Exact physical paper dimensions in millimeters (ADR-0127).
 * Covers thread_185x290 (标准线装), d16_210x285 (大度16开), a4_210x297 (标准A4), and k16_185x260 (正度16开).
 */
export function resolvePaperDimensionsMm(
  paperSize: BookPaperSize | string | undefined,
): {
  widthMm: number;
  heightMm: number;
} {
  if (paperSize === 'd16_210x285') {
    return { widthMm: 210, heightMm: 285 };
  }
  if (paperSize === 'a4_210x297') {
    return { widthMm: 210, heightMm: 297 };
  }
  if (paperSize === 'thread_185x290') {
    return { widthMm: 185, heightMm: 290 };
  }
  return { widthMm: 185, heightMm: 260 };
}

export interface PageMarginsMm {
  topMm: number;
  bottomMm: number;
  spineMm: number;
  foreEdgeMm: number;
}

export interface PageEdgeMarginsMm {
  topMm: number;
  bottomMm: number;
  leftMm: number;
  rightMm: number;
}

/** 仿古线装默认物理页边距（ADR-0127）：185×290mm 下正文区 155×222mm */
export const DEFAULT_THREAD_PAGE_MARGINS_MM: PageMarginsMm = {
  topMm: 30,
  bottomMm: 38,
  spineMm: 30,
  foreEdgeMm: 0,
};

/** 硬壳精装默认物理页边距（ADR-0127）：210×285mm 下采用 25mm 安全地脚，正文区 180×230mm */
export const DEFAULT_HARDCOVER_PAGE_MARGINS_MM: PageMarginsMm = {
  topMm: 30,
  bottomMm: 25,
  spineMm: 30,
  foreEdgeMm: 0,
};

/** 现代单线无框页眉（style_3）专用安全边距：避免无框正文紧贴 0mm 外书口 */
export const DEFAULT_BORDERLESS_PAGE_MARGINS_MM: PageMarginsMm = {
  topMm: 22,
  bottomMm: 22,
  spineMm: 26,
  foreEdgeMm: 18,
};

export function resolvePageMarginsMm(layout: BookLayoutConfig): PageMarginsMm {
  if (layout.pageMarginsMm) {
    return {
      topMm: Math.max(0, Math.min(80, layout.pageMarginsMm.topMm)),
      bottomMm: Math.max(0, Math.min(80, layout.pageMarginsMm.bottomMm)),
      spineMm: Math.max(0, Math.min(80, layout.pageMarginsMm.spineMm)),
      foreEdgeMm: Math.max(0, Math.min(80, layout.pageMarginsMm.foreEdgeMm)),
    };
  }
  const opts = resolveBookLayoutOptions(layout);
  if (opts.headerStyle === 'style_3' || opts.headerStyle === 'none') {
    return DEFAULT_BORDERLESS_PAGE_MARGINS_MM;
  }
  return layout.bindingStyle === 'thread'
    ? DEFAULT_THREAD_PAGE_MARGINS_MM
    : DEFAULT_HARDCOVER_PAGE_MARGINS_MM;
}

/**
 * 将装订语义页边距（天头/地脚/书脊/页眉侧）按左右页镜像解析为具体四边毫米值（ADR-0127）。
 * 筒子页-居中（tongzi_center）将 0mm 贴边放在中缝内侧，确保双页摊开时半版心无缝拼合。
 */
export function resolvePageEdgeMarginsMm(
  layout: BookLayoutConfig,
  banxinSide?: BanxinSide,
): PageEdgeMarginsMm {
  const opts = resolveBookLayoutOptions(layout);
  const margins = resolvePageMarginsMm(layout);
  const outerSide: BanxinSide =
    banxinSide ?? (opts.openDirection === 'left' ? 'right' : 'left');
  const railSide: BanxinSide =
    opts.headerStyle === 'tongzi_center'
      ? outerSide === 'left'
        ? 'right'
        : 'left'
      : outerSide;
  const railOnLeft = railSide === 'left';
  return {
    topMm: margins.topMm,
    bottomMm: margins.bottomMm,
    leftMm: railOnLeft ? margins.foreEdgeMm : margins.spineMm,
    rightMm: railOnLeft ? margins.spineMm : margins.foreEdgeMm,
  };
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
    pageTitle: 22,
    h1: 22,
    h2: 16,
    h3: 15,
    bodyCompact: 14,
    bodyStandard: 14,
    bodyLoose: 14,
    author: 12,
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


/** Standard CSS 96dpi pixel density (96px / 25.4mm ≈ 3.7795 px/mm). */
export const EDITOR_CSS_PX_PER_MM = 96 / 25.4;

/**
 * Exact GB/T / Word / WPS Chinese font-size ladder mapping 96dpi CSS px
 * (as stored by WordToolbar / FONT_SIZES) back to exact physical typographic pt
 * (ADR-0130 / ADR-0134 Rev 2).
 */
export const GB_CSS_PX_TO_PT: Readonly<Record<number, number>> = {
  12: 9,    // 小五
  14: 10.5, // 五号
  16: 12,   // 小四
  19: 14,   // 四号
  20: 15,   // 小三
  21: 16,   // 三号
  24: 18,   // 小二
  29: 22,   // 二号
  32: 24,   // 小一
  35: 26,   // 一号
  48: 36,   // 小初
};

export function editorCssPxToPt(cssPx: number): number {
  const rounded = Math.round(cssPx);
  return GB_CSS_PX_TO_PT[rounded] ?? cssPx * 0.75;
}

/**
 * Maps an explicit CSS pixel font size authored in the 96dpi Puwen editor onto
 * exact physical typographic points at `pxPerMm` so GB/T sizes (e.g. 二号=22pt,
 * 四号=14pt) stay true across every paper size (ADR-0134 Rev 2).
 */
export function editorCssPxToCanvasPx(
  cssPx: number,
  _paperWidthMm: number,
  pxPerMm: number,
): number {
  return Math.max(8, ptToPx(editorCssPxToPt(cssPx), pxPerMm));
}

/** Proportional inner inset (1.8mm) between outer frame and classic banxin rail. */
export function resolveClassicInnerInsetPx(pxPerMm: number): number {
  return Math.max(4, Math.round(pxPerMm * 1.8));
}

/** Proportional inner padding (4mm) when headerStyle is 'none' with a border. */
export function resolveNoneBorderPadPx(pxPerMm: number): number {
  return Math.max(8, Math.round(pxPerMm * 4));
}

export function computePageContentBox(
  w: number,
  h: number,
  layout: BookLayoutConfig,
  pxPerMm: number,
  banxinSide?: BanxinSide,
): ContentBox {
  const opts = resolveBookLayoutOptions(layout);
  const edges = resolvePageEdgeMarginsMm(layout, banxinSide);
  const marginLeft = Math.round(edges.leftMm * pxPerMm);
  const marginRight = Math.round(edges.rightMm * pxPerMm);
  const marginTop = Math.round(edges.topMm * pxPerMm);
  const marginBottom = Math.round(edges.bottomMm * pxPerMm);

  if (opts.headerStyle === 'none') {
    const frameW = Math.max(40, w - marginLeft - marginRight);
    const frameH = Math.max(40, h - marginTop - marginBottom);
    const pad = layout.borderStyle !== 'none' ? resolveNoneBorderPadPx(pxPerMm) : 0;
    return {
      x: marginLeft + pad,
      y: marginTop + pad,
      w: Math.max(40, frameW - pad * 2),
      h: Math.max(40, frameH - pad * 2),
    };
  }

  if (opts.headerStyle === 'style_3') {
    const frameInset =
      layout.borderStyle !== 'none' ? Math.round(pxPerMm * 4.5) : 0;
    const headerFontPx = ptToPx(9.5, pxPerMm);
    const metaFontPx = ptToPx(8.8, pxPerMm);
    const leftX = marginLeft + frameInset;
    const rightX = w - marginRight - frameInset;
    const topY = marginTop + frameInset + Math.round(headerFontPx * 0.85);
    const botY = h - marginBottom - frameInset - Math.round(metaFontPx * 0.2);
    const ruleY = topY + Math.round(headerFontPx * 0.65);
    const footerRuleY = botY - Math.round(metaFontPx * 1.15);
    const contentTop = ruleY + Math.round(pxPerMm * 4.5);
    return {
      x: leftX,
      y: contentTop,
      w: Math.max(40, rightX - leftX),
      h: Math.max(40, footerRuleY - Math.round(pxPerMm * 3.5) - contentTop),
    };
  }
  const frameX = marginLeft;
  const frameY = marginTop;
  const frameW = Math.max(40, w - marginLeft - marginRight);
  const frameH = Math.max(40, h - marginTop - marginBottom);
  const innerInset = resolveClassicInnerInsetPx(pxPerMm);
  const innerX = frameX + innerInset;
  const innerY = frameY + innerInset;
  const innerW = Math.max(20, frameW - innerInset * 2);
  const innerH = Math.max(20, frameH - innerInset * 2);
  const isSplitTongzi =
    opts.headerStyle === 'tongzi' || opts.headerStyle === 'tongzi_center';
  const railW = isSplitTongzi ? Math.round(w * 0.044) : Math.round(w * 0.064);
  const outerSide: BanxinSide =
    banxinSide ?? (opts.openDirection === 'left' ? 'right' : 'left');
  const railSide: BanxinSide =
    opts.headerStyle === 'tongzi_center'
      ? outerSide === 'left'
        ? 'right'
        : 'left'
      : outerSide;
  const railOnLeft = railSide === 'left';
  const railX = railOnLeft ? innerX : innerX + innerW - railW;
  const contentPad = Math.round(w * 0.022);
  const contentX = railOnLeft ? railX + railW + contentPad : innerX + contentPad;
  const contentW = Math.max(20, innerW - railW - contentPad * 2);
  return {
    x: contentX,
    y: innerY + contentPad,
    w: contentW,
    h: Math.max(20, innerH - contentPad * 2),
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
    (leading.tag === 'h2' || leading.tag === 'h3') &&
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
