import type { BookLayoutConfig, CompiledPage } from '../types';
import type { ArticlePageScene, TocPageScene } from './bookPageScene';
import {
  createCanvasTextMeasurer,
  editorCssPxToCanvasPx,
  getBookFontStack as getCanvasFontFamily,
  htmlToArticleBlocks,
  MIN_IMAGE_WIDTH_PCT,
  paginateArticlePages,
  ptToPx,
  resolveArticleMetrics,
  resolvePaperDimensionsMm,
  sliceArticleTextRuns,
  splitArticleBlocksToFit,
  type ArticleBlock as PdfArticleBlock,
  type ArticleTableRow,
  type ArticleTextAlign,
  type ArticleTextRun,
  type ContentBox,
  type ImageAspectRatioMap,
} from './bookTypesettingEngine';
import {
  drawHorizontalParagraphs,
  drawVerticalColumn,
  loadImage,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  wrapHorizontalLines,
} from './pdfCanvasPrimitives';

/** Canvas PDF 目录页、谱文页绘制及基于 Canvas `measureText` 的文章二次校准。 */

export function splitArticleBlocksToFitCanvas(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  pageTitle: string,
  pageAuthor: string,
  blocks: PdfArticleBlock[],
  suppressPageTitle: boolean,
  layout: BookLayoutConfig,
  pxPerMm: number,
  imageAspectRatios?: ImageAspectRatioMap,
): PdfArticleBlock[][] {
  return splitArticleBlocksToFit(
    createCanvasTextMeasurer(ctx),
    box,
    pageTitle,
    pageAuthor,
    blocks,
    suppressPageTitle,
    layout,
    pxPerMm,
    imageAspectRatios,
  );
}

export function paginateArticlePagesForPdf(
  ctx: CanvasRenderingContext2D,
  pages: CompiledPage[],
  layout: BookLayoutConfig,
  w: number,
  h: number,
  pxPerMm: number,
  imageAspectRatios?: ImageAspectRatioMap,
): CompiledPage[] {
  return paginateArticlePages(
    createCanvasTextMeasurer(ctx),
    pages,
    layout,
    w,
    h,
    pxPerMm,
    imageAspectRatios,
  );
}

/**
 * Preloads real natural aspect ratios (`width / height`) for all images across
 * article pages so horizontal pagination calculates exact image heights instead
 * of guessing 4:3 (ADR-0134).
 */
export async function preloadArticleImageAspectRatios(
  pages: CompiledPage[],
): Promise<ImageAspectRatioMap> {
  const urls = new Set<string>();
  for (const page of pages) {
    if (page.type !== 'article' || !page.contentHtml) continue;
    for (const block of htmlToArticleBlocks(page.contentHtml)) {
      if (block.kind === 'image' && block.src) {
        urls.add(block.src);
      }
    }
  }
  const ratios: ImageAspectRatioMap = {};
  if (urls.size === 0) return ratios;
  await Promise.allSettled(
    Array.from(urls).map(async (src) => {
      const img = await loadImage(src);
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        ratios[src] = img.naturalWidth / img.naturalHeight;
      }
    }),
  );
  return ratios;
}

/**
 * Warms all body, heading, and inline custom font families referenced in article
 * pages before Canvas measurement and PDF rendering so web fonts do not silently
 * fall back to system sans-serif (ADR-0134).
 */
export async function warmArticleFonts(
  pages: CompiledPage[],
  layout: BookLayoutConfig,
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const fontSet = document.fonts;
  const families = new Set<string>();
  const addStack = (stack?: string) => {
    if (!stack) return;
    const primary = stack.split(',')[0]?.trim();
    if (primary) families.add(primary);
  };
  addStack(getCanvasFontFamily(layout.fontFamily));
  addStack(PDF_HEADING_FONT_STACK);

  for (const page of pages) {
    if (page.type !== 'article' || !page.contentHtml) continue;
    for (const block of htmlToArticleBlocks(page.contentHtml)) {
      if (block.kind === 'p' || block.kind === 'h1' || block.kind === 'h2' || block.kind === 'h3') {
        addStack(block.fontFamily);
        if (block.runs) {
          for (const run of block.runs) {
            addStack(run.fontFamily);
          }
        }
      }
    }
  }

  const sample = '家族谱书序言凡例谱系0123456789';
  const tasks: Promise<unknown>[] = [];
  for (const fam of families) {
    tasks.push(fontSet.load(`400 24px ${fam}`, sample));
    tasks.push(fontSet.load(`700 24px ${fam}`, sample));
  }
  if (tasks.length > 0) {
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);
  }
}

