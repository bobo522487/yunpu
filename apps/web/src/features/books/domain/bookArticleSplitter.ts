import type { BookLayoutConfig } from '../types';
import {
  type ArticleBlock,
  type ArticleTableRow,
  articleBlocksToHtml,
  htmlToArticleBlocks,
  MIN_IMAGE_WIDTH_PCT,
  sliceArticleTextRuns,
} from './bookArticleBlocks';
import {
  type ArticleMetrics,
  resolveArticleMetrics,
  resolveDefaultTextMeasurer,
  type TextMeasurer,
  wrapHorizontalText,
} from './bookTextMeasurer';
import {
  type ContentBox,
  computePageContentBox,
  ptToPx,
  resolvePaperDimensionsMm,
} from './bookTypesettingSpec';

type TextArticleBlock = Extract<ArticleBlock, { kind: 'h1' | 'h2' | 'h3' | 'p' }>;

function resolveBlockFontSizePx(
  block: TextArticleBlock,
  defaultFontPx: number,
  pxPerMm: number,
): number {
  let cssPx = block.fontSizePx;
  if (block.runs) {
    for (const run of block.runs) {
      if (run.fontSizePx && (!cssPx || run.fontSizePx > cssPx)) {
        cssPx = run.fontSizePx;
      }
    }
  }
  if (!cssPx) return defaultFontPx;
  return ptToPx(cssPx * 0.75, pxPerMm);
}

function buildSplitParagraphBlock(
  source: TextArticleBlock,
  text: string,
  startChar: number,
  endChar: number,
  forceNoIndent: boolean,
): TextArticleBlock {
  const slicedRuns = source.runs
    ? sliceArticleTextRuns(source.runs, startChar, endChar)
    : undefined;
  return {
    kind: 'p',
    text,
    ...(slicedRuns && slicedRuns.length > 0 ? { runs: slicedRuns } : {}),
    ...(forceNoIndent || source.noIndent ? { noIndent: true } : {}),
    ...(source.align ? { align: source.align } : {}),
    ...(source.lineHeight ? { lineHeight: source.lineHeight } : {}),
    ...(source.fontSizePx ? { fontSizePx: source.fontSizePx } : {}),
    ...(source.fontFamily ? { fontFamily: source.fontFamily } : {}),
    ...(source.isQuote ? { isQuote: true } : {}),
  };
}

/**
 * 谱文横竖双排分块切割器（基于 TextMeasurer 物理测算，P3-2A）。
 */

