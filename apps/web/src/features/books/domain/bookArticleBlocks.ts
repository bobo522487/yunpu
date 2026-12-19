import { escapeBookHtmlText } from './bookTypesettingSpec';

/**
 * 谱文语义块模型与 HTML ↔ ArticleBlock 双向编解码器（P3-2A）。
 */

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

function parseAlignFromAttrs(
  attrs: string,
): 'left' | 'center' | 'right' | undefined {
  const m =
    attrs.match(/text-align\s*:\s*(center|right|left)/i) ??
    attrs.match(/\bdata-align=["'](center|right|left)["']/i) ??
    attrs.match(/\balignment=["'](center|right|left)["']/i) ??
    attrs.match(/\balign=["'](center|right|left)["']/i);
  return m ? (m[1].toLowerCase() as 'left' | 'center' | 'right') : undefined;
}

export const MIN_IMAGE_WIDTH_PCT = 10;
/** Matches editor prose column width (PAGINATED_SHEET_SPEC: 720 - 96 - 42). */
const EDITOR_PROSE_WIDTH_PX = 582;

function clampImageWidthPct(n: number): number {
  return Math.max(MIN_IMAGE_WIDTH_PCT, Math.min(100, Math.round(n)));
}

function parseWidthPctFromAttrs(attrs: string): number | undefined {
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
          return clampImageWidthPct((px / EDITOR_PROSE_WIDTH_PX) * 100);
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
      return clampImageWidthPct((px / EDITOR_PROSE_WIDTH_PX) * 100);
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
  const assetId =
    readHtmlAttr(imgAttrs, 'data-asset-id') ||
    readHtmlAttr(outerAttrs, 'data-asset-id');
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

export function htmlToArticleBlocks(html?: string): ArticleBlock[] {
  if (!html) return [];
  const blocks: ArticleBlock[] = [];

  const pushTextWithImages = (
    fragment: string,
    options?: { outerAttrs?: string; noIndentFirstLine?: boolean; align?: 'left' | 'center' | 'right' },
  ) => {
    const imgRe = /<img(\s[^>]*?)\/?>/gi;
    let cursor = 0;
    let imgMatch: RegExpExecArray | null;
    while ((imgMatch = imgRe.exec(fragment)) !== null) {
      const before = stripInlineTags(fragment.slice(cursor, imgMatch.index));
      for (const line of before.split('\n')) {
        const text = line.replace(/\s+/g, ' ').trim();
        if (text) {
          blocks.push({
            kind: 'p',
            text,
            ...(options?.noIndentFirstLine ? { noIndent: true } : {}),
            ...(options?.align ? { align: options.align } : {}),
          });
        }
      }
      const imgBlock = parseImageBlockFromImgTag(
        imgMatch[1] ?? '',
        options?.outerAttrs ?? '',
      );
      if (imgBlock) blocks.push(imgBlock);
      cursor = imgRe.lastIndex;
    }
    const tail = stripInlineTags(fragment.slice(cursor));
    for (const line of tail.split('\n')) {
      const text = line.replace(/\s+/g, ' ').trim();
      if (text) {
        blocks.push({
          kind: 'p',
          text,
          ...(options?.align ? { align: options.align } : {}),
        });
      }
    }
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
          );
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
            blocks.push({
              kind: 'p',
              text: `${prefix}${liText}`,
              noIndent: true,
            });
          }
        }
        continue;
      }

      if (tag === 'div') {
        if (/data-type=["']page-break["']/i.test(attrs)) continue;
        if (
          /<(?:table|figure|img|p|h[1-3]|ul|ol|blockquote|hr|div)[\s>/]/i.test(
            innerHtml,
          )
        ) {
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

      if (/<img[\s>]/i.test(innerHtml)) {
        pushTextWithImages(innerHtml, {
          outerAttrs: attrs,
          noIndentFirstLine: noIndent,
          align,
        });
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
      pushTextWithImages(input.slice(cursor));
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
                const content = escapeBookHtmlText(cell.text).replace(
                  /\n/g,
                  '<br />',
                );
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