export function drawTocPage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  scene: TocPageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const font = getCanvasFontFamily(layout.fontFamily);
  const { entries, heading, direction } = scene;
  const ink = '#1c1815';
  const secondary = '#332e2a';
  const muted = '#5c544d';
  const headingFont = PDF_HEADING_FONT_STACK;
  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.toc.title, pxPerMm);
  const volFont = ptToPx(PDF_TYPOGRAPHY_PT.toc.volume, pxPerMm);
  const itemFont = ptToPx(PDF_TYPOGRAPHY_PT.toc.item, pxPerMm);

  if (direction === 'vertical') {
    let colX = box.x + box.w - itemFont * 1.1;
    if (heading) {
      ctx.fillStyle = ink;
      ctx.font = `700 ${titleFont}px ${headingFont}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        heading,
        box.x + box.w - titleFont * 0.85,
        box.y + titleFont + 10,
        titleFont * 1.28,
        box.y + box.h,
      );
      colX = box.x + box.w - titleFont * 2.35;
    }

    if (entries.length === 0) {
      ctx.fillStyle = muted;
      ctx.font = `400 ${itemFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText('暂无目录条目', box.x + box.w / 2, box.y + box.h * 0.45);
      return;
    }

    const colStep = Math.round(volFont * 1.95);
    for (const entry of entries) {
      if (colX < box.x + itemFont) break;
      const isVol = entry.level === 1;
      const curFont = isVol ? volFont : itemFont;
      ctx.fillStyle = isVol ? ink : secondary;
      ctx.font = `${isVol ? 700 : 400} ${curFont}px ${isVol ? headingFont : font}`;
      const indentY = isVol ? 0 : Math.round(itemFont * 1.6);
      drawVerticalColumn(
        ctx,
        entry.title.slice(0, 18),
        colX,
        box.y + curFont + 14 + indentY,
        curFont * 1.22,
        box.y + box.h - itemFont * 4.2,
      );
      ctx.fillStyle = muted;
      ctx.font = `400 ${itemFont}px ${font}`;
      drawVerticalColumn(
        ctx,
        entry.pageNumberLabel,
        colX,
        box.y + box.h - itemFont * 3.3,
        itemFont * 1.15,
        box.y + box.h - 6,
      );
      colX -= colStep;
    }
    return;
  }

  let y = box.y + Math.round(volFont * 1.2);
  if (heading) {
    ctx.fillStyle = ink;
    ctx.font = `700 ${titleFont}px ${headingFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(heading, box.x + box.w / 2, box.y + titleFont + 8);
    y = box.y + titleFont + Math.round(titleFont * 1.35);
  }

  if (entries.length === 0) {
    ctx.fillStyle = muted;
    ctx.font = `400 ${itemFont}px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText('暂无目录条目', box.x + box.w / 2, y + itemFont * 2);
    return;
  }

  const rowStep = Math.round(volFont * 1.9);
  const indentPx = Math.round(itemFont * 1.6);
  for (const entry of entries) {
    if (y > box.y + box.h - 12) break;
    const isVol = entry.level === 1;
    const curFont = isVol ? volFont : itemFont;
    const indent = isVol ? 0 : indentPx;
    const entryFontStack = isVol ? headingFont : font;
    ctx.fillStyle = isVol ? ink : secondary;
    ctx.font = `${isVol ? 700 : 400} ${curFont}px ${entryFontStack}`;
    ctx.textAlign = 'left';
    ctx.fillText(entry.title, box.x + indent, y);

    const pageStr = entry.pageNumberLabel;
    ctx.fillStyle = muted;
    ctx.font = `400 ${itemFont}px ${font}`;
    ctx.textAlign = 'right';
    ctx.fillText(pageStr, box.x + box.w, y);

    ctx.font = `${isVol ? 700 : 400} ${curFont}px ${entryFontStack}`;
    const titleW = ctx.measureText(entry.title).width;
    ctx.font = `400 ${itemFont}px ${font}`;
    const pageW = ctx.measureText(pageStr).width;
    const lineStart = box.x + indent + titleW + 12;
    const lineEnd = box.x + box.w - pageW - 12;
    if (lineEnd > lineStart + 10) {
      ctx.save();
      ctx.strokeStyle = '#c8bfb5';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(lineStart, y - curFont * 0.3);
      ctx.lineTo(lineEnd, y - curFont * 0.3);
      ctx.stroke();
      ctx.restore();
    }
    y += rowStep;
  }
}

