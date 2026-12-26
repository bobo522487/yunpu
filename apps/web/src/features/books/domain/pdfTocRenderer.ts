import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookLayoutConfig } from '../types';
import type { TocPageScene } from './bookPageScene';
import {
  formatVerticalTocPageNo,
  getBookFontStack as getCanvasFontFamily,
  mapVerticalPunctuation,
  ptToPx,
  resolveTocTypography,
  tokenizeVerticalRegisterText,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  drawVerticalColumn,
  drawVerticalTokensColumn,
  measureVerticalTokensHeight,
  PDF_HEADING_FONT_STACK,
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
  const tocTypo = scene.typography ?? resolveTocTypography(layout);
  const titleFontStack = layout.tocTypography?.title?.fontFamily
    ? getCanvasFontFamily(tocTypo.title.fontFamily)
    : direction === 'vertical'
      ? font
      : PDF_HEADING_FONT_STACK;
  const chapterFontStack = layout.tocTypography?.chapter?.fontFamily
    ? getCanvasFontFamily(tocTypo.chapter.fontFamily)
    : direction === 'vertical'
      ? font
      : PDF_HEADING_FONT_STACK;
  const entryFontStack = getCanvasFontFamily(tocTypo.entry.fontFamily);
  const titleFont = ptToPx(tocTypo.title.fontSizePt, pxPerMm);
  const volFont = ptToPx(tocTypo.chapter.fontSizePt, pxPerMm);
  const itemFont = ptToPx(tocTypo.entry.fontSizePt, pxPerMm);

  if (direction === 'vertical') {
    const colStep = Math.round(itemFont * 2.85);
    const titleColW = Math.round(titleFont * 3.1);
    let colX = heading
      ? box.x + box.w - titleColW
      : box.x + box.w - Math.round(itemFont * 1.3);

    if (heading) {
      const headingX = box.x + box.w - Math.round(titleFont * 1.3);
      const headingStartY = box.y + Math.round(box.h * 0.2) + titleFont;
      ctx.fillStyle = ink;
      ctx.font = `500 ${titleFont}px ${titleFontStack}`;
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
    const bottomEdgeY = box.y + box.h - 10;
    const titleTopY = box.y + 14;

    for (const entry of entries) {
      if (colX < box.x + itemFont * 1.2) break;
      const isVol = entry.level === 1;
      const curFont =
        isVol && layout.tocTypography?.chapter?.fontSizePt !== undefined
          ? volFont
          : itemFont;

      // 底部页码底端对齐（中文个位齐底；阿拉伯数字按 GB/T 15835 §13 顺时针转 90°）
      const pageText = mapVerticalPunctuation(
        entry.verticalPageLabel ??
          formatVerticalTocPageNo(entry.pageNo, layout.pageNumberStyle),
      );
      const pageTokens = tokenizeVerticalRegisterText(pageText);
      const pageTotalH = measureVerticalTokensHeight(pageTokens, pageStep);
      const pageTopEdgeY = bottomEdgeY - pageTotalH;

      // 全部条目顶部齐平，自适应步距并在超长时用「︙」截断
      const rawTitleTokens = tokenizeVerticalRegisterText(
        mapVerticalPunctuation(entry.title),
      );
      const maxTitleEndY = pageTopEdgeY - 12;
      const availTitleH = Math.max(curFont, maxTitleEndY - titleTopY);
      const defaultStep = curFont * 1.22;
      const minStep = curFont * 1.02;
      const rawWeight = measureVerticalTokensHeight(rawTitleTokens, 1);
      let titleStep = defaultStep;
      let titleTokens = rawTitleTokens;
      if (rawWeight > 0 && rawWeight * defaultStep > availTitleH) {
        const fittedStep = availTitleH / rawWeight;
        if (fittedStep >= minStep) {
          titleStep = fittedStep;
        } else {
          titleStep = minStep;
          const ellipsisBudget = availTitleH - minStep;
          const clipped: typeof rawTitleTokens = [];
          let usedH = 0;
          for (const token of rawTitleTokens) {
            const adv = token.weight * minStep;
            if (usedH + adv > ellipsisBudget && clipped.length > 0) {
              clipped.push({ text: '︙', sideways: false, weight: 1.0 });
              break;
            }
            clipped.push(token);
            usedH += adv;
          }
          titleTokens =
            clipped.length > 0 ? clipped : rawTitleTokens.slice(0, 1);
        }
      }

      ctx.fillStyle = isVol ? ink : '#2c2724';
      ctx.font = `${isVol ? 600 : 400} ${curFont}px ${isVol ? chapterFontStack : entryFontStack}`;
      const titleBottomEdgeY = drawVerticalTokensColumn(
        ctx,
        titleTokens,
        colX,
        titleTopY,
        maxTitleEndY + 2,
        curFont,
        titleStep,
      );

      // 中段细密竖向点线导引
      const leaderStartY = titleBottomEdgeY + 4;
      const leaderEndY = pageTopEdgeY - 4;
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
      ctx.font = `400 ${itemFont}px ${entryFontStack}`;
      drawVerticalTokensColumn(
        ctx,
        pageTokens,
        colX,
        pageTopEdgeY,
        bottomEdgeY + 2,
        itemFont,
        pageStep,
      );
      colX -= colStep;
    }
    return;
  }

  let y = box.y + Math.round(volFont * 1.2);
  if (heading) {
    ctx.fillStyle = ink;
    ctx.font = `700 ${titleFont}px ${titleFontStack}`;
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
    const rowFontStack = isVol ? chapterFontStack : entryFontStack;
    ctx.fillStyle = isVol ? ink : secondary;
    ctx.font = `${isVol ? 700 : 400} ${curFont}px ${rowFontStack}`;
    ctx.textAlign = 'left';
    ctx.fillText(entry.title, box.x + indent, y);

    const pageStr = entry.pageNumberLabel;
    ctx.fillStyle = muted;
    ctx.font = `400 ${itemFont}px ${entryFontStack}`;
    ctx.textAlign = 'right';
    ctx.fillText(pageStr, box.x + box.w, y);

    ctx.font = `${isVol ? 700 : 400} ${curFont}px ${rowFontStack}`;
    const titleW = ctx.measureText(entry.title).width;
    ctx.font = `400 ${itemFont}px ${entryFontStack}`;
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