function splitVerticalArticleBlocks(
  box: ContentBox,
  pageTitle: string,
  pageAuthor: string,
  blocks: ArticleBlock[],
  suppressPageTitle: boolean,
  m: ArticleMetrics,
): ArticleBlock[][] {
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

    if (block.kind === 'pageBreak') {
      if (currentBlocks.length > 0) {
        flushPage();
      }
      continue;
    }

    if (block.kind === 'spacer') {
      const widthNeeded = m.bodyFont + bodyColGap;
      if (widthNeeded > availW && currentBlocks.length > 0) {
        flushPage();
        continue;
      }
      currentBlocks.push(block);
      rightEdge -= widthNeeded;
      continue;
    }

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
      const widthNeeded = Math.min(
        box.w * 0.85,
        Math.max(m.bodyFont * 5, box.w * ((block.widthPct ?? 70) / 100)),
      );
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
      const widthNeeded = Math.min(
        box.w * 0.85,
        Math.max(m.bodyFont * 8, box.w * 0.48),
      );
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
      const charsPerCol = Math.max(
        1,
        Math.floor((box.h - 16 - hFont * 0.3) / (hFont * 1.2)),
      );
      const colsNeeded = Math.max(
        1,
        Math.ceil(Array.from(block.text).length / charsPerCol),
      );
      const widthNeeded = colsNeeded * stepX + Math.round(hFont * 0.35);

      if (widthNeeded > availW && currentBlocks.length > 0) {
        flushPage();
        queue.unshift(block);
        continue;
      }
      currentBlocks.push(block);
      rightEdge -= widthNeeded;
      if (
        isFirstPage &&
        suppressPageTitle &&
        currentBlocks.length === 1 &&
        pageAuthor
      ) {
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

function splitHorizontalArticleBlocks(
  measurer: TextMeasurer,
  box: ContentBox,
  pageTitle: string,
  pageAuthor: string,
  blocks: ArticleBlock[],
  suppressPageTitle: boolean,
  m: ArticleMetrics,
  pxPerMm: number,
): ArticleBlock[][] {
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

  const measureTableRowHeight = (
    row: ArticleTableRow,
    colCount: number,
  ): number => {
    const colW = box.w / Math.max(1, colCount);
    let maxLines = 1;
    for (const cell of row.cells) {
      const span = Math.max(1, cell.colSpan ?? 1);
      const cellInnerW = Math.max(
        tableFontPx * 1.5,
        colW * span - tablePadX * 2,
      );
      measurer.setFont(
        `${cell.isHeader ? 700 : 400} ${tableFontPx}px ${m.font}`,
      );
      const lines = wrapHorizontalText(measurer, cell.text || ' ', cellInnerW);
      if (lines.length > maxLines) maxLines = lines.length;
    }
    return maxLines * tableLineH + tablePadY * 2;
  };

  while (queue.length > 0) {
    const block = queue.shift()!;

    if (block.kind === 'pageBreak') {
      if (currentBlocks.length > 0) {
        flushPage();
      }
      continue;
    }

    if (block.kind === 'spacer') {
      const spacerH = m.bodyLineH;
      if (y + spacerH > maxY && currentBlocks.length > 0) {
        flushPage();
        continue;
      }
      currentBlocks.push(block);
      y += spacerH;
      continue;
    }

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
      const pct = Math.max(MIN_IMAGE_WIDTH_PCT, Math.min(100, block.widthPct ?? 80)) / 100;
      const drawW = Math.round(box.w * pct);
      const estImgH = Math.min(
        Math.round(box.h * 0.78),
        Math.round(drawW * 0.75),
      );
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
      const rowHeights = block.rows.map((r) =>
        measureTableRowHeight(r, colCount),
      );
      const totalTableH =
        rowHeights.reduce((sum, rh) => sum + rh, 0) + m.bodyParaGap * 2;

      if (y + totalTableH <= maxY) {
        currentBlocks.push(block);
        y += totalTableH;
        continue;
      }

      const freshAvail = maxY - getInitialY(false);
      if (currentBlocks.length > 0 && totalTableH <= freshAvail) {
        flushPage();
        queue.unshift(block);
        continue;
      }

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
        const nextRows = firstRowIsHeader
          ? [block.rows[0], ...tailRows]
          : tailRows;
        queue.unshift({ kind: 'table', rows: nextRows });
      }
      continue;
    }

    const isLeadingCenteredHeading =
      isFirstPage &&
      currentBlocks.length === 0 &&
      block.kind !== 'p' &&
      suppressPageTitle;

    if (block.kind !== 'p') {
      const defaultHFont = isLeadingCenteredHeading
        ? m.titleFont
        : m.headingSizePx[block.kind];
      const hFont = resolveBlockFontSizePx(block, defaultHFont, pxPerMm);
      const hFamily = block.fontFamily || m.headingFont;
      const topGap = currentBlocks.length > 0 ? Math.round(hFont * 0.5) : 0;
      measurer.setFont(`700 ${hFont}px ${hFamily}`);
      const hLineH = block.lineHeight
        ? Math.round(hFont * block.lineHeight)
        : Math.round(hFont * 1.4);
      const lines = wrapHorizontalText(measurer, block.text, box.w);
      const lastBaselineY =
        y + topGap + hFont + Math.max(0, lines.length - 1) * hLineH;
      const authorExtra =
        isLeadingCenteredHeading && pageAuthor
          ? Math.round(m.authorFont * 2.2)
          : 0;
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

    const pFont = resolveBlockFontSizePx(block, m.bodyFont, pxPerMm);
    const pFamily = block.fontFamily || m.font;
    const pLineH = block.lineHeight
      ? Math.round(pFont * block.lineHeight)
      : Math.round(pFont * (m.bodyLineH / Math.max(1, m.bodyFont)));
    const pParaGap = Math.round(pFont * 0.4);
    const quotePadX = block.isQuote ? Math.round(pFont * 0.9) : 0;
    const quotePadY = block.isQuote ? Math.round(pFont * 0.45) : 0;
    const effectiveW = Math.max(pFont * 4, box.w - quotePadX * 2);

    measurer.setFont(`400 ${pFont}px ${pFamily}`);
    const blockAlign = block.align ?? 'left';
    const prefix =
      block.noIndent || block.isQuote || blockAlign !== 'left' ? '' : '\u3000\u3000';
    const lines = wrapHorizontalText(measurer, `${prefix}${block.text}`, effectiveW);
    const linesFitting =
      Math.floor((maxY - (y + quotePadY + pFont)) / pLineH) + 1;
    const totalChars = Array.from(block.text).length;

    if (linesFitting <= 0) {
      if (currentBlocks.length > 0) {
        flushPage();
        queue.unshift(block);
        continue;
      }
      const headLine = lines[0] ?? block.text;
      const headText =
        !block.noIndent && !block.isQuote && headLine.startsWith('\u3000\u3000')
          ? headLine.slice(2)
          : headLine;
      const headCharLen = Array.from(headText).length;
      currentBlocks.push(
        buildSplitParagraphBlock(block, headText, 0, headCharLen, Boolean(block.noIndent)),
      );
      flushPage();
      const rest = lines.slice(1).join('');
      if (rest) {
        queue.unshift(
          buildSplitParagraphBlock(block, rest, headCharLen, totalChars, true),
        );
      }
      continue;
    }

    if (lines.length <= linesFitting) {
      currentBlocks.push(block);
      y += lines.length * pLineH + quotePadY * 2 + pParaGap;
    } else {
      const headLines = lines.slice(0, linesFitting);
      const tailLines = lines.slice(linesFitting);
      const headJoined = headLines.join('');
      const headText =
        !block.noIndent && !block.isQuote && headJoined.startsWith('\u3000\u3000')
          ? headJoined.slice(2)
          : headJoined;
      const headCharLen = Array.from(headText).length;
      if (headText) {
        currentBlocks.push(
          buildSplitParagraphBlock(block, headText, 0, headCharLen, Boolean(block.noIndent)),
        );
      }
      flushPage();
      const tailText = tailLines.join('');
      if (tailText) {
        queue.unshift(
          buildSplitParagraphBlock(block, tailText, headCharLen, totalChars, true),
        );
      }
    }
  }

  if (currentBlocks.length > 0) {
    pagesOut.push(currentBlocks);
  }
  return pagesOut.length > 0 ? pagesOut : [blocks];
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
    return splitVerticalArticleBlocks(
      box,
      pageTitle,
      pageAuthor,
      blocks,
      suppressPageTitle,
      m,
    );
  }
  return splitHorizontalArticleBlocks(
    measurer,
    box,
    pageTitle,
    pageAuthor,
    blocks,
    suppressPageTitle,
    m,
    pxPerMm,
  );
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
  const { widthMm, heightMm } = resolvePaperDimensionsMm(
    options.layout.paperSize,
  );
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