function drawArticleTable(
  ctx: CanvasRenderingContext2D,
  rows: ArticleTableRow[],
  rect: { x: number; y: number; w: number; maxY: number },
  bodyFont: number,
  fontStack: string,
  ink: string,
  paperWidthMm: number,
  pxPerMm: number,
): number {
  if (rows.length === 0) return rect.y;
  const colCount = Math.max(
    1,
    ...rows.map((r) =>
      r.cells.reduce((acc, c) => acc + Math.max(1, c.colSpan ?? 1), 0),
    ),
  );
  const colW = rect.w / colCount;
  const cellFont = Math.max(9, Math.round(bodyFont * 0.84));
  const lineH = Math.round(cellFont * 1.45);
  const padX = Math.max(4, Math.round(cellFont * 0.45));
  const padY = Math.max(4, Math.round(cellFont * 0.4));

  let curY = rect.y;
  for (const row of rows) {
    const prepared = row.cells.map((cell) => {
      const span = Math.max(1, cell.colSpan ?? 1);
      const cellW = colW * span;
      const innerW = Math.max(cellFont * 1.5, cellW - padX * 2);
      ctx.font = `${cell.isHeader ? 700 : 400} ${cellFont}px ${fontStack}`;
      const lines = wrapHorizontalLines(ctx, cell.text || '', innerW);
      return { cell, cellW, lines };
    });
    const maxLines = Math.max(1, ...prepared.map((p) => p.lines.length));
    const rowH = maxLines * lineH + padY * 2;
    if (curY + rowH > rect.maxY + 4 && curY > rect.y) {
      break;
    }

    let curX = rect.x;
    for (const item of prepared) {
      const { cell, cellW, lines } = item;
      if (cell.isHeader) {
        ctx.fillStyle = '#f3efe6';
        ctx.fillRect(curX, curY, cellW, rowH);
      }
      ctx.strokeStyle = '#6b635a';
      ctx.lineWidth = 1;
      ctx.strokeRect(curX, curY, cellW, rowH);

      const align = cell.align ?? (cell.isHeader ? 'center' : 'left');
      if (cell.runs && cell.runs.length > 0) {
        drawRichHorizontalTextBlock(ctx, {
          runs: cell.runs,
          x: curX + padX,
          y: curY + padY,
          w: Math.max(cellFont * 1.5, cellW - padX * 2),
          maxY: curY + rowH - padY + 2,
          defaultFontPx: cellFont,
          defaultFontFamily: fontStack,
          defaultColor: ink,
          defaultBold: Boolean(cell.isHeader),
          lineH,
          firstLineIndentPx: 0,
          align,
          paperWidthMm,
          pxPerMm,
        });
      } else {
        ctx.fillStyle = ink;
        ctx.font = `${cell.isHeader ? 700 : 400} ${cellFont}px ${fontStack}`;
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = align;
        const textX =
          align === 'center'
            ? curX + cellW / 2
            : align === 'right'
              ? curX + cellW - padX
              : curX + padX;
        let textY = curY + padY + cellFont;
        for (const line of lines) {
          if (textY <= curY + rowH - padY + 2) {
            ctx.fillText(line, textX, textY);
          }
          textY += lineH;
        }
      }
      curX += cellW;
    }
    curY += rowH;
  }
  return curY;
}

async function drawArticleImageBlock(
  ctx: CanvasRenderingContext2D,
  block: Extract<PdfArticleBlock, { kind: 'image' }>,
  rect: { x: number; y: number; w: number; maxY: number },
  bodyFont: number,
  fontStack: string,
  muted: string,
): Promise<number> {
  const availH = Math.max(24, rect.maxY - rect.y);
  const pct = Math.max(MIN_IMAGE_WIDTH_PCT, Math.min(100, block.widthPct ?? 80)) / 100;
  const maxDrawW = Math.round(rect.w * pct);
  const capFont = Math.max(9, Math.round(bodyFont * 0.8));
  const capH = block.caption ? Math.round(capFont * 1.7) : 0;
  const maxDrawH = Math.max(24, Math.round(availH - capH));

  const img = await loadImage(block.src);
  let drawW = maxDrawW;
  let drawH = Math.min(maxDrawH, Math.round(maxDrawW * 0.65));

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const ratio = img.naturalWidth / img.naturalHeight;
    drawW = maxDrawW;
    drawH = Math.round(drawW / ratio);
    if (drawH > maxDrawH) {
      drawH = maxDrawH;
      drawW = Math.round(drawH * ratio);
    }
  }

  const align = block.align ?? 'center';
  const drawX =
    align === 'left'
      ? rect.x
      : align === 'right'
        ? rect.x + rect.w - drawW
        : rect.x + Math.round((rect.w - drawW) / 2);

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    ctx.drawImage(img, drawX, rect.y, drawW, drawH);
    ctx.strokeStyle = '#d8d0c4';
    ctx.lineWidth = 1;
    ctx.strokeRect(drawX, rect.y, drawW, drawH);
  } else {
    ctx.fillStyle = '#f7f4ee';
    ctx.fillRect(drawX, rect.y, drawW, drawH);
    ctx.strokeStyle = '#c4bbb0';
    ctx.lineWidth = 1;
    ctx.strokeRect(drawX, rect.y, drawW, drawH);
    ctx.fillStyle = muted;
    ctx.font = `400 ${capFont}px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      block.caption || block.alt || '图片加载失败',
      drawX + drawW / 2,
      rect.y + drawH / 2,
    );
    ctx.textBaseline = 'alphabetic';
  }

  let endY = rect.y + drawH;
  if (block.caption) {
    ctx.fillStyle = muted;
    ctx.font = `400 ${capFont}px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(
      block.caption,
      drawX + drawW / 2,
      endY + Math.round(capFont * 1.25),
    );
    endY += capH;
  }
  return endY;
}

function resolveEffectiveBlockFontPx(
  block: { fontSizePx?: number; runs?: ArticleTextRun[] },
  defaultFontPx: number,
  paperWidthMm: number,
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
  return cssPx ? editorCssPxToCanvasPx(cssPx, paperWidthMm, pxPerMm) : defaultFontPx;
}

