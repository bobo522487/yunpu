import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookLayoutConfig } from '../types';
import type { TocPageScene } from './bookPageScene';
import {
  formatVerticalTocPageNo,
  getBookFontStack as getCanvasFontFamily,
  mapVerticalPunctuation,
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
    const colStep = Math.round(itemFont * 2.85);
    const titleColW = Math.round(titleFont * 3.1);
    let colX = heading
      ? box.x + titleColW
      : box.x + Math.round(itemFont * 1.3);

    if (heading) {
      const headingX = box.x + Math.round(titleFont * 1.3);
      const headingStartY = box.y + Math.round(box.h * 0.2) + titleFont;
      ctx.fillStyle = ink;
      ctx.font = `500 ${titleFont}px ${font}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        mapVerticalPunctuation(heading),
        headingX,
        headingStartY,
        titleFont * 1.38,
        box.y + box.h - 12,
      );
    }

    if (entries.length === 0) {
      ctx.fillStyle = muted;
      ctx.font = `400 ${itemFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText('暂无目录条目', box.x + box.w / 2, box.y + box.h * 0.45);
      return;
    }

    const pageStep = Math.round(itemFont * 1.18);
    const bottomBaselineY = box.y + box.h - 12;
    const titleStartY = box.y + itemFont + 14;

    for (const entry of entries) {
      if (colX > box.x + box.w - itemFont * 1.2) break;
      const isVol = entry.level === 1;
      const curFont = itemFont;

      // 底部逐位页码底端对齐（个位齐底，十位自然叠于上方）
      const pageText = mapVerticalPunctuation(
        entry.verticalPageLabel ??
          formatVerticalTocPageNo(entry.pageNo, layout.pageNumberStyle),
      );
      const pageChars = Array.from(pageText);
      const pageTopBaselineY =
        bottomBaselineY - Math.max(0, pageChars.length - 1) * pageStep;
      const pageTopEdgeY = pageTopBaselineY - itemFont * 0.9;

      // 全部条目顶部齐平，自适应步距并在超长时用「︙」截断
      const rawTitleChars = Array.from(mapVerticalPunctuation(entry.title));
      const maxTitleEndY = pageTopEdgeY - 12;
      const availTitleH = Math.max(curFont, maxTitleEndY - titleStartY);
      const defaultStep = curFont * 1.22;
      const minStep = curFont * 1.02;
      let titleStep = defaultStep;
      let titleChars = rawTitleChars;
      if (
        rawTitleChars.length > 1 &&
        (rawTitleChars.length - 1) * defaultStep > availTitleH
      ) {
        const fittedStep = availTitleH / (rawTitleChars.length - 1);
        if (fittedStep >= minStep) {
          titleStep = fittedStep;
        } else {
          titleStep = minStep;
          const maxChars = Math.max(1, Math.floor(availTitleH / minStep) + 1);
          if (rawTitleChars.length > maxChars) {
            titleChars =
              maxChars >= 2
                ? [...rawTitleChars.slice(0, maxChars - 1), '︙']
                : rawTitleChars.slice(0, 1);
          }
        }
      }

      ctx.fillStyle = isVol ? ink : '#2c2724';
      ctx.font = `${isVol ? 600 : 400} ${curFont}px ${font}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        titleChars.join(''),
        colX,
        titleStartY,
        titleStep,
        maxTitleEndY + 2,
      );
      const titleBottomEdgeY =
        titleStartY +
        Math.max(0, titleChars.length - 1) * titleStep +
        curFont * 0.25;

      // 中段细密竖向点线导引
      const leaderStartY = titleBottomEdgeY + 5;
      const leaderEndY = pageTopEdgeY - 5;
      if (leaderEndY > leaderStartY + 10) {
        ctx.save();
        ctx.strokeStyle = '#5c544d';
        ctx.lineWidth = 0.9;
        ctx.setLineDash([1.5, 2.5]);
        ctx.beginPath();
        ctx.moveTo(colX, leaderStartY);
        ctx.lineTo(colX, leaderEndY);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = '#2c2724';
      ctx.font = `400 ${itemFont}px ${font}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        pageText,
        colX,
        pageTopBaselineY,
        pageStep,
        bottomBaselineY + 1,
      );
      colX += colStep;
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
