import {
  CUSTOM_PAGE_MARGIN_MAX_MM,
  CUSTOM_PAGE_MARGIN_MIN_CONTENT_H_MM,
  CUSTOM_PAGE_MARGIN_MIN_CONTENT_W_MM,
  CUSTOM_PAGE_MARGIN_MIN_MM,
  DEFAULT_BORDERLESS_PAGE_MARGINS_MM,
  DEFAULT_HARDCOVER_PAGE_MARGINS_MM,
  DEFAULT_THREAD_PAGE_MARGINS_MM,
  EDITOR_CSS_PX_PER_MM,
  clampCustomPageMarginsMm,
  formatCustomMarginScaleLabel,
  formatCustomPageMarginsSummary,
  ptToPx,
  resolveCanonicalPageMarginsMm,
  resolveClassicInnerInsetPx,
  resolveCustomPageMarginTransform,
  resolveMirroredCustomPageEdgeMarginsMm,
  resolveMirroredPageEdgeMarginsMm,
  resolveNoneBorderPadPx,
  resolvePaperDimensionsMm as resolveCanonicalPaperDimensionsMm,
  type CustomPageMarginRectMm,
  type CustomPageMarginTransform,
  type CustomPageMarginsMm,
  type PageEdgeMarginsMm,
  type PageMarginsMm,
} from '@yunpu/book-engine';
import { toChineseNumeral } from '@yunpu/genealogy-core';
import type {
  BookTocLeaderStyle,
  BookTocLevelsConfig,
  BookTocPageNumberStyle,
} from '@yunpu/shared';
import type { BookLayoutConfig, BookPaperSize } from '../types';
import type { BanxinSide } from './bookFlipReaderModel';
import { resolveBookLayoutOptions } from './bookLayoutPresets';

/**
 * 谱书排版物理规格、字体栈、HTML 转义与标题去重纯基础层（ADR-0111 / ADR-0113 / P3-2A）。
 */

export type PublicationFontFamily = BookLayoutConfig['fontFamily'];
export type BookDensity = BookLayoutConfig['density'];

export const PDF_HEADING_FONT_STACK =
  '"Noto Sans SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';

export const BOOK_SERIF_FONT_STACK =
  '"Noto Serif SC", "Source Han Serif SC", "Songti SC", serif';

export const BOOK_ZHAOHUA_FONT_STACK =
  '"ZhaohuaMinA Bold", "ZhaohuaMinA", "Noto Serif SC", "Songti SC", serif';

export const BOOK_KINGHWA_FONT_STACK =
  '"KingHwa_OldSong", "Noto Serif SC", "Songti SC", serif';

