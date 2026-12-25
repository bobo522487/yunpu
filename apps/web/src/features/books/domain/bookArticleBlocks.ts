import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { resolvePageChromeGeometry } from './banxinChromeModel';
import {
  EDITOR_CSS_PX_PER_MM,
  escapeBookHtmlText,
  resolvePaperDimensionsMm,
} from './bookTypesettingSpec';

/**
 * 谱文语义块模型与 HTML ↔ ArticleBlock 双向编解码器（P3-2A）。
 */

export interface ArticleTableCell {
  text: string;
  runs?: ArticleTextRun[];
  isHeader?: boolean;
  colSpan?: number;
  rowSpan?: number;
  align?: 'left' | 'center' | 'right';
}

export interface ArticleTableRow {
  cells: ArticleTableCell[];
}

export interface ArticleTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  backgroundColor?: string;
  fontSizePx?: number;
  fontFamily?: string;
  isAnnotation?: boolean;
}

export type ArticleTextAlign = 'left' | 'center' | 'right' | 'justify';

export type ArticleBlock =
  | {
      kind: 'h1' | 'h2' | 'h3' | 'p';
      text: string;
      runs?: ArticleTextRun[];
      noIndent?: boolean;
      indentEm?: number;
      align?: ArticleTextAlign;
      lineHeight?: number;
      fontSizePx?: number;
      fontFamily?: string;
      color?: string;
      isQuote?: boolean;
      listMarker?: string;
      listDepth?: number;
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
    }
  | {
      kind: 'spacer';
    }
  | {
      kind: 'pageBreak';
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
  const re = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` +
      '`' +
      `]+))`,
    'i',
  );
  const m = attrs.match(re);
  if (!m) return '';
  return decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '').trim();
}

function readStyleProp(attrs: string, propName: string): string {
  const styleAttr = readHtmlAttr(attrs, 'style');
  if (!styleAttr) return '';
  const target = propName.toLowerCase();
  for (const decl of styleAttr.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    if (prop === target) {
      return decl.slice(colonIdx + 1).trim();
    }
  }
  return '';
}

function parseFontSizePxValue(raw: string): number | undefined {
  const clean = raw.trim();
  const pxMatch = clean.match(/^(\d+(?:\.\d+)?)px$/i);
  if (pxMatch) {
    const n = Number(pxMatch[1]);
    if (Number.isFinite(n) && n >= 8 && n <= 96) return Math.round(n * 10) / 10;
  }
  const ptMatch = clean.match(/^(\d+(?:\.\d+)?)pt$/i);
  if (ptMatch) {
    const n = Number(ptMatch[1]) * (4 / 3);
    if (Number.isFinite(n) && n >= 8 && n <= 96) return Math.round(n * 10) / 10;
  }
  return undefined;
}

function parseLineHeightValue(raw: string): number | undefined {
  const clean = raw.trim();
  if (/^\d+(?:\.\d+)?$/.test(clean)) {
    const n = Number(clean);
    if (Number.isFinite(n) && n >= 1 && n <= 4) return Math.round(n * 100) / 100;
  }
  const pctMatch = clean.match(/^(\d+(?:\.\d+)?)%$/);
  if (pctMatch) {
    const n = Number(pctMatch[1]) / 100;
    if (Number.isFinite(n) && n >= 1 && n <= 4) return Math.round(n * 100) / 100;
  }
  return undefined;
}

function parseFontFamilyValue(raw: string): string | undefined {
  const clean = raw.trim();
  return clean ? clean : undefined;
}

function parseColorValue(raw: string): string | undefined {
  const clean = raw.trim();
  if (!clean) return undefined;
  if (/^#[0-9a-f]{3,8}$/i.test(clean) || /^rgba?\([^)]+\)$/i.test(clean)) {
    return clean;
  }
  return undefined;
}

type RunStyle = Omit<ArticleTextRun, 'text'>;

function sameRunStyle(a: RunStyle, b: RunStyle): boolean {
  return (
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.italic) === Boolean(b.italic) &&
    Boolean(a.underline) === Boolean(b.underline) &&
    Boolean(a.strike) === Boolean(b.strike) &&
    (a.color ?? '') === (b.color ?? '') &&
    (a.backgroundColor ?? '') === (b.backgroundColor ?? '') &&
    (a.fontSizePx ?? 0) === (b.fontSizePx ?? 0) &&
    (a.fontFamily ?? '') === (b.fontFamily ?? '') &&
    Boolean(a.isAnnotation) === Boolean(b.isAnnotation)
  );
}

function hasAnyRunStyle(runs: ArticleTextRun[]): boolean {
  return runs.some(
    (r) =>
      r.bold ||
      r.italic ||
      r.underline ||
      r.strike ||
      r.color ||
      r.backgroundColor ||
      r.fontSizePx ||
      r.fontFamily ||
      r.isAnnotation,
  );
}