function buildCanvasRunFont(
  run: ArticleTextRun,
  defaultFontPx: number,
  defaultFontFamily: string,
  defaultBold: boolean,
  paperWidthMm: number,
  pxPerMm: number,
): { fontCss: string; fontPx: number } {
  const fontPx = run.fontSizePx
    ? editorCssPxToCanvasPx(run.fontSizePx, paperWidthMm, pxPerMm)
    : run.isAnnotation
      ? Math.max(8, Math.round(defaultFontPx * 0.8))
      : defaultFontPx;
  const family = run.fontFamily || defaultFontFamily;
  const weight = defaultBold || run.bold ? '700' : '400';
  const style = run.italic ? 'italic ' : '';
  return { fontCss: `${style}${weight} ${fontPx}px ${family}`, fontPx };
}

function drawRichHorizontalTextBlock(
  ctx: CanvasRenderingContext2D,
  params: {
    runs: ArticleTextRun[];
    x: number;
    y: number;
    w: number;
    maxY: number;
    defaultFontPx: number;
    defaultFontFamily: string;
    defaultColor: string;
    defaultBold: boolean;
    lineH: number;
    firstLineIndentPx: number;
    align: ArticleTextAlign;
    paperWidthMm: number;
    pxPerMm: number;
  },
): number {
  const {
    runs,
    x,
    w,
    maxY,
    defaultFontPx,
    defaultFontFamily,
    defaultColor,
    defaultBold,
    lineH,
    firstLineIndentPx,
    align,
    paperWidthMm,
    pxPerMm,
  } = params;

  interface MeasuredSegment {
    text: string;
    fontCss: string;
    fontPx: number;
    color: string;
    backgroundColor?: string;
    underline: boolean;
    strike: boolean;
    width: number;
  }

  const wrappedLines: Array<{
    segments: MeasuredSegment[];
    totalW: number;
    indentPx: number;
    isHardBreak: boolean;
  }> = [];
  let curSegments: MeasuredSegment[] = [];
  let curW = 0;
  let curIndent = align === 'left' || align === 'justify' ? firstLineIndentPx : 0;

  const commitLine = (isHardBreak: boolean) => {
    wrappedLines.push({
      segments: curSegments,
      totalW: curW,
      indentPx: curIndent,
      isHardBreak,
    });
    curSegments = [];
    curW = 0;
    curIndent = 0;
  };

  for (const run of runs) {
    const { fontCss, fontPx } = buildCanvasRunFont(
      run,
      defaultFontPx,
      defaultFontFamily,
      defaultBold,
      paperWidthMm,
      pxPerMm,
    );
    const color = run.color || (run.isAnnotation ? '#6b5c4d' : defaultColor);
    const backgroundColor = run.backgroundColor;
    const underline = Boolean(run.underline);
    const strike = Boolean(run.strike);
    ctx.font = fontCss;
    for (const ch of Array.from(run.text)) {
      if (ch === '\n') {
        commitLine(true);
        continue;
      }
      const cw = ctx.measureText(ch).width;
      const lineLimit = Math.max(fontPx, w - curIndent);
      if (curSegments.length > 0 && curW + cw > lineLimit) {
        commitLine(false);
        ctx.font = fontCss;
      }
      const prev = curSegments[curSegments.length - 1];
      if (
        prev &&
        prev.fontCss === fontCss &&
        prev.color === color &&
        prev.backgroundColor === backgroundColor &&
        prev.underline === underline &&
        prev.strike === strike
      ) {
        prev.text += ch;
        prev.width += cw;
      } else {
        curSegments.push({
          text: ch,
          fontCss,
          fontPx,
          color,
          backgroundColor,
          underline,
          strike,
          width: cw,
        });
      }
      curW += cw;
    }
  }
  if (curSegments.length > 0 || wrappedLines.length === 0) {
    commitLine(true);
  }

  let curY = params.y;
  const lineRatio = lineH / Math.max(1, defaultFontPx);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  for (const line of wrappedLines) {
    const lineMaxFontPx = line.segments.reduce(
      (maxPx, seg) => Math.max(maxPx, seg.fontPx),
      defaultFontPx,
    );
    const baselineY = curY + lineMaxFontPx;
    if (baselineY > maxY) break;

    const lineAvailW = Math.max(defaultFontPx, w - line.indentPx);
    const slack = lineAvailW - line.totalW;
    const lineChars = line.segments.reduce(
      (sum, seg) => sum + Array.from(seg.text).length,
      0,
    );
    const shouldJustify =
      align === 'justify' &&
      !line.isHardBreak &&
      lineChars >= 2 &&
      slack > 0.5 &&
      slack < lineAvailW * 0.35;
    const extraPerGap = shouldJustify ? slack / (lineChars - 1) : 0;

    let cx =
      align === 'center'
        ? x + Math.max(0, (w - line.totalW) / 2)
        : align === 'right'
          ? x + Math.max(0, w - line.totalW)
          : x + line.indentPx;

    let charIdxInLine = 0;
    for (const seg of line.segments) {
      const segChars = Array.from(seg.text);
      const segStartX = cx;
      ctx.font = seg.fontCss;
      let segVisualW = seg.width;
      if (shouldJustify && segChars.length > 0) {
        const internalGaps = Math.max(0, segChars.length - 1);
        segVisualW = seg.width + internalGaps * extraPerGap;
        if (seg.backgroundColor) {
          ctx.save();
          ctx.fillStyle = seg.backgroundColor;
          ctx.fillRect(
            segStartX,
            baselineY - seg.fontPx * 0.88,
            segVisualW,
            seg.fontPx * 1.12,
          );
          ctx.restore();
        }
        ctx.fillStyle = seg.color;
        for (let ci = 0; ci < segChars.length; ci += 1) {
          const ch = segChars[ci];
          ctx.fillText(ch, cx, baselineY);
          cx += ctx.measureText(ch).width;
          if (charIdxInLine < lineChars - 1) {
            cx += extraPerGap;
          }
          charIdxInLine += 1;
        }
      } else {
        if (seg.backgroundColor) {
          ctx.save();
          ctx.fillStyle = seg.backgroundColor;
          ctx.fillRect(
            segStartX,
            baselineY - seg.fontPx * 0.88,
            seg.width,
            seg.fontPx * 1.12,
          );
          ctx.restore();
        }
        ctx.fillStyle = seg.color;
        ctx.fillText(seg.text, cx, baselineY);
        cx += seg.width;
        charIdxInLine += segChars.length;
      }

      if (seg.underline) {
        ctx.save();
        ctx.strokeStyle = seg.color;
        ctx.lineWidth = Math.max(1, Math.round(seg.fontPx * 0.06));
        const uy = baselineY + Math.max(1.5, seg.fontPx * 0.12);
        ctx.beginPath();
        ctx.moveTo(segStartX, uy);
        ctx.lineTo(segStartX + segVisualW, uy);
        ctx.stroke();
        ctx.restore();
      }
      if (seg.strike) {
        ctx.save();
        ctx.strokeStyle = seg.color;
        ctx.lineWidth = Math.max(1, Math.round(seg.fontPx * 0.06));
        const sy = baselineY - seg.fontPx * 0.32;
        ctx.beginPath();
        ctx.moveTo(segStartX, sy);
        ctx.lineTo(segStartX + segVisualW, sy);
        ctx.stroke();
        ctx.restore();
      }
    }
    curY += Math.max(lineH, Math.round(lineMaxFontPx * lineRatio));
  }

  return curY;
}

