import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookLayoutConfig } from '../types';
import type { TocPageScene } from './bookPageScene';
import {
  getBookFontStack as getCanvasFontFamily,
  ptToPx,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  drawVerticalColumn,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
} from './pdfCanvasPrimitives';

/** Canvas PDF 目录页绘制器（独立于谱文富文本渲染，高 locality）。 */
export function drawTocPage(
  ctx: WebBookDrawContext,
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