function parseInlineRunsByLine(innerHtml: string): ArticleTextRun[][] {
  const lines: ArticleTextRun[][] = [[]];
  const stack: RunStyle[] = [{}];
  const tagStack: string[] = [];

  const pushText = (rawText: string) => {
    const decoded = decodeHtmlEntities(rawText);
    if (!decoded) return;
    const style = stack[stack.length - 1] ?? {};
    const curLine = lines[lines.length - 1];
    const prev = curLine[curLine.length - 1];
    if (prev && sameRunStyle(prev, style)) {
      prev.text += decoded;
    } else {
      const run: ArticleTextRun = { text: decoded };
      if (style.bold) run.bold = true;
      if (style.italic) run.italic = true;
      if (style.underline) run.underline = true;
      if (style.strike) run.strike = true;
      if (style.color) run.color = style.color;
      if (style.backgroundColor) run.backgroundColor = style.backgroundColor;
      if (style.fontSizePx) run.fontSizePx = style.fontSizePx;
      if (style.fontFamily) run.fontFamily = style.fontFamily;
      if (style.isAnnotation) run.isAnnotation = true;
      curLine.push(run);
    }
  };

  const tokenRe = /<(\/?)([a-z][a-z0-9]*)(\s[^>]*)?(\/?)>/gi;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(innerHtml)) !== null) {
    if (match.index > cursor) {
      pushText(innerHtml.slice(cursor, match.index));
    }
    cursor = tokenRe.lastIndex;
    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] ?? '';
    const isSelfClose = match[4] === '/' || tag === 'br';

    if (tag === 'br') {
      lines.push([]);
      continue;
    }

    if (isClose) {
      for (let i = tagStack.length - 1; i >= 0; i -= 1) {
        if (tagStack[i] === tag) {
          tagStack.splice(i, 1);
          stack.splice(i + 1, 1);
          break;
        }
      }
      continue;
    }

    if (isSelfClose) continue;

    const parentStyle = stack[stack.length - 1] ?? {};
    const nextStyle: RunStyle = { ...parentStyle };
    if (tag === 'strong' || tag === 'b') nextStyle.bold = true;
    if (tag === 'em' || tag === 'i') nextStyle.italic = true;
    if (tag === 'u') nextStyle.underline = true;
    if (tag === 's' || tag === 'del' || tag === 'strike') nextStyle.strike = true;
    if (tag === 'mark') {
      nextStyle.backgroundColor =
        parseColorValue(readStyleProp(attrs, 'background-color')) ?? '#fef08a';
    }

    const fw = readStyleProp(attrs, 'font-weight').toLowerCase();
    if (fw === 'bold' || Number(fw) >= 600) nextStyle.bold = true;
    const fs = readStyleProp(attrs, 'font-style').toLowerCase();
    if (fs === 'italic') nextStyle.italic = true;
    const td = readStyleProp(attrs, 'text-decoration').toLowerCase();
    if (td.includes('underline')) nextStyle.underline = true;
    if (td.includes('line-through')) nextStyle.strike = true;

    const color = parseColorValue(readStyleProp(attrs, 'color'));
    if (color) nextStyle.color = color;
    const bgColor = parseColorValue(readStyleProp(attrs, 'background-color'));
    if (bgColor) nextStyle.backgroundColor = bgColor;
    const fontSizePx = parseFontSizePxValue(readStyleProp(attrs, 'font-size'));
    if (fontSizePx) nextStyle.fontSizePx = fontSizePx;
    const fontFamily = parseFontFamilyValue(readStyleProp(attrs, 'font-family'));
    if (fontFamily) nextStyle.fontFamily = fontFamily;
    if (readHtmlAttr(attrs, 'data-annotation-mode')) {
      nextStyle.isAnnotation = true;
    }

    tagStack.push(tag);
    stack.push(nextStyle);
  }

  if (cursor < innerHtml.length) {
    pushText(innerHtml.slice(cursor));
  }

  // Normalize whitespace within each line while preserving run boundaries
  return lines.map((line) => {
    const normalized: ArticleTextRun[] = [];
    for (const run of line) {
      const collapsed = run.text.replace(/\s+/g, ' ');
      if (!collapsed) continue;
      normalized.push({ ...run, text: collapsed });
    }
    while (normalized.length > 0 && normalized[0].text.trim() === '') {
      normalized.shift();
    }
    if (normalized.length > 0) {
      normalized[0] = { ...normalized[0], text: normalized[0].text.replace(/^\s+/, '') };
    }
    while (
      normalized.length > 0 &&
      normalized[normalized.length - 1].text.trim() === ''
    ) {
      normalized.pop();
    }
    if (normalized.length > 0) {
      const lastIdx = normalized.length - 1;
      normalized[lastIdx] = {
        ...normalized[lastIdx],
        text: normalized[lastIdx].text.replace(/\s+$/, ''),
      };
    }
    return normalized.filter((r) => r.text.length > 0);
  });
}