function drawRichVerticalTextBlock(
  ctx: CanvasRenderingContext2D,
  params: {
    runs: ArticleTextRun[];
    box: { x: number; y: number; w: number; h: number };
    defaultFontPx: number;
    defaultFontFamily: string;
    defaultColor: string;
    defaultBold: boolean;
    colGap: number;
    lineRatio: number;
    firstColIndentChars: number;
    paperWidthMm: number;
    pxPerMm: number;
  },
): number {
  const {
    runs,
    box,
    defaultFontPx,
    defaultFontFamily,
    defaultColor,
    defaultBold,
    colGap,
    lineRatio,
    firstColIndentChars,
    paperWidthMm,
    pxPerMm,
  } = params;

  const stepY = defaultFontPx * lineRatio;
  const stepX = defaultFontPx + colGap;
  let colIndex = 0;
  let colX = box.x + box.w - defaultFontPx * 0.65;
  let curY = box.y + defaultFontPx + firstColIndentChars * stepY;
  const maxY = box.y + box.h;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  for (const run of runs) {
    const { fontCss } = buildCanvasRunFont(
      run,
      defaultFontPx,
      defaultFontFamily,
      defaultBold,
      paperWidthMm,
      pxPerMm,
    );
    const color = run.color || (run.isAnnotation ? '#6b5c4d' : defaultColor);
    ctx.font = fontCss;
    ctx.fillStyle = color;

    for (const ch of Array.from(run.text)) {
      if (ch === '\n') {
        colIndex += 1;
        colX -= stepX;
        if (colX < box.x + defaultFontPx * 0.4) return colIndex;
        curY = box.y + defaultFontPx;
        continue;
      }
      if (curY > maxY) {
        colIndex += 1;
        colX -= stepX;
        if (colX < box.x + defaultFontPx * 0.4) return colIndex;
        curY = box.y + defaultFontPx;
      }
      ctx.fillText(ch, colX, curY);
      curY += stepY;
    }
  }
  return colIndex + 1;
}

