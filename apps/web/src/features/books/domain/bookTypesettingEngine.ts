import { toChineseNumeral } from '@yunpu/genealogy-core';
import { stripInlineTypographyStyles } from '../../articles/domain/articleFormatting';
import type { BookLayoutConfig, BookPaperSize, CompiledLineageEntry, CompiledPage } from '../types';
import { resolvePageBanxinSide, type BanxinSide } from './bookFlipReaderModel';
import { normalizeStartPageNo, resolveBookLayoutOptions } from './bookLayoutPresets';

/**
 * Deep module owning Book typesetting specifications, dual-track typography
 * tokens (ADR-0111), font stacks, HTML escaping, article heading deduplication,
 * single-track Canvas-first article pagination with deterministic fallback
 * (ADR-0113/0114), and BookEdition cross-reference remapping.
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
export function resolvePaperDimensionsMm(paperSize: BookPaperSize | string | undefined): {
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

export function resolveDensityToken(density: BookDensity): DensityTypographyToken {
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
  const railOnLeft = banxinSide ? banxinSide === 'left' : opts.openDirection === 'right';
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

// ---------------------------------------------------------------------------
// Heading deduplication & prose normalization (absorbed from articleHeadingDedup)
// ---------------------------------------------------------------------------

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

export function getLeadingArticleHeading(html?: string): LeadingArticleHeading | null {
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
    normalizeHeadingForCompare(leading.text) === normalizeHeadingForCompare(title)
  ) {
    return true;
  }
  return false;
}

export function normalizeBookArticleHtml(html?: string): string {
  return stripInlineTypographyStyles(html);
}

// ---------------------------------------------------------------------------
// Semantic article blocks
// ---------------------------------------------------------------------------

export interface ArticleTableCell {
  text: string;
  isHeader?: boolean;
  colSpan?: number;
  rowSpan?: number;
  align?: 'left' | 'center' | 'right';
}

export interface ArticleTableRow {
  cells: ArticleTableCell[];
}

export type ArticleBlock =
  | {
      kind: 'h1' | 'h2' | 'h3' | 'p';
      text: string;
      noIndent?: boolean;
      align?: 'left' | 'center' | 'right';
    }
  | {
      kind: 'table';
      rows: ArticleTableRow[];
    }
  | {
      kind: 'image';
      src: string;
      alt?: string;
      caption?: string;
      widthPct?: number;
      align?: 'left' | 'center' | 'right';
    }
  | {
      kind: 'hr';
    };

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripInlineTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  );
}

function readHtmlAttr(attrs: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + "`" + `]+))`, 'i');
  const m = attrs.match(re);
  if (!m) return '';
  return decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '').trim();
}

function parseAlignFromAttrs(attrs: string): 'left' | 'center' | 'right' | undefined {
  const m =
    attrs.match(/text-align\s*:\s*(center|right|left)/i) ??
    attrs.match(/\bdata-align=["'](center|right|left)["']/i) ??
    attrs.match(/\balignment=["'](center|right|left)["']/i) ??
    attrs.match(/\balign=["'](center|right|left)["']/i);
  return m ? (m[1].toLowerCase() as 'left' | 'center' | 'right') : undefined;
}

function parseWidthPctFromAttrs(attrs: string): number | undefined {
  const dataPct = readHtmlAttr(attrs, 'data-width-pct');
  if (dataPct && /^\d+(?:\.\d+)?$/.test(dataPct)) {
    return Math.max(15, Math.min(100, Math.round(Number(dataPct))));
  }
  const styleWidthPct = attrs.match(/width\s*:\s*(\d+(?:\.\d+)?)%/i);
  if (styleWidthPct) {
    return Math.max(15, Math.min(100, Math.round(Number(styleWidthPct[1]))));
  }
  const attrWidth = readHtmlAttr(attrs, 'width');
  if (attrWidth.endsWith('%')) {
    const n = Number(attrWidth.slice(0, -1));
    if (Number.isFinite(n) && n > 0) {
      return Math.max(15, Math.min(100, Math.round(n)));
    }
  }
  return undefined;
}

function parseImageBlockFromImgTag(
  imgAttrs: string,
  outerAttrs = '',
  figcaptionText = '',
): Extract<ArticleBlock, { kind: 'image' }> | null {
  const src = readHtmlAttr(imgAttrs, 'src');
  const assetId = readHtmlAttr(imgAttrs, 'data-asset-id') || readHtmlAttr(outerAttrs, 'data-asset-id');
  const resolvedSrc = src || (assetId ? `asset://${assetId}` : '');
  if (!resolvedSrc) return null;
  const alt = readHtmlAttr(imgAttrs, 'alt');
  const caption =
    figcaptionText.trim() ||
    readHtmlAttr(imgAttrs, 'data-caption') ||
    readHtmlAttr(outerAttrs, 'data-caption') ||
    '';
  const widthPct =
    parseWidthPctFromAttrs(imgAttrs) ?? parseWidthPctFromAttrs(outerAttrs);
  const align =
    parseAlignFromAttrs(imgAttrs) ?? parseAlignFromAttrs(outerAttrs);
  return {
    kind: 'image',
    src: resolvedSrc,
    ...(alt ? { alt } : {}),
    ...(caption ? { caption } : {}),
    ...(widthPct ? { widthPct } : {}),
    ...(align ? { align } : {}),
  };
}

function parseTableHtml(tableInnerHtml: string): Extract<ArticleBlock, { kind: 'table' }> | null {
  const rows: ArticleTableRow[] = [];
  const trRe = /<tr(?:\s[^>]*)?>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRe.exec(tableInnerHtml)) !== null) {
    const cells: ArticleTableCell[] = [];
    const cellRe = /<(th|td)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(trMatch[1])) !== null) {
      const isHeader = cellMatch[1].toLowerCase() === 'th';
      const cellAttrs = cellMatch[2] ?? '';
      const rawInner = cellMatch[3] ?? '';
      const cellText = stripInlineTags(
        rawInner.replace(/<\/p>\s*<p[^>]*>/gi, '\n'),
      )
        .split('\n')
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
      const colSpanVal = Number(readHtmlAttr(cellAttrs, 'colspan') || '1');
      const rowSpanVal = Number(readHtmlAttr(cellAttrs, 'rowspan') || '1');
      const align =
        parseAlignFromAttrs(cellAttrs) ??
        parseAlignFromAttrs(rawInner.match(/<p(\s[^>]*)?>/i)?.[1] ?? '');
      cells.push({
        text: cellText,
        ...(isHeader ? { isHeader: true } : {}),
        ...(Number.isFinite(colSpanVal) && colSpanVal > 1
          ? { colSpan: Math.round(colSpanVal) }
          : {}),
        ...(Number.isFinite(rowSpanVal) && rowSpanVal > 1
          ? { rowSpan: Math.round(rowSpanVal) }
          : {}),
        ...(align ? { align } : {}),
      });
    }
    if (cells.length > 0) {
      rows.push({ cells });
    }
  }
  return rows.length > 0 ? { kind: 'table', rows } : null;
}

function findMatchingCloseTag(html: string, tagName: string, openEndIndex: number): { innerEnd: number; closeEnd: number } | null {
  const tagRe = new RegExp(`<(/?)${tagName}(?=[\\s>/])[^>]*>`, 'gi');
  tagRe.lastIndex = openEndIndex;
  let depth = 1;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    const isClose = m[1] === '/';
    const isSelfClose = m[0].endsWith('/>');
    if (isSelfClose) continue;
    if (isClose) {
      depth -= 1;
      if (depth === 0) {
        return { innerEnd: m.index, closeEnd: tagRe.lastIndex };
      }
    } else {
      depth += 1;
    }
  }
  return null;
}

export function htmlToArticleBlocks(html?: string): ArticleBlock[] {
  if (!html) return [];
  const blocks: ArticleBlock[] = [];

  const pushPlain = (fragment: string) => {
    // Capture any standalone <img> inside plain fragments
    const imgRe = /<img(\s[^>]*?)\/?>/gi;
    let cursor = 0;
    let imgMatch: RegExpExecArray | null;
    while ((imgMatch = imgRe.exec(fragment)) !== null) {
      const before = stripInlineTags(fragment.slice(cursor, imgMatch.index));
      for (const line of before.split('\n')) {
        const text = line.replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ kind: 'p', text });
      }
      const imgBlock = parseImageBlockFromImgTag(imgMatch[1] ?? '');
      if (imgBlock) blocks.push(imgBlock);
      cursor = imgRe.lastIndex;
    }
    const tail = stripInlineTags(fragment.slice(cursor));
    for (const line of tail.split('\n')) {
      const text = line.replace(/\s+/g, ' ').trim();
      if (text) blocks.push({ kind: 'p', text });
    }
  };

  const scan = (input: string) => {
    const openRe = /<(table|figure|ul|ol|h1|h2|h3|p|div|blockquote|img|hr)(\s[^>]*)?(\/?)>/gi;
    let cursor = 0;
    let match: RegExpExecArray | null;

    while ((match = openRe.exec(input)) !== null) {
      if (match.index < cursor) continue;
      if (match.index > cursor) {
        pushPlain(input.slice(cursor, match.index));
      }

      const tag = match[1].toLowerCase();
      const attrs = match[2] ?? '';
      const selfClose = match[3] === '/' || tag === 'img' || tag === 'hr';

      if (tag === 'hr') {
        blocks.push({ kind: 'hr' });
        cursor = openRe.lastIndex;
        continue;
      }

      if (tag === 'img') {
        const imgBlock = parseImageBlockFromImgTag(attrs);
        if (imgBlock) blocks.push(imgBlock);
        cursor = openRe.lastIndex;
        continue;
      }

      if (selfClose) {
        cursor = openRe.lastIndex;
        continue;
      }

      const close = findMatchingCloseTag(input, tag, openRe.lastIndex);
      if (!close) {
        pushPlain(input.slice(openRe.lastIndex));
        cursor = input.length;
        break;
      }

      const innerHtml = input.slice(openRe.lastIndex, close.innerEnd);
      cursor = close.closeEnd;
      openRe.lastIndex = cursor;

      if (tag === 'table') {
        const tableBlock = parseTableHtml(innerHtml);
        if (tableBlock) blocks.push(tableBlock);
        continue;
      }

      if (tag === 'figure') {
        const imgMatch = innerHtml.match(/<img(\s[^>]*?)\/?>/i);
        const capMatch = innerHtml.match(/<figcaption(?:\s[^>]*)?>([\s\S]*?)<\/figcaption>/i);
        const capText = capMatch ? stripInlineTags(capMatch[1]).replace(/\s+/g, ' ').trim() : '';
        if (imgMatch) {
          const imgBlock = parseImageBlockFromImgTag(imgMatch[1] ?? '', attrs, capText);
          if (imgBlock) blocks.push(imgBlock);
        }
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        const liRe = /<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi;
        let liMatch: RegExpExecArray | null;
        let idx = 0;
        while ((liMatch = liRe.exec(innerHtml)) !== null) {
          idx += 1;
          const liText = stripInlineTags(
            liMatch[1].replace(/<\/p>\s*<p[^>]*>/gi, '\n'),
          )
            .split('\n')
            .map((l) => l.replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .join(' ');
          if (liText) {
            const prefix = tag === 'ol' ? `${idx}. ` : '• ';
            blocks.push({ kind: 'p', text: `${prefix}${liText}`, noIndent: true });
          }
        }
        continue;
      }

      if (tag === 'div') {
        // Skip manual editor page-break markers
        if (/data-type=["']page-break["']/i.test(attrs)) continue;
        // If a div wraps rich blocks (table, figure, img, p, h1-h3, ul, ol, div), recurse!
        if (/<(?:table|figure|img|p|h[1-3]|ul|ol|blockquote|hr|div)[\s>/]/i.test(innerHtml)) {
          scan(innerHtml);
          continue;
        }
      }

      const noIndent = /data-cont=["']1["']/i.test(attrs);
      const align = parseAlignFromAttrs(attrs);

      if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
        const text = stripInlineTags(innerHtml).replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ kind: tag, text, ...(align ? { align } : {}) });
        continue;
      }

      // <p>, <blockquote>, or plain <div>: check for embedded <img> first
      if (/<img[\s>]/i.test(innerHtml)) {
        const imgRe = /<img(\s[^>]*?)\/?>/gi;
        let subCursor = 0;
        let imgMatch: RegExpExecArray | null;
        while ((imgMatch = imgRe.exec(innerHtml)) !== null) {
          const textBefore = stripInlineTags(innerHtml.slice(subCursor, imgMatch.index));
          for (const line of textBefore.split('\n')) {
            const text = line.replace(/\s+/g, ' ').trim();
            if (text) {
              blocks.push({
                kind: 'p',
                text,
                ...(noIndent ? { noIndent: true } : {}),
                ...(align ? { align } : {}),
              });
            }
          }
          const imgBlock = parseImageBlockFromImgTag(imgMatch[1] ?? '', attrs);
          if (imgBlock) blocks.push(imgBlock);
          subCursor = imgRe.lastIndex;
        }
        const textAfter = stripInlineTags(innerHtml.slice(subCursor));
        for (const line of textAfter.split('\n')) {
          const text = line.replace(/\s+/g, ' ').trim();
          if (text) {
            blocks.push({
              kind: 'p',
              text,
              ...(align ? { align } : {}),
            });
          }
        }
        continue;
      }

      const innerText = stripInlineTags(innerHtml);
      const lines = innerText.split('\n');
      lines.forEach((line, lineIdx) => {
        const text = line.replace(/\s+/g, ' ').trim();
        if (text) {
          blocks.push({
            kind: 'p',
            text,
            ...(noIndent && lineIdx === 0 ? { noIndent: true } : {}),
            ...(align ? { align } : {}),
          });
        }
      });
    }

    if (cursor < input.length) {
      pushPlain(input.slice(cursor));
    }
  };

  scan(html);
  return blocks;
}

export function articleBlocksToHtml(blocks: ArticleBlock[]): string {
  return blocks
    .map((b) => {
      if (b.kind === 'hr') {
        return '<hr />';
      }
      if (b.kind === 'image') {
        const safeSrc = escapeBookHtmlText(b.src);
        const safeAlt = escapeBookHtmlText(b.alt ?? b.caption ?? '');
        const safeCap = b.caption ? escapeBookHtmlText(b.caption) : '';
        const widthAttr = b.widthPct ? ` data-width-pct="${b.widthPct}"` : '';
        const alignAttr = b.align ? ` data-align="${b.align}"` : '';
        const widthStyle = b.widthPct ? ` style="width: ${b.widthPct}%"` : '';
        const capHtml = safeCap ? `<figcaption>${safeCap}</figcaption>` : '';
        return `<figure class="puwen-figure"${widthAttr}${alignAttr}><img src="${safeSrc}" alt="${safeAlt}"${widthStyle} />${capHtml}</figure>`;
      }
      if (b.kind === 'table') {
        const trs = b.rows
          .map((row) => {
            const tds = row.cells
              .map((cell) => {
                const tag = cell.isHeader ? 'th' : 'td';
                const cs = cell.colSpan && cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '';
                const rs = cell.rowSpan && cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : '';
                const align =
                  cell.align && cell.align !== 'left'
                    ? ` style="text-align: ${cell.align}"`
                    : '';
                const content = escapeBookHtmlText(cell.text).replace(/\n/g, '<br />');
                return `<${tag}${cs}${rs}${align}>${content}</${tag}>`;
              })
              .join('');
            return `<tr>${tds}</tr>`;
          })
          .join('');
        return `<table style="width:100%;border-collapse:collapse;margin:8px 0"><tbody>${trs}</tbody></table>`;
      }
      const safe = escapeBookHtmlText(b.text);
      const styleAttr =
        b.align && b.align !== 'left' ? ` style="text-align: ${b.align}"` : '';
      if (b.kind === 'p') {
        const contAttr = b.noIndent ? ' data-cont="1"' : '';
        return `<p${contAttr}${styleAttr}>${safe}</p>`;
      }
      return `<${b.kind}${styleAttr}>${safe}</${b.kind}>`;
    })
    .join('\n');
}

// ---------------------------------------------------------------------------
// Text measurement seam (single-track Canvas-first + deterministic fallback)
// ---------------------------------------------------------------------------

export interface TextMeasurer {
  setFont(fontSpec: string): void;
  measureWidth(text: string): number;
}

/**
 * Deterministic CJK/ASCII glyph-width measurer for Node tests, SSR, and any
 * environment where Canvas 2D is unavailable.
 */
