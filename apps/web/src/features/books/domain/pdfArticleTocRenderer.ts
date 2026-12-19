import type { BookLayoutConfig, CompiledPage } from '../types';
import type { ArticlePageScene, TocPageScene } from './bookPageScene';
import {
  createCanvasTextMeasurer,
  getBookFontStack as getCanvasFontFamily,
  htmlToArticleBlocks,
  MIN_IMAGE_WIDTH_PCT,
  paginateArticlePages,
  ptToPx,
  resolveArticleMetrics,
  splitArticleBlocksToFit,
  type ArticleBlock as PdfArticleBlock,
  type ArticleTableRow,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  drawHorizontalParagraphs,
  drawVerticalColumn,
  drawVerticalTextBlock,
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
  );
}

export function paginateArticlePagesForPdf(
  ctx: CanvasRenderingContext2D,
  pages: CompiledPage[],
  layout: BookLayoutConfig,
  w: number,
  h: number,
  pxPerMm: number,
): CompiledPage[] {
  return paginateArticlePages(
    createCanvasTextMeasurer(ctx),
    pages,
    layout,
    w,
    h,
    pxPerMm,
  );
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

      ctx.fillStyle = ink;
      ctx.font = `${cell.isHeader ? 700 : 400} ${cellFont}px ${fontStack}`;
      ctx.textBaseline = 'alphabetic';
      const align = cell.align ?? (cell.isHeader ? 'center' : 'left');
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
  const maxDrawH = Math.max(
    24,
    Math.min(Math.round(availH - capH), Math.round(rect.w * 0.72)),
  );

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

export async function drawArticlePage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  scene: ArticlePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): Promise<void> {
  const m = resolveArticleMetrics(layout, pxPerMm);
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
          Math.max(m.bodyFont * 6, box.w * ((block.widthPct ?? 60) / 100) * 0.6),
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
        );
        rightEdge -= bandW + Math.round(m.bodyFont * 0.8);
      } else if (block.kind !== 'p') {
        const hFont =
          idx === 0 && suppressTitle
            ? m.titleFont
            : m.headingSizePx[block.kind];
        const hColGap = Math.round(hFont * 0.65);
        ctx.font = `700 ${hFont}px ${m.headingFont}`;
        const cols = drawVerticalTextBlock(
          ctx,
          block.text,
          { x: box.x, y: box.y + 8, w: availW, h: box.h - 16 },
          hFont,
          hColGap,
          1.2,
          true,
        );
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
        ctx.font = `400 ${m.bodyFont}px ${m.font}`;
        const cols = drawVerticalTextBlock(
          ctx,
          block.noIndent ? block.text : `\u3000\u3000${block.text}`,
          { x: box.x, y: box.y + 8, w: availW, h: box.h - 16 },
          m.bodyFont,
          bodyColGap,
          1.18,
          true,
        );
        rightEdge -= cols * (m.bodyFont + bodyColGap);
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
      const hFont = isLeadingCenteredHeading
        ? m.titleFont
        : m.headingSizePx[block.kind];
      if (idx > 0) y += Math.round(hFont * 0.5);
      ctx.font = `700 ${hFont}px ${m.headingFont}`;
      const hAlign = isLeadingCenteredHeading ? 'center' : (block.align ?? 'left');
      ctx.textAlign = hAlign;
      const hAnchorX =
        hAlign === 'center'
          ? box.x + box.w / 2
          : hAlign === 'right'
            ? box.x + box.w
            : box.x;
      const hLineH = Math.round(hFont * 1.4);
      const lines = wrapHorizontalLines(ctx, block.text, box.w);
      y += hFont;
      for (const line of lines) {
        if (y > maxY) break;
        ctx.fillText(line, hAnchorX, y);
        y += hLineH;
      }
      y -= hFont;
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
      ctx.font = `400 ${m.bodyFont}px ${m.font}`;
      y =
        drawHorizontalParagraphs(
          ctx,
          [block.text],
          { x: box.x, y, w: box.w, h: Math.max(0, maxY - y) },
          m.bodyFont,
          m.bodyLineH,
          block.noIndent || pAlign !== 'left' ? 0 : m.bodyFont * 2,
          m.bodyParaGap,
          pAlign,
        ) - m.bodyFont;
    }
  }
}