export async function drawArticlePage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  scene: ArticlePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): Promise<void> {
  const m = resolveArticleMetrics(layout, pxPerMm);
  const { widthMm: paperWidthMm } = resolvePaperDimensionsMm(layout.paperSize);
  const blocks = htmlToArticleBlocks(scene.normalizedHtml);
  const ink = '#1c1815';
  const muted = '#5c544d';
  const { visibleTitle, visibleAuthor, rawAuthor, suppressTitle } = scene;
  const showPageTitle = Boolean(visibleTitle);

  if (m.isVertical) {
    let rightEdge = box.x + box.w;
    if (showPageTitle) {
      ctx.fillStyle = ink;
      ctx.font = `700 ${m.titleFont}px ${m.headingFont}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        visibleTitle,
        rightEdge - m.titleFont * 0.8,
        box.y + m.titleFont + 10,
        m.titleFont * 1.22,
        box.y + box.h - 10,
      );
      rightEdge -= m.titleFont * 1.95;
      if (visibleAuthor) {
        ctx.fillStyle = muted;
        ctx.font = `400 ${m.authorFont}px ${m.font}`;
        drawVerticalColumn(
          ctx,
          visibleAuthor,
          rightEdge - m.authorFont * 0.55,
          box.y + m.authorFont * 2.4,
          m.authorFont * 1.2,
          box.y + box.h - 10,
        );
        rightEdge -= m.authorFont * 1.65;
      }
    }
    const bodyColGap = Math.round(m.bodyFont * 0.78);
    for (let idx = 0; idx < blocks.length; idx += 1) {
      const block = blocks[idx];
      const availW = rightEdge - box.x;
      if (availW < m.bodyFont) break;
      ctx.fillStyle = ink;
      if (block.kind === 'pageBreak') {
        continue;
      }
      if (block.kind === 'spacer') {
        rightEdge -= m.bodyFont + bodyColGap;
        continue;
      }
      if (block.kind === 'hr') {
        const lineX = rightEdge - Math.round(m.bodyFont * 0.6);
        ctx.strokeStyle = '#9b948c';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lineX, box.y + 12);
        ctx.lineTo(lineX, box.y + box.h - 12);
        ctx.stroke();
        rightEdge -= Math.round(m.bodyFont * 1.2);
      } else if (block.kind === 'image') {
        const bandW = Math.min(
          availW,
          Math.max(m.bodyFont * 5, box.w * ((block.widthPct ?? 70) / 100)),
        );
        await drawArticleImageBlock(
          ctx,
          { ...block, widthPct: 100, align: 'center' },
          {
            x: rightEdge - bandW,
            y: box.y + 12,
            w: bandW,
            maxY: box.y + box.h - 12,
          },
          m.bodyFont,
          m.font,
          muted,
        );
        rightEdge -= bandW + Math.round(m.bodyFont * 0.8);
      } else if (block.kind === 'table') {
        const bandW = Math.min(availW, Math.max(m.bodyFont * 8, box.w * 0.48));
        drawArticleTable(
          ctx,
          block.rows,
          {
            x: rightEdge - bandW,
            y: box.y + 12,
            w: bandW,
            maxY: box.y + box.h - 12,
          },
          m.bodyFont,
          m.font,
          ink,
          paperWidthMm,
          pxPerMm,
        );
        rightEdge -= bandW + Math.round(m.bodyFont * 0.8);
      } else if (block.kind !== 'p') {
        const defaultHFont =
          idx === 0 && suppressTitle
            ? m.titleFont
            : m.headingSizePx[block.kind];
        const hFont = resolveEffectiveBlockFontPx(block, defaultHFont, paperWidthMm, pxPerMm);
        const hColGap = Math.round(hFont * 0.65);
        const hFamily = block.fontFamily || m.headingFont;
        const hRuns: ArticleTextRun[] =
          block.runs && block.runs.length > 0 ? block.runs : [{ text: block.text }];
        const cols = drawRichVerticalTextBlock(ctx, {
          runs: hRuns,
          box: { x: box.x, y: box.y + 8, w: availW, h: box.h - 16 },
          defaultFontPx: hFont,
          defaultFontFamily: hFamily,
          defaultColor: block.color || ink,
          defaultBold: true,
          colGap: hColGap,
          lineRatio: 1.2,
          firstColIndentChars: 0,
          paperWidthMm,
          pxPerMm,
        });
        rightEdge -= cols * (hFont + hColGap) + Math.round(hFont * 0.35);
        if (
          idx === 0 &&
          suppressTitle &&
          rawAuthor &&
          rightEdge - box.x >= m.authorFont
        ) {
          ctx.fillStyle = muted;
          ctx.font = `400 ${m.authorFont}px ${m.font}`;
          drawVerticalColumn(
            ctx,
            rawAuthor,
            rightEdge - m.authorFont * 0.55,
            box.y + m.authorFont * 2.4,
            m.authorFont * 1.2,
            box.y + box.h - 10,
          );
          rightEdge -= m.authorFont * 1.65;
        }
      } else {
        const pFont = resolveEffectiveBlockFontPx(block, m.bodyFont, paperWidthMm, pxPerMm);
        const pColGap = Math.round(pFont * 0.78);
        const pFamily = block.fontFamily || m.font;
        if (block.isQuote) {
          const ruleX = rightEdge - Math.round(pFont * 0.2);
          ctx.strokeStyle = '#8f3a2b';
          ctx.lineWidth = Math.max(2, Math.round(pFont * 0.14));
          ctx.beginPath();
          ctx.moveTo(ruleX, box.y + 12);
          ctx.lineTo(ruleX, box.y + box.h - 12);
          ctx.stroke();
          rightEdge -= Math.round(pFont * 0.55);
        }
        const pRuns: ArticleTextRun[] =
          block.runs && block.runs.length > 0 ? block.runs : [{ text: block.text }];
        const cols = drawRichVerticalTextBlock(ctx, {
          runs: pRuns,
          box: { x: box.x, y: box.y + 8, w: Math.max(pFont, rightEdge - box.x), h: box.h - 16 },
          defaultFontPx: pFont,
          defaultFontFamily: pFamily,
          defaultColor: block.color || (block.isQuote ? '#4a423a' : ink),
          defaultBold: false,
          colGap: pColGap,
          lineRatio: 1.18,
          firstColIndentChars:
            block.noIndent || block.isQuote || block.listMarker
              ? 0
              : Math.round(block.indentEm ?? 2),
          paperWidthMm,
          pxPerMm,
        });
        rightEdge -= cols * (pFont + pColGap);
      }
    }
    return;
  }

  let y = box.y + Math.round(pxPerMm * 2);
  if (showPageTitle) {
    ctx.fillStyle = ink;
    ctx.font = `700 ${m.titleFont}px ${m.headingFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(visibleTitle, box.x + box.w / 2, y + m.titleFont);
    y += Math.round(m.titleFont * (visibleAuthor ? 1.55 : 2.15));
    if (visibleAuthor) {
      ctx.fillStyle = muted;
      ctx.font = `400 ${m.authorFont}px ${m.font}`;
      ctx.textAlign = 'center';
      ctx.fillText(visibleAuthor, box.x + box.w / 2, y + m.authorFont);
      y += Math.round(m.authorFont * 2.2);
    }
  }
  const maxY = box.y + box.h;

  for (let idx = 0; idx < blocks.length; idx += 1) {
    const block = blocks[idx];
    if (y > maxY) break;
    ctx.fillStyle = ink;
    ctx.textBaseline = 'alphabetic';

    if (block.kind === 'pageBreak') {
      continue;
    }

    if (block.kind === 'spacer') {
      y += m.bodyLineH;
      continue;
    }

    if (block.kind === 'hr') {
      const midY = y + Math.round(m.bodyLineH * 0.45);
      ctx.strokeStyle = '#b8b0a4';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(box.x, midY);
      ctx.lineTo(box.x + box.w, midY);
      ctx.stroke();
      y += Math.round(m.bodyLineH * 0.9);
      continue;
    }

    if (block.kind === 'table') {
      y += m.bodyParaGap;
      y = drawArticleTable(
        ctx,
        block.rows,
        { x: box.x, y, w: box.w, maxY },
        m.bodyFont,
        m.font,
        ink,
        paperWidthMm,
        pxPerMm,
      );
      y += m.bodyParaGap;
      continue;
    }

    if (block.kind === 'image') {
      y += m.bodyParaGap;
      y = await drawArticleImageBlock(
        ctx,
        block,
        { x: box.x, y, w: box.w, maxY },
        m.bodyFont,
        m.font,
        muted,
      );
      y += m.bodyParaGap;
      continue;
    }

    if (block.kind !== 'p') {
      const isLeadingCenteredHeading = idx === 0 && suppressTitle;
      const defaultHFont = isLeadingCenteredHeading
        ? m.titleFont
        : m.headingSizePx[block.kind];
      const hFont = resolveEffectiveBlockFontPx(block, defaultHFont, paperWidthMm, pxPerMm);
      const hFamily = block.fontFamily || m.headingFont;
      if (idx > 0) y += Math.round(hFont * 0.5);
      const hAlign = isLeadingCenteredHeading ? 'center' : (block.align ?? 'left');
      const hLineH = block.lineHeight
        ? Math.round(hFont * block.lineHeight)
        : Math.round(hFont * 1.4);
      const hRuns: ArticleTextRun[] =
        block.runs && block.runs.length > 0
          ? block.runs
          : [{ text: block.text }];
      y = drawRichHorizontalTextBlock(ctx, {
        runs: hRuns,
        x: box.x,
        y,
        w: box.w,
        maxY,
        defaultFontPx: hFont,
        defaultFontFamily: hFamily,
        defaultColor: block.color || ink,
        defaultBold: true,
        lineH: hLineH,
        firstLineIndentPx: 0,
        align: hAlign,
        paperWidthMm,
        pxPerMm,
      });
      y += isLeadingCenteredHeading
        ? Math.round(hFont * (rawAuthor ? 0.35 : 0.75))
        : Math.round(hFont * 0.35);

      if (isLeadingCenteredHeading && rawAuthor && y <= maxY) {
        ctx.fillStyle = muted;
        ctx.font = `400 ${m.authorFont}px ${m.font}`;
        ctx.textAlign = 'center';
        ctx.fillText(rawAuthor, box.x + box.w / 2, y + m.authorFont);
        y += Math.round(m.authorFont * 2.2);
      }
    } else {
      const pAlign = block.align ?? 'left';
      const defaultPFont = resolveEffectiveBlockFontPx(block, m.bodyFont, paperWidthMm, pxPerMm);
      const pFamily = block.fontFamily || m.font;
      const pLineH = block.lineHeight
        ? Math.round(defaultPFont * block.lineHeight)
        : Math.round(defaultPFont * (m.bodyLineH / Math.max(1, m.bodyFont)));
      const pParaGap = Math.round(defaultPFont * 0.4);
      const allowsIndent =
        !block.noIndent &&
        !block.isQuote &&
        !block.listMarker &&
        (pAlign === 'left' || pAlign === 'justify');
      const firstLineIndentPx = allowsIndent
        ? Math.round(defaultPFont * (block.indentEm ?? 2))
        : 0;
      const hasRich =
        Boolean(block.runs && block.runs.length > 0) ||
        Boolean(block.fontSizePx) ||
        Boolean(block.fontFamily) ||
        Boolean(block.lineHeight) ||
        Boolean(block.color) ||
        Boolean(block.isQuote) ||
        Boolean(block.listMarker) ||
        block.indentEm !== undefined ||
        pAlign === 'justify';

      if (hasRich) {
        const quotePadX = block.isQuote ? Math.round(defaultPFont * 0.95) : 0;
        const quotePadY = block.isQuote ? Math.round(defaultPFont * 0.48) : 0;
        const listDepthOffset = block.listMarker
          ? Math.round(defaultPFont * ((block.listDepth ?? 0) * 1.2))
          : 0;
        const listIndentPx = block.listMarker
          ? Math.round(defaultPFont * 1.6) + listDepthOffset
          : 0;
        const startY = y;
        const baseRuns: ArticleTextRun[] =
          block.runs && block.runs.length > 0
            ? block.runs
            : [{ text: block.text }];
        const markerPrefix = block.listMarker ? `${block.listMarker} ` : '';
        const markerPrefixLen =
          markerPrefix && block.text.startsWith(markerPrefix)
            ? Array.from(markerPrefix).length
            : 0;
        const pRuns =
          markerPrefixLen > 0
            ? sliceArticleTextRuns(baseRuns, markerPrefixLen, Array.from(block.text).length)
            : baseRuns;

        if (block.listMarker && startY + defaultPFont <= maxY) {
          ctx.save();
          ctx.fillStyle = block.listMarker === '•' ? '#8f3a2b' : muted;
          ctx.font = `600 ${defaultPFont}px ${pFamily}`;
          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'left';
          ctx.fillText(block.listMarker, box.x + listDepthOffset, startY + defaultPFont);
          ctx.restore();
        }

        const nextY = drawRichHorizontalTextBlock(ctx, {
          runs: pRuns.length > 0 ? pRuns : [{ text: '' }],
          x: box.x + quotePadX + listIndentPx,
          y: startY + quotePadY,
          w: Math.max(defaultPFont * 4, box.w - quotePadX * 2 - listIndentPx),
          maxY,
          defaultFontPx: defaultPFont,
          defaultFontFamily: pFamily,
          defaultColor: block.color || (block.isQuote ? '#4a423a' : ink),
          defaultBold: false,
          lineH: pLineH,
          firstLineIndentPx,
          align: pAlign,
          paperWidthMm,
          pxPerMm,
        });
        if (block.isQuote && nextY > startY + quotePadY) {
          const barH = Math.min(maxY, nextY + quotePadY) - startY;
          ctx.save();
          ctx.fillStyle = 'rgba(155, 138, 114, 0.08)';
          ctx.fillRect(box.x, startY, box.w, barH);
          ctx.fillStyle = '#8f3a2b';
          ctx.fillRect(box.x, startY, Math.max(2, Math.round(defaultPFont * 0.16)), barH);
          ctx.restore();
          // Re-draw text crisply over the archival tint
          drawRichHorizontalTextBlock(ctx, {
            runs: pRuns.length > 0 ? pRuns : [{ text: '' }],
            x: box.x + quotePadX + listIndentPx,
            y: startY + quotePadY,
            w: Math.max(defaultPFont * 4, box.w - quotePadX * 2 - listIndentPx),
            maxY,
            defaultFontPx: defaultPFont,
            defaultFontFamily: pFamily,
            defaultColor: block.color || '#4a423a',
            defaultBold: false,
            lineH: pLineH,
            firstLineIndentPx,
            align: pAlign,
            paperWidthMm,
            pxPerMm,
          });
        }
        y = nextY + quotePadY + pParaGap;
      } else {
        ctx.font = `400 ${m.bodyFont}px ${m.font}`;
        y =
          drawHorizontalParagraphs(
            ctx,
            [block.text],
            { x: box.x, y, w: box.w, h: Math.max(0, maxY - y) },
            m.bodyFont,
            m.bodyLineH,
            firstLineIndentPx,
            m.bodyParaGap,
            pAlign,
          ) - m.bodyFont;
      }
    }
  }
}