export function createDeterministicTextMeasurer(initialFontPx = 12): TextMeasurer {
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

export function createCanvasTextMeasurer(ctx: CanvasRenderingContext2D): TextMeasurer {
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

// ---------------------------------------------------------------------------
// Unified article metrics & pagination
// ---------------------------------------------------------------------------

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
  const bodyFont = ptToPx(token.bodyPt, pxPerMm);
  return {
    font: getBookFontStack(layout.fontFamily),
    headingFont: PDF_HEADING_FONT_STACK,
    bodyFont,
    titleFont: ptToPx(PDF_TYPOGRAPHY_PT.article.pageTitle, pxPerMm),
    authorFont: ptToPx(PDF_TYPOGRAPHY_PT.article.author, pxPerMm),
    headingSizePx: {
      h1: ptToPx(PDF_TYPOGRAPHY_PT.article.h1, pxPerMm),
      h2: ptToPx(PDF_TYPOGRAPHY_PT.article.h2, pxPerMm),
      h3: ptToPx(PDF_TYPOGRAPHY_PT.article.h3, pxPerMm),
    },
    bodyLineH: Math.round(bodyFont * token.lineHeightRatio),
    bodyParaGap: Math.round(bodyFont * 0.4),
    isVertical: opts.headerStyle !== 'style_3' && layout.bindingStyle === 'thread',
  };
}

export function splitArticleBlocksToFit(
  measurer: TextMeasurer,
  box: ContentBox,
  pageTitle: string,
  pageAuthor: string,
  blocks: ArticleBlock[],
  suppressPageTitle: boolean,
  layout: BookLayoutConfig,
  pxPerMm: number,
): ArticleBlock[][] {
  if (blocks.length === 0) return [[]];
  const m = resolveArticleMetrics(layout, pxPerMm);

  if (m.isVertical) {
    const pagesOut: ArticleBlock[][] = [];
    let currentBlocks: ArticleBlock[] = [];
    let isFirstPage = true;

    const getInitialRightEdge = (firstPage: boolean): number => {
      let edge = box.x + box.w;
      if (firstPage && pageTitle && !suppressPageTitle) {
        edge -= m.titleFont * 1.95;
        if (pageAuthor) edge -= m.authorFont * 1.65;
      }
      return edge;
    };

    const bodyColGap = Math.round(m.bodyFont * 0.78);
    let rightEdge = getInitialRightEdge(true);
    const queue = [...blocks];

    const flushPage = () => {
      if (currentBlocks.length > 0) {
        pagesOut.push(currentBlocks);
        currentBlocks = [];
      }
      isFirstPage = false;
      rightEdge = getInitialRightEdge(false);
    };

    while (queue.length > 0) {
      const block = queue.shift()!;
      const availW = rightEdge - box.x;

      if (block.kind === 'hr') {
        const widthNeeded = Math.round(m.bodyFont * 1.2);
        if (widthNeeded > availW && currentBlocks.length > 0) {
          flushPage();
          queue.unshift(block);
          continue;
        }
        currentBlocks.push(block);
        rightEdge -= widthNeeded;
        continue;
      }

      if (block.kind === 'image') {
        const widthNeeded = Math.min(box.w * 0.65, Math.max(m.bodyFont * 6, box.w * ((block.widthPct ?? 60) / 100) * 0.6));
        if (widthNeeded > availW && currentBlocks.length > 0) {
          flushPage();
          queue.unshift(block);
          continue;
        }
        currentBlocks.push(block);
        rightEdge -= widthNeeded + Math.round(m.bodyFont * 0.8);
        continue;
      }

      if (block.kind === 'table') {
        const widthNeeded = Math.min(box.w * 0.85, Math.max(m.bodyFont * 8, box.w * 0.48));
        if (widthNeeded > availW && currentBlocks.length > 0) {
          flushPage();
          queue.unshift(block);
          continue;
        }
        currentBlocks.push(block);
        rightEdge -= widthNeeded + Math.round(m.bodyFont * 0.8);
        continue;
      }

      if (block.kind !== 'p') {
        const hFont = m.headingSizePx[block.kind];
        const hColGap = Math.round(hFont * 0.65);
        const stepX = hFont + hColGap;
        const charsPerCol = Math.max(1, Math.floor((box.h - 16 - hFont * 0.3) / (hFont * 1.2)));
        const colsNeeded = Math.max(1, Math.ceil(Array.from(block.text).length / charsPerCol));
        const widthNeeded = colsNeeded * stepX + Math.round(hFont * 0.35);

        if (widthNeeded > availW && currentBlocks.length > 0) {
          flushPage();
          queue.unshift(block);
          continue;
        }
        currentBlocks.push(block);
        rightEdge -= widthNeeded;
        if (isFirstPage && suppressPageTitle && currentBlocks.length === 1 && pageAuthor) {
          rightEdge -= m.authorFont * 1.65;
        }
        continue;
      }

      const stepX = m.bodyFont + bodyColGap;
      const availCols = Math.floor(availW / stepX);
      if (availCols <= 0 && currentBlocks.length > 0) {
        flushPage();
        queue.unshift(block);
        continue;
      }
      const charsPerCol = Math.max(
        1,
        Math.floor((box.h - 16 - m.bodyFont * 0.3) / (m.bodyFont * 1.18)),
      );
      const prefix = block.noIndent ? '' : '\u3000\u3000';
      const allChars = Array.from(`${prefix}${block.text}`);
      const maxColsHere = Math.max(1, availCols);
      const maxCharsHere = maxColsHere * charsPerCol;

      if (allChars.length <= maxCharsHere) {
        const colsUsed = Math.max(1, Math.ceil(allChars.length / charsPerCol));
        currentBlocks.push(block);
        rightEdge -= colsUsed * stepX;
      } else {
        const headRaw = allChars.slice(0, maxCharsHere).join('');
        const tailRaw = allChars.slice(maxCharsHere).join('');
        const headText =
          !block.noIndent && headRaw.startsWith('\u3000\u3000')
            ? headRaw.slice(2)
            : headRaw;
        if (headText) {
          currentBlocks.push({
            kind: 'p',
            text: headText,
            ...(block.noIndent ? { noIndent: true } : {}),
          });
        }
        flushPage();
        if (tailRaw) {
          queue.unshift({ kind: 'p', text: tailRaw, noIndent: true });
        }
      }
    }

    if (currentBlocks.length > 0) {
      pagesOut.push(currentBlocks);
    }
    return pagesOut.length > 0 ? pagesOut : [blocks];
  }

  // Horizontal modern layout pagination
  const pagesOut: ArticleBlock[][] = [];
  let currentBlocks: ArticleBlock[] = [];
  const maxY = box.y + box.h;
  const startTopY = box.y + Math.round(pxPerMm * 2);

  const getInitialY = (firstPage: boolean): number => {
    let y = startTopY;
    if (firstPage && pageTitle && !suppressPageTitle) {
      y += Math.round(m.titleFont * (pageAuthor ? 1.55 : 2.15));
      if (pageAuthor) {
        y += Math.round(m.authorFont * 2.2);
      }
    }
    return y;
  };

  let isFirstPage = true;
  let y = getInitialY(true);
  const queue = [...blocks];

  const flushPage = () => {
    if (currentBlocks.length > 0) {
      pagesOut.push(currentBlocks);
      currentBlocks = [];
    }
    isFirstPage = false;
    y = getInitialY(false);
  };

  const tableFontPx = Math.max(9, Math.round(m.bodyFont * 0.84));
  const tableLineH = Math.round(tableFontPx * 1.45);
  const tablePadX = Math.max(4, Math.round(tableFontPx * 0.45));
  const tablePadY = Math.max(4, Math.round(tableFontPx * 0.4));

  const measureTableRowHeight = (row: ArticleTableRow, colCount: number): number => {
    const colW = box.w / Math.max(1, colCount);
    let maxLines = 1;
    for (const cell of row.cells) {
      const span = Math.max(1, cell.colSpan ?? 1);
      const cellInnerW = Math.max(tableFontPx * 1.5, colW * span - tablePadX * 2);
      measurer.setFont(`${cell.isHeader ? 700 : 400} ${tableFontPx}px ${m.font}`);
      const lines = wrapHorizontalText(measurer, cell.text || ' ', cellInnerW);
      if (lines.length > maxLines) maxLines = lines.length;
    }
    return maxLines * tableLineH + tablePadY * 2;
  };

  while (queue.length > 0) {
    const block = queue.shift()!;

    if (block.kind === 'hr') {
      const hrH = Math.round(m.bodyLineH * 0.9);
      if (y + hrH > maxY && currentBlocks.length > 0) {
        flushPage();
        queue.unshift(block);
        continue;
      }
      currentBlocks.push(block);
      y += hrH;
      continue;
    }

    if (block.kind === 'image') {
      const pct = Math.max(20, Math.min(100, block.widthPct ?? 80)) / 100;
      const drawW = Math.round(box.w * pct);
      const estImgH = Math.min(Math.round(box.h * 0.52), Math.round(drawW * 0.68));
      const capH = block.caption ? Math.round(m.bodyFont * 1.6) : 0;
      const totalH = estImgH + capH + m.bodyParaGap * 2;
      if (y + totalH > maxY && currentBlocks.length > 0) {
        flushPage();
        queue.unshift(block);
        continue;
      }
      currentBlocks.push(block);
      y += totalH;
      continue;
    }

    if (block.kind === 'table') {
      const colCount = Math.max(
        1,
        ...block.rows.map((r) =>
          r.cells.reduce((acc, c) => acc + Math.max(1, c.colSpan ?? 1), 0),
        ),
      );
      const rowHeights = block.rows.map((r) => measureTableRowHeight(r, colCount));
      const totalTableH =
        rowHeights.reduce((sum, rh) => sum + rh, 0) + m.bodyParaGap * 2;

      if (y + totalTableH <= maxY) {
        currentBlocks.push(block);
        y += totalTableH;
        continue;
      }

      // If table fits cleanly on a fresh page and current page already has content, move whole table
      const freshAvail = maxY - getInitialY(false);
      if (currentBlocks.length > 0 && totalTableH <= freshAvail) {
        flushPage();
        queue.unshift(block);
        continue;
      }

      // Otherwise split table across pages by row (repeating header row on continuation pages)
      let accH = m.bodyParaGap;
      let fitCount = 0;
      for (let i = 0; i < rowHeights.length; i += 1) {
        if (y + accH + rowHeights[i] + m.bodyParaGap <= maxY) {
          accH += rowHeights[i];
          fitCount += 1;
        } else {
          break;
        }
      }

      if (fitCount === 0 && currentBlocks.length > 0) {
        flushPage();
        queue.unshift(block);
        continue;
      }

      const takeCount = Math.max(1, fitCount);
      const headRows = block.rows.slice(0, takeCount);
      const tailRows = block.rows.slice(takeCount);
      currentBlocks.push({ kind: 'table', rows: headRows });
      y += accH + m.bodyParaGap;

      if (tailRows.length > 0) {
        flushPage();
        const firstRowIsHeader =
          block.rows.length > 1 &&
          block.rows[0].cells.length > 0 &&
          block.rows[0].cells.every((c) => c.isHeader);
        const nextRows = firstRowIsHeader ? [block.rows[0], ...tailRows] : tailRows;
        queue.unshift({ kind: 'table', rows: nextRows });
      }
      continue;
    }

    const isLeadingCenteredHeading =
      isFirstPage && currentBlocks.length === 0 && block.kind !== 'p' && suppressPageTitle;

    if (block.kind !== 'p') {
      const hFont = isLeadingCenteredHeading ? m.titleFont : m.headingSizePx[block.kind];
      const topGap = currentBlocks.length > 0 ? Math.round(hFont * 0.5) : 0;
      measurer.setFont(`700 ${hFont}px ${m.headingFont}`);
      const hLineH = Math.round(hFont * 1.4);
      const lines = wrapHorizontalText(measurer, block.text, box.w);
      const lastBaselineY = y + topGap + hFont + Math.max(0, lines.length - 1) * hLineH;
      const authorExtra =
        isLeadingCenteredHeading && pageAuthor ? Math.round(m.authorFont * 2.2) : 0;
      const bottomAfter =
        y +
        topGap +
        lines.length * hLineH +
        (isLeadingCenteredHeading
          ? Math.round(hFont * (pageAuthor ? 0.35 : 0.75))
          : Math.round(hFont * 0.35)) +
        authorExtra;

      if (lastBaselineY > maxY && currentBlocks.length > 0) {
        flushPage();
        queue.unshift(block);
        continue;
      }
      currentBlocks.push(block);
      y = bottomAfter;
      continue;
    }

    measurer.setFont(`400 ${m.bodyFont}px ${m.font}`);
    const blockAlign = block.align ?? 'left';
    const prefix = block.noIndent || blockAlign !== 'left' ? '' : '\u3000\u3000';
    const lines = wrapHorizontalText(measurer, `${prefix}${block.text}`, box.w);
    const linesFitting = Math.floor((maxY - (y + m.bodyFont)) / m.bodyLineH) + 1;

    if (linesFitting <= 0) {
      if (currentBlocks.length > 0) {
        flushPage();
        queue.unshift(block);
        continue;
      }
      const headLine = lines[0] ?? block.text;
      const headText =
        !block.noIndent && headLine.startsWith('\u3000\u3000')
          ? headLine.slice(2)
          : headLine;
      currentBlocks.push({
        kind: 'p',
        text: headText,
        ...(block.noIndent ? { noIndent: true } : {}),
        ...(block.align ? { align: block.align } : {}),
      });
      flushPage();
      const rest = lines.slice(1).join('');
      if (rest) {
        queue.unshift({
          kind: 'p',
          text: rest,
          noIndent: true,
          ...(block.align ? { align: block.align } : {}),
        });
      }
      continue;
    }

    if (lines.length <= linesFitting) {
      currentBlocks.push(block);
      y += lines.length * m.bodyLineH + m.bodyParaGap;
    } else {
      const headLines = lines.slice(0, linesFitting);
      const tailLines = lines.slice(linesFitting);
      const headJoined = headLines.join('');
      const headText =
        !block.noIndent && headJoined.startsWith('\u3000\u3000')
          ? headJoined.slice(2)
          : headJoined;
      if (headText) {
        currentBlocks.push({
          kind: 'p',
          text: headText,
          ...(block.noIndent ? { noIndent: true } : {}),
          ...(block.align ? { align: block.align } : {}),
        });
      }
      flushPage();
      const tailText = tailLines.join('');
      if (tailText) {
        queue.unshift({
          kind: 'p',
          text: tailText,
          noIndent: true,
          ...(block.align ? { align: block.align } : {}),
        });
      }
    }
  }

  if (currentBlocks.length > 0) {
    pagesOut.push(currentBlocks);
  }
  return pagesOut.length > 0 ? pagesOut : [blocks];
}

const DEFAULT_COMPILE_PX_PER_MM = 4;

/**
 * Convenience single-article splitter used by `bookCompiler.ts` so preview and
 * PDF Export share the exact same physical typography rules and fallback seam.
 */
export function splitArticleHtmlToPages(
  html: string,
  options: {
    layout: BookLayoutConfig;
    pageTitle: string;
    pageAuthor?: string;
    suppressPageTitle: boolean;
    measurer?: TextMeasurer;
    pxPerMm?: number;
  },
): string[] {
  const blocks = htmlToArticleBlocks(html);
  if (blocks.length === 0) return [html];

  const pxPerMm = options.pxPerMm ?? DEFAULT_COMPILE_PX_PER_MM;
  const { widthMm, heightMm } = resolvePaperDimensionsMm(options.layout.paperSize);
  const w = Math.round(widthMm * pxPerMm);
  const h = Math.round(heightMm * pxPerMm);
  const box = computePageContentBox(w, h, options.layout, pxPerMm);
  const measurer = options.measurer ?? resolveDefaultTextMeasurer();

  const chunks = splitArticleBlocksToFit(
    measurer,
    box,
    options.pageTitle,
    options.pageAuthor ?? '',
    blocks,
    options.suppressPageTitle,
    options.layout,
    pxPerMm,
  );
  return chunks.map((chunk) => articleBlocksToHtml(chunk));
}

const UNNUMBERED_FRONT_BACK_PAGE_TYPES = new Set<CompiledPage['type']>([
  'cover',
  'title_page',
  'copyright',
  'back_cover',
]);

/** 封面、扉页、版权页、封底不计入内页印刷页码，也不随 startPageNo 偏移。 */
export function isUnnumberedFrontBackPage(type: CompiledPage['type']): boolean {
  return UNNUMBERED_FRONT_BACK_PAGE_TYPES.has(type);
}

/**
 * Expand any article pages that overflow real measurer metrics into continuation
 * pages, and remap all page numbers, TOC entries, index refs, and lineage refs.
 * Numbered interior pages start at `startPageNo` (default 1); unnumbered front/back
 * matter pages retain positive physical indices for schema compatibility.
 */
export function remapBookCrossReferences(
  pages: CompiledPage[],
  oldToNewFirstPageNo: Map<number, number>,
  startPageNo = 1,
): CompiledPage[] {
  const remapPageNo = (oldNo: number): number =>
    oldToNewFirstPageNo.get(oldNo) ?? oldNo;
  let nextInteriorPageNo = normalizeStartPageNo(startPageNo);

  return pages.map((pg, idx) => {
    const resolvedPageNo = isUnnumberedFrontBackPage(pg.type)
      ? idx + 1
      : nextInteriorPageNo++;
    return {
      ...pg,
      pageNo: resolvedPageNo,
    ...(pg.tocEntries
      ? {
          tocEntries: pg.tocEntries.map((entry) => ({
            ...entry,
            pageNo: remapPageNo(entry.pageNo),
          })),
        }
      : {}),
    ...(pg.indexRows
      ? {
          indexRows: pg.indexRows.map((row) => ({
            ...row,
            pageRef: remapPageNo(row.pageRef),
          })),
        }
      : {}),
    ...(pg.treePersons
      ? {
          treePersons: pg.treePersons.map((tp) => ({
            ...tp,
            ...(tp.shixiPageRef ? { shixiPageRef: remapPageNo(tp.shixiPageRef) } : {}),
            ...(tp.continuationPageRef
              ? { continuationPageRef: remapPageNo(tp.continuationPageRef) }
              : {}),
            ...(tp.continuationFromPageRef
              ? { continuationFromPageRef: remapPageNo(tp.continuationFromPageRef) }
              : {}),
          })),
        }
      : {}),
    ...(pg.lineageEntries
      ? {
          lineageEntries: pg.lineageEntries.map((entry) => ({
            ...entry,
            ...(entry.fatherPageRef
              ? { fatherPageRef: remapPageNo(entry.fatherPageRef) }
              : {}),
            ...(entry.childrenRefs
              ? {
                  childrenRefs: entry.childrenRefs.map((child) => ({
                    ...child,
                    pageRef:
                      child.pageRef !== undefined ? remapPageNo(child.pageRef) : undefined,
                  })),
                }
              : {}),
          })),
        }
      : {}),
    };
  });
}

/**
 * 将编译后的所有编号内页（卷首/目录/正文/检索表/吊线图/谱系表/附录）从 `startPageNo`
 * 开始连续编号，并同步重映射目录页码与全书跨页引用（Pxx / ↘ / ↖ / 索引）。
 * 封面、扉页、版权页、封底不印刷页码，仅保留正整数占位以满足版本快照校验。
 */
export function applyBookStartPageNumbering(
  pages: CompiledPage[],
  startPageNo?: number,
): CompiledPage[] {
  if (pages.length === 0) return pages;
  const baseStart = normalizeStartPageNo(startPageNo);
  const oldToNew = new Map<number, number>();
  let nextInteriorPageNo = baseStart;

  for (const pg of pages) {
    if (!isUnnumberedFrontBackPage(pg.type)) {
      oldToNew.set(pg.pageNo, nextInteriorPageNo++);
    }
  }

  return remapBookCrossReferences(pages, oldToNew, baseStart);
}


function estimateWeightedChars(text: string): number {
  let units = 0;
  for (const ch of Array.from(text)) {
    const code = ch.codePointAt(0) ?? 0;
    units += code <= 0x7f ? 0.56 : 1.0;
  }
  return units;
}

/**
 * Height-aware pagination for `lineage_table` (谱系表) entries so neither PDF
 * Canvas rendering nor fixed-aspect DOM online preview clips overflowing rows.
 * Uses a conservative 0.84 vertical budget factor to accommodate both print pt
 * metrics and web preview px line-height.
 */
export function paginateLineageTableEntries(
  entries: readonly CompiledLineageEntry[],
  layout: BookLayoutConfig,
  showBiography: boolean,
  hasPageTitle = true,
): CompiledLineageEntry[][] {
  if (entries.length === 0) return [[]];

  const isModern = layout.lineageStyle === 'modern_double';
  const pxPerMm = 4;
  const { widthMm, heightMm } = resolvePaperDimensionsMm(layout.paperSize);
  const w = Math.round(widthMm * pxPerMm);
  const h = Math.round(heightMm * pxPerMm);
  const box = computePageContentBox(w, h, layout, pxPerMm, 'right');

  // Density scaling aligns with loose / standard / compact spacing expectations
  const densityFactor =
    layout.density === 'loose' ? 1.15 : layout.density === 'compact' ? 0.9 : 1.0;
  // Conservative usable height ratio ensuring zero clipping in both PDF Canvas and DOM preview
  const usableH = Math.max(120, Math.floor(box.h * 0.84));

  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.title, pxPerMm);
  const titleReserveH = hasPageTitle ? Math.round(titleFont * 1.9) : 0;

  if (!isModern) {
    // Classical Ou/Su 5-tier table: cap distinct generations per page to tierCount
    // and also bound total bio height to avoid overflowing a single page.
    const resolved = resolveBookLayoutOptions(layout);
    const tierCount = Math.min(10, Math.max(5, resolved.lineageTreeGenerations || 5));
    const nameFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalName, pxPerMm);
    const bodyFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalBio, pxPerMm);
    const charsPerLine = Math.max(16, Math.floor((box.w * 0.86) / bodyFont));

    const pages: CompiledLineageEntry[][] = [];
    let current: CompiledLineageEntry[] = [];
    let currentY = titleReserveH;
    let minGen = Infinity;
    let maxGen = -Infinity;

    for (const entry of entries) {
      const bioLines =
        showBiography && entry.summaryText
          ? Math.max(1, entry.summaryText.split('\n').reduce((sum, seg) => sum + Math.max(1, Math.ceil(estimateWeightedChars(seg) / charsPerLine)), 0))
          : entry.spousesText
            ? 1
            : 0;
      const entryH = Math.round(
        (nameFont * 1.65 + bioLines * bodyFont * 1.6 + bodyFont * 1.1) * densityFactor,
      );
      const nextMin = Math.min(minGen, entry.generation);
      const nextMax = Math.max(maxGen, entry.generation);
      const exceedsTier = current.length > 0 && nextMax - nextMin >= tierCount;
      const exceedsHeight = current.length > 0 && currentY + entryH > usableH;

      if (exceedsTier || exceedsHeight) {
        pages.push(current);
        current = [entry];
        currentY = titleReserveH + entryH;
        minGen = entry.generation;
        maxGen = entry.generation;
      } else {
        current.push(entry);
        currentY += entryH;
        minGen = nextMin;
        maxGen = nextMax;
      }
    }
    if (current.length > 0) pages.push(current);
    return pages;
  }

  // Modern lineage_table (ADR-0114 typography: 13pt gen header, 14pt name, 12pt body)
  const headFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernGenHeader, pxPerMm);
  const nameFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernName, pxPerMm);
  const bodyFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernBody, pxPerMm);
  const indentPx = Math.round(bodyFont * 2);
  const bodyAvailW = Math.max(bodyFont * 12, box.w - indentPx - 12);
  const charsPerLine = Math.max(12, Math.floor(bodyAvailW / bodyFont));
  const plaqueTotalH = Math.round((headFont * 1.95 + bodyFont * 1.55) * densityFactor);

  const estimateEntryHeight = (entry: CompiledLineageEntry): number => {
    let eh = Math.round(nameFont * 1.5);
    const hasBio = Boolean(showBiography && entry.summaryText);
    if (hasBio) {
      const bioLines = Math.max(
        1,
        entry.summaryText
          .split('\n')
          .reduce(
            (sum, seg) => sum + Math.max(1, Math.ceil(estimateWeightedChars(seg) / charsPerLine)),
            0,
          ),
      );
      eh += Math.round(bioLines * bodyFont * 1.62);
    } else {
      if (entry.fatherName) {
        eh += Math.round(bodyFont * 1.55);
      }
      if (entry.spousesText) {
        eh += Math.round(bodyFont * 1.55);
      }
      if (entry.childrenRefs && entry.childrenRefs.length > 0) {
        const childrenText = `子一 ${entry.childrenRefs
          .map((c) => `${c.name}${c.pageRef ? ` P${c.pageRef}` : ''}`)
          .join(' ')}`;
        const childLines = Math.max(
          1,
          Math.ceil(estimateWeightedChars(childrenText) / charsPerLine),
        );
        eh += Math.round(childLines * bodyFont * 1.58);
      }
    }
    eh += Math.round(bodyFont * 0.9);
    return Math.round(eh * densityFactor);
  };

  const pages: CompiledLineageEntry[][] = [];
  let current: CompiledLineageEntry[] = [];
  let currentY = titleReserveH;
  const seenGens = new Set<number>();

  for (const entry of entries) {
    const needsPlaque = !seenGens.has(entry.generation);
    const addH = (needsPlaque ? plaqueTotalH : 0) + estimateEntryHeight(entry);

    if (current.length > 0 && currentY + addH > usableH) {
      pages.push(current);
      current = [entry];
      seenGens.clear();
      seenGens.add(entry.generation);
      currentY = titleReserveH + plaqueTotalH + estimateEntryHeight(entry);
    } else {
      current.push(entry);
      seenGens.add(entry.generation);
      currentY += addH;
    }
  }
  if (current.length > 0) pages.push(current);
  return pages;
}