export function getBookFontStack(fontFamily: PublicationFontFamily): string {
  switch (fontFamily) {
    case 'zhaohua':
      return BOOK_ZHAOHUA_FONT_STACK;
    case 'kinghwa':
      return BOOK_KINGHWA_FONT_STACK;
    case 'kai':
      return '"LXGW WenKai GB", "Kaiti SC", "STKaiti", "KaiTi", serif';
    case 'hei':
      return PDF_HEADING_FONT_STACK;
    case 'fangsong':
    case 'song':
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
 * 竖排目录页码（与横排目录及全书印刷页码统一：无「第/页」，中文为标准进位制「一/十/十六」，阿拉伯数字为纯数字「1/10/16」）。
 */
export function formatVerticalTocPageNo(
  pageNo: number,
  style: BookLayoutConfig['pageNumberStyle'],
): string {
  const safeNo = Number.isFinite(pageNo) && pageNo > 0 ? Math.trunc(pageNo) : 1;
  return formatCompactPageNo(safeNo, style);
}

const TOC_CN_DIGITS_CIRCLE = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;
const TOC_CN_DIGITS_ZERO = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

export function resolveTocPageNumberStyle(
  layout: Pick<BookLayoutConfig, 'pageNumberStyle' | 'tocPageNumberStyle'>,
): BookTocPageNumberStyle {
  if (layout.tocPageNumberStyle) return layout.tocPageNumberStyle;
  return layout.pageNumberStyle === 'arabic' ? 'arabic' : 'chinese_circle';
}

/**
 * 目录条目页码格式化（ADR-0196）：
 * - `arabic`：阿拉伯数字（1, 2, 106）
 * - `chinese_circle`：中文数字逐位记法（一〇六）
 * - `chinese_zero`：中文数字逐位记法（一零六）
 */
export function formatTocPageNumber(
  pageNo: number,
  style: BookTocPageNumberStyle,
): string {
  const safeNo = Number.isFinite(pageNo) && pageNo > 0 ? Math.trunc(pageNo) : 1;
  if (style === 'arabic') return String(safeNo);
  const digits = style === 'chinese_zero' ? TOC_CN_DIGITS_ZERO : TOC_CN_DIGITS_CIRCLE;
  return String(safeNo)
    .split('')
    .map((ch) => digits[Number(ch)] ?? ch)
    .join('');
}

export const DEFAULT_TOC_TYPOGRAPHY_PT = {
  title: 18,
  chapter: 13,
  entry: 12,
} as const;

export interface ResolvedTocTextStyle {
  fontFamily: PublicationFontFamily;
  fontStack: string;
  fontSizePt: number;
}

export interface ResolvedTocTypography {
  title: ResolvedTocTextStyle;
  chapter: ResolvedTocTextStyle;
  entry: ResolvedTocTextStyle;
}

export const TOC_INDENT_OPTIONS_MM = [0, 6.3, 12.7, 16, 20] as const;

export interface ResolvedTocLevelSpec {
  visible: boolean;
  indentMm: number;
}

export interface ResolvedTocFormat {
  showPageNumbers: boolean;
  leaderStyle: BookTocLeaderStyle;
  levels: {
    1: ResolvedTocLevelSpec;
    2: ResolvedTocLevelSpec;
    3: ResolvedTocLevelSpec;
  };
}

export const DEFAULT_TOC_LEVEL_SPECS: Readonly<ResolvedTocFormat['levels']> = {
  1: { visible: true, indentMm: 0 },
  2: { visible: true, indentMm: 6.3 },
  3: { visible: true, indentMm: 12.7 },
};

/** 解析目录格式设置（显隐页码、前导符线型、1/2/3 级标题显隐与缩进，ADR-0216）。 */
export function resolveTocFormat(
  layout: Pick<
    BookLayoutConfig,
    'tocShowPageNumbers' | 'tocLeaderStyle' | 'tocLevels'
  >,
): ResolvedTocFormat {
  const showPageNumbers = layout.tocShowPageNumbers !== false;
  const rawLeader = layout.tocLeaderStyle;
  const leaderStyle: BookTocLeaderStyle =
    rawLeader === 'none' ||
    rawLeader === 'dotted' ||
    rawLeader === 'dashed' ||
    rawLeader === 'solid'
      ? rawLeader
      : 'dotted';

  const rawLevels: BookTocLevelsConfig | undefined = layout.tocLevels;
  const clampIndent = (val: number | undefined, fallback: number): number =>
    typeof val === 'number' && Number.isFinite(val)
      ? Math.max(0, Math.min(40, val))
      : fallback;

  return {
    showPageNumbers,
    leaderStyle,
    levels: {
      1: {
        visible: rawLevels?.level1?.visible !== false,
        indentMm: clampIndent(rawLevels?.level1?.indentMm, DEFAULT_TOC_LEVEL_SPECS[1].indentMm),
      },
      2: {
        visible: rawLevels?.level2?.visible !== false,
        indentMm: clampIndent(rawLevels?.level2?.indentMm, DEFAULT_TOC_LEVEL_SPECS[2].indentMm),
      },
      3: {
        visible: rawLevels?.level3?.visible !== false,
        indentMm: clampIndent(rawLevels?.level3?.indentMm, DEFAULT_TOC_LEVEL_SPECS[3].indentMm),
      },
    },
  };
}

export function clampTocLevel(level: number | undefined): 1 | 2 | 3 {
  if (level === 1) return 1;
  if (level === 3) return 3;
  return 2;
}

export function resolveTocTypography(
  layout: Pick<BookLayoutConfig, 'fontFamily' | 'tocTypography'>,
): ResolvedTocTypography {
  const fallbackFont: PublicationFontFamily = layout.fontFamily ?? 'song';
  const raw = layout.tocTypography;
  const resolveSlot = (
    slot: { fontFamily?: PublicationFontFamily; fontSizePt?: number } | undefined,
    defaultPt: number,
  ): ResolvedTocTextStyle => {
    const fontFamily = slot?.fontFamily ?? fallbackFont;
    const rawPt = slot?.fontSizePt;
    const fontSizePt =
      typeof rawPt === 'number' && Number.isFinite(rawPt)
        ? Math.max(8, Math.min(72, rawPt))
        : defaultPt;
    return {
      fontFamily,
      fontStack: getBookFontStack(fontFamily),
      fontSizePt,
    };
  };
  return {
    title: resolveSlot(raw?.title, DEFAULT_TOC_TYPOGRAPHY_PT.title),
    chapter: resolveSlot(raw?.chapter, DEFAULT_TOC_TYPOGRAPHY_PT.chapter),
    entry: resolveSlot(raw?.entry, DEFAULT_TOC_TYPOGRAPHY_PT.entry),
  };
}

/**
 * Exact physical paper dimensions in millimeters (ADR-0127).
 * Covers the 3 canonical genealogy book sizes:
 * thread_185x290 (标准线装), d16_210x285 (大度16开), and k16_185x260 (正度16开).
 */
export function resolvePaperDimensionsMm(
  paperSize: BookPaperSize | string | undefined,
): {
  widthMm: number;
  heightMm: number;
} {
  return resolveCanonicalPaperDimensionsMm(paperSize);
}

export type {
  CustomPageMarginRectMm,
  CustomPageMarginTransform,
  CustomPageMarginsMm,
  PageEdgeMarginsMm,
  PageMarginsMm,
};
export {
  CUSTOM_PAGE_MARGIN_MAX_MM,
  CUSTOM_PAGE_MARGIN_MIN_CONTENT_H_MM,
  CUSTOM_PAGE_MARGIN_MIN_CONTENT_W_MM,
  CUSTOM_PAGE_MARGIN_MIN_MM,
  DEFAULT_BORDERLESS_PAGE_MARGINS_MM,
  DEFAULT_HARDCOVER_PAGE_MARGINS_MM,
  DEFAULT_THREAD_PAGE_MARGINS_MM,
  clampCustomPageMarginsMm,
  formatCustomMarginScaleLabel,
  formatCustomPageMarginsSummary,
  ptToPx,
  resolveCustomPageMarginTransform,
  resolveMirroredCustomPageEdgeMarginsMm,
};

export function resolvePageMarginsMm(layout: BookLayoutConfig): PageMarginsMm {
  const opts = resolveBookLayoutOptions(layout);
  return resolveCanonicalPageMarginsMm({
    pageMarginsMm: layout.pageMarginsMm,
    headerStyle: opts.headerStyle,
    bindingStyle: layout.bindingStyle,
  });
}

/**
 * 解析默认装订语义页边距（忽略全局 customPageMargins 覆盖），
 * 用于自定义页边距弹窗中的「默认版心」虚线参考与初始值回填。
 */
export function resolveDefaultPageEdgeMarginsMm(
  layout: BookLayoutConfig,
  banxinSide?: BanxinSide,
): PageEdgeMarginsMm {
  const opts = resolveBookLayoutOptions(layout);
  const margins = resolvePageMarginsMm(layout);
  return resolveMirroredPageEdgeMarginsMm({
    margins,
    headerStyle: opts.headerStyle,
    openDirection: opts.openDirection,
    banxinSide,
  });
}

/**
 * 将页边距解析为具体四边毫米值（ADR-0127 / ADR-0231）：
 * - 若启用了全局自定义页边距（customPageMargins），以单页（奇数页）四边为基准，
 *   偶数页自动左右镜像，直接驱动版心与页眉扣减后的真实物理重排与分页；
 * - 否则按默认装订语义页边距（天头/地脚/书脊/页眉侧）镜像解析。
 */
export function resolvePageEdgeMarginsMm(
  layout: BookLayoutConfig,
  banxinSide?: BanxinSide,
): PageEdgeMarginsMm {
  const opts = resolveBookLayoutOptions(layout);
  if (layout.customPageMargins) {
    return resolveMirroredCustomPageEdgeMarginsMm({
      customMargins: layout.customPageMargins,
      paperMm: resolvePaperDimensionsMm(layout.paperSize),
      openDirection: opts.openDirection,
      banxinSide,
    });
  }
  return resolveDefaultPageEdgeMarginsMm(layout, banxinSide);
}

/**
 * @deprecated ADR-0231 起自定义页边距改为真实物理重排（经由 resolvePageEdgeMarginsMm），
 * 不再使用渲染期等比缩放；保留函数签名仅兼容潜在外部引用。
 */
export function resolveBookCustomPageMarginTransform(
  layout: BookLayoutConfig,
  banxinSide?: BanxinSide,
): CustomPageMarginTransform | null {
  if (!layout.customPageMargins) return null;
  const paperMm = resolvePaperDimensionsMm(layout.paperSize);
  const defaultEdgeMm = resolveDefaultPageEdgeMarginsMm(layout, banxinSide);
  return resolveCustomPageMarginTransform({
    paperMm,
    defaultEdgeMm,
    customMargins: layout.customPageMargins,
  });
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


export { EDITOR_CSS_PX_PER_MM };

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
  pxPerMm: number,
): number {
  return Math.max(8, ptToPx(editorCssPxToPt(cssPx), pxPerMm));
}

export { resolveClassicInnerInsetPx, resolveNoneBorderPadPx };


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

const VERTICAL_PUNCTUATION_MAP: Readonly<Record<string, string>> = {
  '（': '︵',
  '(': '︵',
  '）': '︶',
  ')': '︶',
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
 * 将全/半角括号、书名号、破折号与省略号映射为竖排 Unicode 呈现形态，
 * 并收紧间隔号「·」两侧空白以消除竖排空洞（Web 预览与 PDF 绘制同源复用）。
 */
export function mapVerticalPunctuation(text: string): string {
  if (!text) return text;
  const compact = text.replace(/\s*·\s*/g, '·');
  let out = '';
  for (const ch of compact) {
    out += VERTICAL_PUNCTUATION_MAP[ch] ?? ch;
  }
  return out;
}