/** Slices a list of inline runs by Unicode code-point range `[startChar, endChar)`. */
export function sliceArticleTextRuns(
  runs: ArticleTextRun[],
  startChar: number,
  endChar: number,
): ArticleTextRun[] {
  if (endChar <= startChar) return [];
  const out: ArticleTextRun[] = [];
  let offset = 0;
  for (const run of runs) {
    const chars = Array.from(run.text);
    const runStart = offset;
    const runEnd = offset + chars.length;
    offset = runEnd;
    if (runEnd <= startChar || runStart >= endChar) continue;
    const localStart = Math.max(0, startChar - runStart);
    const localEnd = Math.min(chars.length, endChar - runStart);
    const sliced = chars.slice(localStart, localEnd).join('');
    if (!sliced) continue;
    out.push({ ...run, text: sliced });
  }
  return out;
}

function normalizeAlignToken(
  raw: string,
): ArticleTextAlign | undefined {
  const v = raw.trim().toLowerCase();
  if (v === 'left' || v === 'flex-start' || v === 'start') return 'left';
  if (v === 'right' || v === 'flex-end' || v === 'end') return 'right';
  if (v === 'center') return 'center';
  if (v === 'justify') return 'justify';
  return undefined;
}

function normalizeImageAlignToken(
  raw: ArticleTextAlign | undefined,
): 'left' | 'center' | 'right' | undefined {
  if (raw === 'left' || raw === 'center' || raw === 'right') return raw;
  return undefined;
}