export function paginateArticlePages(
  measurer: TextMeasurer,
  pages: CompiledPage[],
  layout: BookLayoutConfig,
  w: number,
  h: number,
  pxPerMm: number,
): CompiledPage[] {
  if (pages.length === 0) return pages;
  const resolvedOpts = resolveBookLayoutOptions(layout);
  const openDirection = resolvedOpts.openDirection;
  const startPageNo = resolvedOpts.startPageNo;
  const expanded: CompiledPage[] = [];
  const oldToNewFirstPageNo = new Map<number, number>();
  let nextInteriorPageNo = startPageNo;
  let anyExpanded = false;

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (isUnnumberedFrontBackPage(page.type)) {
      expanded.push(page);
      continue;
    }

    const newStartPageNo = nextInteriorPageNo;
    oldToNewFirstPageNo.set(page.pageNo, newStartPageNo);

    if (page.type === 'lineage_table' && page.lineageEntries && page.lineageEntries.length > 1) {
      const chunks = paginateLineageTableEntries(
        page.lineageEntries,
        layout,
        resolvedOpts.showBiography,
        Boolean(page.title),
      );
      if (chunks.length > 1) {
        anyExpanded = true;
        chunks.forEach((chunkEntries, idx) => {
          expanded.push({
            ...page,
            pageNo: newStartPageNo + idx,
            lineageEntries: chunkEntries,
          });
        });
        nextInteriorPageNo += chunks.length;
        continue;
      }
      expanded.push(page);
      nextInteriorPageNo += 1;
      continue;
    }

    if (page.type !== 'article' || !page.contentHtml) {
      expanded.push(page);
      nextInteriorPageNo += 1;
      continue;
    }

    const blocks = htmlToArticleBlocks(page.contentHtml);
    if (blocks.length === 0) {
      expanded.push(page);
      nextInteriorPageNo += 1;
      continue;
    }

    const box = computePageContentBox(
      w,
      h,
      layout,
      pxPerMm,
      resolvePageBanxinSide(
        expanded.length,
        Math.max(pages.length, expanded.length + 1),
        openDirection,
      ),
    );
    const pageTitle = (page.title || '').trim();
    const pageAuthor = (page.author || '').trim();
    const suppressTitle = shouldSuppressArticlePageTitle(pageTitle, page.contentHtml);

    const chunks = splitArticleBlocksToFit(
      measurer,
      box,
      pageTitle,
      pageAuthor,
      blocks,
      suppressTitle,
      layout,
      pxPerMm,
    );

    if (chunks.length <= 1) {
      expanded.push(page);
      nextInteriorPageNo += 1;
      continue;
    }

    anyExpanded = true;
    chunks.forEach((chunkBlocks, idx) => {
      expanded.push({
        ...page,
        pageNo: newStartPageNo + idx,
        title: idx === 0 ? page.title : '',
        author: idx === 0 ? page.author : undefined,
        contentHtml: articleBlocksToHtml(chunkBlocks),
      });
    });
    nextInteriorPageNo += chunks.length;
  }

  if (!anyExpanded) return pages;
  return remapBookCrossReferences(expanded, oldToNewFirstPageNo, startPageNo);
}