function parseAlignFromAttrs(
  attrs: string,
): ArticleTextAlign | undefined {
  const m =
    attrs.match(/text-align\s*:\s*(justify|center|right|left|start|end)/i) ??
    attrs.match(/justify-content\s*:\s*(flex-start|flex-end|center|start|end|left|right)/i) ??
    attrs.match(/\bdata-align=["'](justify|center|right|left|flex-start|flex-end|start|end)["']/i) ??
    attrs.match(/\balignment=["'](center|right|left|flex-start|flex-end|start|end)["']/i) ??
    attrs.match(/\balign=["'](center|right|left|flex-start|flex-end|start|end)["']/i);
  return m ? normalizeAlignToken(m[1]) : undefined;
}

function parseTextIndentEm(raw: string): number | undefined {
  const clean = raw.trim().toLowerCase();
  if (!clean) return undefined;
  const emMatch = clean.match(/^(\d+(?:\.\d+)?)em$/);
  if (emMatch) {
    const n = Number(emMatch[1]);
    if (Number.isFinite(n) && n > 0 && n <= 8) return Math.round(n * 100) / 100;
  }
  const pxMatch = clean.match(/^(\d+(?:\.\d+)?)px$/);
  if (pxMatch) {
    const px = Number(pxMatch[1]);
    if (Number.isFinite(px) && px > 0) {
      const em = px / 19;
      if (em <= 8) return Math.round(em * 100) / 100;
    }
  }
  return undefined;
}

export const MIN_IMAGE_WIDTH_PCT = 10;

/**
 * Canonical 96dpi default prose column width derived from `DEFAULT_BOOK_LAYOUT`
 * via `banxinChromeModel` (ADR-0134 Rev 2). Used when legacy `<img>` tags specify
 * pixel widths instead of `data-width-pct` or percentage widths.
 */
export const DEFAULT_EDITOR_PROSE_WIDTH_PX = (() => {
  const paperMm = resolvePaperDimensionsMm(DEFAULT_BOOK_LAYOUT.paperSize);
  const pageWidthPx = Math.round(paperMm.widthMm * EDITOR_CSS_PX_PER_MM);
  const pageHeightPx = Math.round(paperMm.heightMm * EDITOR_CSS_PX_PER_MM);
  return resolvePageChromeGeometry({
    layout: DEFAULT_BOOK_LAYOUT,
    widthPx: pageWidthPx,
    heightPx: pageHeightPx,
    pxPerMm: EDITOR_CSS_PX_PER_MM,
    banxinSide: 'left',
    mirrorCenterTongzi: false,
  }).contentBox.w;
})();

export interface HtmlToArticleBlocksOptions {
  /** Optional active editor prose width (px) used to convert legacy px image widths to `%`. */
  referenceProseWidthPx?: number;
}

function clampImageWidthPct(n: number): number {
  return Math.max(MIN_IMAGE_WIDTH_PCT, Math.min(100, Math.round(n)));
}

function parseWidthPctFromAttrs(
  attrs: string,
  referenceProseWidthPx = DEFAULT_EDITOR_PROSE_WIDTH_PX,
): number | undefined {
  const dataPct = readHtmlAttr(attrs, 'data-width-pct');
  if (dataPct && /^\d+(?:\.\d+)?$/.test(dataPct)) {
    return clampImageWidthPct(Number(dataPct));
  }
  const styleAttr = readHtmlAttr(attrs, 'style');
  if (styleAttr) {
    for (const decl of styleAttr.split(';')) {
      const colonIdx = decl.indexOf(':');
      if (colonIdx <= 0) continue;
      const prop = decl.slice(0, colonIdx).trim().toLowerCase();
      if (prop !== 'width') continue;
      const val = decl.slice(colonIdx + 1).trim();
      const pctMatch = val.match(/^(\d+(?:\.\d+)?)%$/);
      if (pctMatch) {
        const n = Number(pctMatch[1]);
        if (Number.isFinite(n) && n > 0) return clampImageWidthPct(n);
      }
      const pxMatch = val.match(/^(\d+(?:\.\d+)?)px$/i);
      if (pxMatch) {
        const px = Number(pxMatch[1]);
        if (Number.isFinite(px) && px > 0) {
          return clampImageWidthPct((px / referenceProseWidthPx) * 100);
        }
      }
    }
  }
  const attrWidth = readHtmlAttr(attrs, 'width');
  if (attrWidth.endsWith('%')) {
    const n = Number(attrWidth.slice(0, -1));
    if (Number.isFinite(n) && n > 0) {
      return clampImageWidthPct(n);
    }
  }
  const attrPxMatch = attrWidth.match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
  if (attrPxMatch) {
    const px = Number(attrPxMatch[1]);
    if (Number.isFinite(px) && px > 0) {
      return clampImageWidthPct((px / referenceProseWidthPx) * 100);
    }
  }
  return undefined;
}

function parseImageBlockFromImgTag(
  imgAttrs: string,
  outerAttrs = '',
  figcaptionText = '',
  referenceProseWidthPx = DEFAULT_EDITOR_PROSE_WIDTH_PX,
): Extract<ArticleBlock, { kind: 'image' }> | null {
  const src = readHtmlAttr(imgAttrs, 'src');
  const assetId =
    readHtmlAttr(imgAttrs, 'data-asset-id') ||
    readHtmlAttr(outerAttrs, 'data-asset-id');
  const resolvedSrc = src || (assetId ? `asset://${assetId}` : '');
  if (!resolvedSrc) return null;
  const alt = readHtmlAttr(imgAttrs, 'alt');
  // Only render a visible caption when an explicit <figcaption> is present.
  // Bare <img> nodes (`imagePlus`) never display `data-caption` in the Puwen
  // editor, so promoting hidden `data-caption` values (e.g. legacy asset titles
  // like "图片2" or Word `.docx` auto-alt text) into preview/PDF causes ghost captions.
  const caption = figcaptionText.trim();
  const widthPct =
    parseWidthPctFromAttrs(imgAttrs, referenceProseWidthPx) ??
    parseWidthPctFromAttrs(outerAttrs, referenceProseWidthPx);
  const align = normalizeImageAlignToken(
    parseAlignFromAttrs(imgAttrs) ?? parseAlignFromAttrs(outerAttrs),
  );
  return {
    kind: 'image',
    src: resolvedSrc,
    ...(alt ? { alt } : {}),
    ...(caption ? { caption } : {}),
    ...(widthPct ? { widthPct } : {}),
    ...(align ? { align } : {}),
  };
}

function parseTableHtml(
  tableInnerHtml: string,
): Extract<ArticleBlock, { kind: 'table' }> | null {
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
      const parsedCellLines = parseInlineRunsByLine(
        rawInner.replace(/<\/p>\s*<p[^>]*>/gi, '<br />'),
      ).filter((line) => line.some((r) => r.text.trim().length > 0));
      const cellRuns: ArticleTextRun[] = [];
      parsedCellLines.forEach((line, lineIdx) => {
        if (lineIdx > 0) cellRuns.push({ text: '\n' });
        cellRuns.push(...line);
      });
      const cellText = parsedCellLines
        .map((line) => line.map((r) => r.text).join('').trim())
        .filter(Boolean)
        .join('\n');
      const colSpanVal = Number(readHtmlAttr(cellAttrs, 'colspan') || '1');
      const rowSpanVal = Number(readHtmlAttr(cellAttrs, 'rowspan') || '1');
      const align = normalizeImageAlignToken(
        parseAlignFromAttrs(cellAttrs) ??
          parseAlignFromAttrs(rawInner.match(/<p(\s[^>]*)?>/i)?.[1] ?? ''),
      );
      cells.push({
        text: cellText,
        ...(hasAnyRunStyle(cellRuns) ? { runs: cellRuns } : {}),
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

function findMatchingCloseTag(
  html: string,
  tagName: string,
  openEndIndex: number,
): { innerEnd: number; closeEnd: number } | null {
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

export function htmlToArticleBlocks(
  html?: string,
  parseOptions?: HtmlToArticleBlocksOptions,
): ArticleBlock[] {
  if (!html) return [];
  const referenceProseWidthPx =
    parseOptions?.referenceProseWidthPx &&
    Number.isFinite(parseOptions.referenceProseWidthPx) &&
    parseOptions.referenceProseWidthPx > 0
      ? parseOptions.referenceProseWidthPx
      : DEFAULT_EDITOR_PROSE_WIDTH_PX;
  const blocks: ArticleBlock[] = [];

  const pushTextWithImages = (
    fragment: string,
    options?: {
      outerAttrs?: string;
      noIndentFirstLine?: boolean;
      indentEm?: number;
      align?: ArticleTextAlign;
      lineHeight?: number;
      fontSizePx?: number;
      fontFamily?: string;
      color?: string;
      listMarker?: string;
      listDepth?: number;
    },
  ) => {
    const pushStyledSegment = (segmentHtml: string, applyNoIndent: boolean) => {
      const parsedLines = parseInlineRunsByLine(segmentHtml);
      parsedLines.forEach((lineRuns, idx) => {
        const text = lineRuns.map((r) => r.text).join('').trim();
        if (text) {
          blocks.push({
            kind: 'p',
            text,
            ...(hasAnyRunStyle(lineRuns) ? { runs: lineRuns } : {}),
            ...(applyNoIndent && idx === 0 ? { noIndent: true } : {}),
            ...(options?.indentEm !== undefined && idx === 0 ? { indentEm: options.indentEm } : {}),
            ...(options?.align ? { align: options.align } : {}),
            ...(options?.lineHeight ? { lineHeight: options.lineHeight } : {}),
            ...(options?.fontSizePx ? { fontSizePx: options.fontSizePx } : {}),
            ...(options?.fontFamily ? { fontFamily: options.fontFamily } : {}),
            ...(options?.color ? { color: options.color } : {}),
            ...(options?.listMarker ? { listMarker: options.listMarker } : {}),
            ...(options?.listDepth !== undefined ? { listDepth: options.listDepth } : {}),
          });
        }
      });
    };

    const imgRe = /<img(\s[^>]*?)\/?>/gi;
    let cursor = 0;
    let imgMatch: RegExpExecArray | null;
    while ((imgMatch = imgRe.exec(fragment)) !== null) {
      pushStyledSegment(
        fragment.slice(cursor, imgMatch.index),
        Boolean(options?.noIndentFirstLine),
      );
      const imgBlock = parseImageBlockFromImgTag(
        imgMatch[1] ?? '',
        options?.outerAttrs ?? '',
        '',
        referenceProseWidthPx,
      );
      if (imgBlock) blocks.push(imgBlock);
      cursor = imgRe.lastIndex;
    }
    pushStyledSegment(fragment.slice(cursor), false);
  };

  const scan = (input: string) => {
    const openRe =
      /<(table|figure|ul|ol|h1|h2|h3|p|div|blockquote|img|hr)(\s[^>]*)?(\/?)>/gi;
    let cursor = 0;
    let match: RegExpExecArray | null;

    while ((match = openRe.exec(input)) !== null) {
      if (match.index < cursor) continue;
      if (match.index > cursor) {
        pushTextWithImages(input.slice(cursor, match.index));
      }

      const tag = match[1].toLowerCase();
      const attrs = match[2] ?? '';
      const selfClose = match[3] === '/' || tag === 'img' || tag === 'hr';

      if (tag === 'hr') {
        if (/data-type=["']page-break["']/i.test(attrs)) {
          blocks.push({ kind: 'pageBreak' });
        } else {
          blocks.push({ kind: 'hr' });
        }
        cursor = openRe.lastIndex;
        continue;
      }

      if (tag === 'img') {
        const imgBlock = parseImageBlockFromImgTag(
          attrs,
          '',
          '',
          referenceProseWidthPx,
        );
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
        pushTextWithImages(input.slice(openRe.lastIndex));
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
        const capMatch = innerHtml.match(
          /<figcaption(?:\s[^>]*)?>([\s\S]*?)<\/figcaption>/i,
        );
        const capText = capMatch
          ? stripInlineTags(capMatch[1]).replace(/\s+/g, ' ').trim()
          : '';
        if (imgMatch) {
          const imgBlock = parseImageBlockFromImgTag(
            imgMatch[1] ?? '',
            attrs,
            capText,
            referenceProseWidthPx,
          );
          if (imgBlock) blocks.push(imgBlock);
        }
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        const liRe = /<li(\s[^>]*)?>([\s\S]*?)<\/li>/gi;
        let liMatch: RegExpExecArray | null;
        let idx = 0;
        while ((liMatch = liRe.exec(innerHtml)) !== null) {
          idx += 1;
          const liAttrs = liMatch[1] ?? '';
          const rawLiInner = liMatch[2] ?? '';
          const firstPAttrs = rawLiInner.match(/<p(\s[^>]*)?>/i)?.[1] ?? '';
          const liAlign = parseAlignFromAttrs(liAttrs) ?? parseAlignFromAttrs(firstPAttrs);
          const liLineHeight =
            parseLineHeightValue(readStyleProp(liAttrs, 'line-height')) ??
            parseLineHeightValue(readStyleProp(firstPAttrs, 'line-height'));
          const liFontSizePx =
            parseFontSizePxValue(readStyleProp(liAttrs, 'font-size')) ??
            parseFontSizePxValue(readStyleProp(firstPAttrs, 'font-size'));
          const liFontFamily =
            parseFontFamilyValue(readStyleProp(liAttrs, 'font-family')) ??
            parseFontFamilyValue(readStyleProp(firstPAttrs, 'font-family'));
          const liColor =
            parseColorValue(readStyleProp(liAttrs, 'color')) ??
            parseColorValue(readStyleProp(firstPAttrs, 'color'));
          const parsedLiLines = parseInlineRunsByLine(
            rawLiInner.replace(/<\/p>\s*<p[^>]*>/gi, ' '),
          );
          const flatRuns: ArticleTextRun[] = [];
          parsedLiLines.forEach((line, lIdx) => {
            const lineText = line.map((r) => r.text).join('').trim();
            if (!lineText) return;
            if (flatRuns.length > 0 && lIdx > 0) flatRuns.push({ text: ' ' });
            flatRuns.push(...line);
          });
          const liText = flatRuns.map((r) => r.text).join('').trim();
          if (liText) {
            const marker = tag === 'ol' ? `${idx}.` : '•';
            const prefix = `${marker} `;
            blocks.push({
              kind: 'p',
              text: `${prefix}${liText}`,
              ...(hasAnyRunStyle(flatRuns)
                ? { runs: [{ text: prefix }, ...flatRuns] }
                : {}),
              noIndent: true,
              listMarker: marker,
              listDepth: 0,
              ...(liAlign ? { align: liAlign } : {}),
              ...(liLineHeight ? { lineHeight: liLineHeight } : {}),
              ...(liFontSizePx ? { fontSizePx: liFontSizePx } : {}),
              ...(liFontFamily ? { fontFamily: liFontFamily } : {}),
              ...(liColor ? { color: liColor } : {}),
            });
          }
        }
        continue;
      }

      if (tag === 'div') {
        if (/data-type=["']page-break["']/i.test(attrs)) {
          blocks.push({ kind: 'pageBreak' });
          continue;
        }
        if (
          /<(?:table|figure|img|p|h[1-3]|ul|ol|blockquote|hr|div)[\s>/]/i.test(
            innerHtml,
          )
        ) {
          scan(innerHtml);
          continue;
        }
      }

      if (tag === 'blockquote') {
        const beforeLen = blocks.length;
        scan(innerHtml);
        for (let bi = beforeLen; bi < blocks.length; bi += 1) {
          const blk = blocks[bi];
          if (blk.kind === 'p') {
            blk.isQuote = true;
            blk.noIndent = true;
          }
        }
        continue;
      }

      const rawTextIndent = readStyleProp(attrs, 'text-indent').trim();
      const noIndent =
        /data-cont=["']1["']/i.test(attrs) ||
        /^0(?:[a-z%]+)?$/i.test(rawTextIndent);
      const indentEm = noIndent ? undefined : parseTextIndentEm(rawTextIndent);
      const align = parseAlignFromAttrs(attrs);
      const lineHeight = parseLineHeightValue(readStyleProp(attrs, 'line-height'));
      const blockFontSizePx = parseFontSizePxValue(readStyleProp(attrs, 'font-size'));
      const blockFontFamily = parseFontFamilyValue(readStyleProp(attrs, 'font-family'));
      const blockColor = parseColorValue(readStyleProp(attrs, 'color'));
      const dataListMarker = readHtmlAttr(attrs, 'data-list-marker');
      const dataListDepthRaw = readHtmlAttr(attrs, 'data-list-depth');
      const dataListDepth =
        dataListDepthRaw && /^\d+$/.test(dataListDepthRaw)
          ? Number(dataListDepthRaw)
          : undefined;
      const blockStyleExtras = {
        ...(indentEm !== undefined ? { indentEm } : {}),
        ...(lineHeight ? { lineHeight } : {}),
        ...(blockFontSizePx ? { fontSizePx: blockFontSizePx } : {}),
        ...(blockFontFamily ? { fontFamily: blockFontFamily } : {}),
        ...(blockColor ? { color: blockColor } : {}),
        ...(dataListMarker ? { listMarker: dataListMarker } : {}),
        ...(dataListDepth !== undefined ? { listDepth: dataListDepth } : {}),
      };

      if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
        const parsedLines = parseInlineRunsByLine(innerHtml);
        const flatRuns = parsedLines.flat();
        const text = flatRuns.map((r) => r.text).join(' ').replace(/\s+/g, ' ').trim();
        if (text) {
          blocks.push({
            kind: tag,
            text,
            ...(hasAnyRunStyle(flatRuns) ? { runs: flatRuns } : {}),
            ...(align ? { align } : {}),
            ...blockStyleExtras,
          });
        }
        continue;
      }

      if (/<img[\s>]/i.test(innerHtml)) {
        pushTextWithImages(innerHtml, {
          outerAttrs: attrs,
          noIndentFirstLine: noIndent,
          align,
          ...blockStyleExtras,
        });
        continue;
      }

      const parsedLines = parseInlineRunsByLine(innerHtml);
      let pushedTextLine = false;
      parsedLines.forEach((lineRuns, lineIdx) => {
        const text = lineRuns.map((r) => r.text).join('').trim();
        if (text) {
          pushedTextLine = true;
          blocks.push({
            kind: 'p',
            text,
            ...(hasAnyRunStyle(lineRuns) ? { runs: lineRuns } : {}),
            ...(noIndent && lineIdx === 0 ? { noIndent: true } : {}),
            ...(align ? { align } : {}),
            ...blockStyleExtras,
          });
        }
      });
      if (!pushedTextLine && tag === 'p') {
        blocks.push({ kind: 'spacer' });
      }
    }

    if (cursor < input.length) {
      pushTextWithImages(input.slice(cursor));
    }
  };

  scan(html);
  return blocks;
}

function serializeRunsHtml(runs: ArticleTextRun[]): string {
  return runs
    .map((run) => {
      let html = escapeBookHtmlText(run.text).replace(/\n/g, '<br />');
      const spanStyles: string[] = [];
      if (run.fontSizePx) spanStyles.push(`font-size: ${run.fontSizePx}px`);
      if (run.fontFamily) spanStyles.push(`font-family: ${run.fontFamily}`);
      if (run.color) spanStyles.push(`color: ${run.color}`);
      if (run.backgroundColor) {
        spanStyles.push(`background-color: ${run.backgroundColor}`);
      }
      if (spanStyles.length > 0) {
        html = `<span style="${spanStyles.join('; ').replace(/"/g, '&quot;')}">${html}</span>`;
      }
      if (run.isAnnotation) {
        html = `<span data-annotation-mode="footnote" class="puwen-footnote">${html}</span>`;
      }
      if (run.strike) html = `<s>${html}</s>`;
      if (run.underline) html = `<u>${html}</u>`;
      if (run.italic) html = `<em>${html}</em>`;
      if (run.bold) html = `<strong>${html}</strong>`;
      return html;
    })
    .join('');
}

export function articleBlocksToHtml(blocks: ArticleBlock[]): string {
  return blocks
    .map((b) => {
      if (b.kind === 'pageBreak') {
        return '<div data-type="page-break" class="puwen-page-break"></div>';
      }
      if (b.kind === 'hr') {
        return '<hr />';
      }
      if (b.kind === 'spacer') {
        return '<p data-spacer="1"><br /></p>';
      }
      if (b.kind === 'image') {
        const safeSrc = escapeBookHtmlText(b.src);
        const safeAlt = escapeBookHtmlText(b.alt ?? b.caption ?? '');
        const safeCap = b.caption ? escapeBookHtmlText(b.caption) : '';
        const widthAttr = b.widthPct ? ` data-width-pct="${b.widthPct}"` : '';
        const alignAttr = b.align ? ` data-align="${b.align}"` : '';
        const verticalWidthPct = clampVerticalFigureWidthPct(b.widthPct);
        const widthStyle = b.widthPct ? ` style="width: ${b.widthPct}%"` : '';
        const capHtml = safeCap ? `<figcaption>${safeCap}</figcaption>` : '';
        return `<figure class="puwen-figure"${widthAttr}${alignAttr} style="--puwen-fig-w-pct: ${verticalWidthPct}"><img src="${safeSrc}" alt="${safeAlt}"${widthStyle} />${capHtml}</figure>`;
      }
      if (b.kind === 'table') {
        const trs = b.rows
          .map((row) => {
            const tds = row.cells
              .map((cell) => {
                const tag = cell.isHeader ? 'th' : 'td';
                const cs =
                  cell.colSpan && cell.colSpan > 1
                    ? ` colspan="${cell.colSpan}"`
                    : '';
                const rs =
                  cell.rowSpan && cell.rowSpan > 1
                    ? ` rowspan="${cell.rowSpan}"`
                    : '';
                const align =
                  cell.align && cell.align !== 'left'
                    ? ` style="text-align: ${cell.align}"`
                    : '';
                const content =
                  cell.runs && cell.runs.length > 0
                    ? serializeRunsHtml(cell.runs)
                    : escapeBookHtmlText(cell.text).replace(/\n/g, '<br />');
                return `<${tag}${cs}${rs}${align}>${content}</${tag}>`;
              })
              .join('');
            return `<tr>${tds}</tr>`;
          })
          .join('');
        return `<table style="width:100%;border-collapse:collapse;margin:8px 0"><tbody>${trs}</tbody></table>`;
      }
      const innerContent =
        b.runs && b.runs.length > 0
          ? serializeRunsHtml(b.runs)
          : escapeBookHtmlText(b.text);
      const styles: string[] = [];
      if (b.align && b.align !== 'left') styles.push(`text-align: ${b.align}`);
      if (b.indentEm !== undefined && !b.noIndent) {
        styles.push(`text-indent: ${b.indentEm}em`);
      }
      if (b.lineHeight) styles.push(`line-height: ${b.lineHeight}`);
      if (b.fontSizePx) styles.push(`font-size: ${b.fontSizePx}px`);
      if (b.fontFamily) styles.push(`font-family: ${b.fontFamily}`);
      if (b.color) styles.push(`color: ${b.color}`);
      const styleAttr =
        styles.length > 0
          ? ` style="${styles.join('; ').replace(/"/g, '&quot;')}"`
          : '';
      if (b.kind === 'p') {
        const contAttr = b.noIndent && !b.isQuote ? ' data-cont="1"' : '';
        const markerAttr = b.listMarker
          ? ` data-list-marker="${escapeBookHtmlText(b.listMarker)}"`
          : '';
        const depthAttr =
          b.listDepth !== undefined ? ` data-list-depth="${b.listDepth}"` : '';
        const pHtml = `<p${contAttr}${markerAttr}${depthAttr}${styleAttr}>${innerContent}</p>`;
        return b.isQuote ? `<blockquote>${pHtml}</blockquote>` : pHtml;
      }
      return `<${b.kind}${styleAttr}>${innerContent}</${b.kind}>`;
    })
    .join('\n');
}

const DEFAULT_VERTICAL_FIGURE_WIDTH_PCT = 70;
const MIN_VERTICAL_FIGURE_WIDTH_PCT = 10;
const MAX_VERTICAL_FIGURE_WIDTH_PCT = 90;

export function clampVerticalFigureWidthPct(widthPct?: number): number {
  const value =
    typeof widthPct === 'number' && Number.isFinite(widthPct) && widthPct > 0
      ? widthPct
      : DEFAULT_VERTICAL_FIGURE_WIDTH_PCT;
  return Math.max(
    MIN_VERTICAL_FIGURE_WIDTH_PCT,
    Math.min(MAX_VERTICAL_FIGURE_WIDTH_PCT, Math.round(value)),
  );
}

function injectVerticalWidthCssVar(tagAttrs: string, widthPct: number): string {
  const existingStyle = readHtmlAttr(tagAttrs, 'style');
  if (existingStyle) {
    if (/--puwen-fig-w-pct\s*:/i.test(existingStyle)) {
      return tagAttrs;
    }
    const sep = existingStyle.trim().endsWith(';') ? ' ' : '; ';
    return tagAttrs.replace(
      /style\s*=\s*("([^"]*)"|'([^']*)')/i,
      `style="${existingStyle}${sep}--puwen-fig-w-pct: ${widthPct}"`,
    );
  }
  return `${tagAttrs} style="--puwen-fig-w-pct: ${widthPct}"`;
}

/**
 * Normalizes `<figure>` and bare `<img>` elements for `writing-mode: vertical-rl`
 * preview rendering so every image sits inside an orthogonal `<figure>` with an
 * explicit `--puwen-fig-w-pct` width variable (10%–90%, default 70%) matching
 * `splitVerticalArticleBlocks` and `pdfArticleRenderer` (ADR-0185 Rev 2).
 */
export function normalizeVerticalArticleImageHtml(
  html: string,
  referenceProseWidthPx = DEFAULT_EDITOR_PROSE_WIDTH_PX,
): string {
  if (!html || !/<(?:figure|img)\b/i.test(html)) return html;

  // 1. Annotate existing <figure>...</figure> blocks with --puwen-fig-w-pct
  const withAnnotatedFigures = html.replace(
    /<figure\b([^>]*)>([\s\S]*?)<\/figure>/gi,
    (_full, figAttrs: string, innerHtml: string) => {
      const imgMatch = innerHtml.match(/<img\b([^>]*?)\/?>/i);
      const pct = clampVerticalFigureWidthPct(
        (imgMatch
          ? parseWidthPctFromAttrs(imgMatch[1], referenceProseWidthPx)
          : undefined) ??
          parseWidthPctFromAttrs(figAttrs, referenceProseWidthPx),
      );
      const nextAttrs = injectVerticalWidthCssVar(figAttrs, pct);
      return `<figure${nextAttrs}>${innerHtml}</figure>`;
    },
  );

  // 2. Wrap bare <img /> (or single-image <p><img /></p>) outside <figure>
  const parts = withAnnotatedFigures.split(
    /(<figure\b[^>]*>[\s\S]*?<\/figure>)/gi,
  );
  return parts
    .map((part) => {
      if (/^<figure\b/i.test(part)) return part;
      const wrapImg = (imgTag: string, imgAttrs: string) => {
        const pct = clampVerticalFigureWidthPct(
          parseWidthPctFromAttrs(imgAttrs, referenceProseWidthPx),
        );
        return `<figure class="puwen-figure" data-width-pct="${pct}" style="--puwen-fig-w-pct: ${pct}">${imgTag}</figure>`;
      };
      const unwrappedP = part.replace(
        /<p\b[^>]*>\s*(<img\b([^>]*?)\/?>)\s*<\/p>/gi,
        (_m, imgTag: string, imgAttrs: string) => wrapImg(imgTag, imgAttrs),
      );
      return unwrappedP.replace(
        /(<img\b([^>]*?)\/?>)/gi,
        (_m, imgTag: string, imgAttrs: string) => wrapImg(imgTag, imgAttrs),
      );
    })
    .join('');
}
