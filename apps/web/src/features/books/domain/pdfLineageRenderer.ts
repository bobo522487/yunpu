import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookLayoutConfig } from '../types';
import type { BiographyTextSpan } from './bookBiographyHighlight';
import {
  type LineageIndexPageScene,
  type LineageTablePageScene,
} from './bookPageScene';
import {
  getBookFontStack as getCanvasFontFamily,
  mapVerticalRegisterPunctuation,
  ptToPx,
  resolveRegisterTypography,
  tokenizeVerticalRegisterText,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  drawChamferedPlaque,
  drawImageCover,
  drawVerticalColumn,
  drawVerticalRichTextBlock,
  drawVerticalTokensColumn,
  drawWrappedRichHorizontalLines,
  loadImage,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
} from './pdfCanvasPrimitives';
import {
  buildHorizontalIndexColumns,
  buildVerticalIndexTiers,
  normalizeIndexColumnCount,
} from './bookIndexLayout';
import { groupIndexRowsByStrokeAndPinyin } from './chineseIndexGrouper';
import {
  computeEulerTitleReserveH,
  computeEulerTypographyPx,
  EULER_BADGE_WIDTH_RATIO,
  EULER_CHAR_STEP_RATIO,
} from './eulerRegisterLayout';
import { drawPdfGenerationTitlePlaque } from './pdfGenerationPlaque';

export { drawLineageTreePage } from './pdfLineageTreeRenderer';

/** Canvas PDF 世系三页（族人检索表、横竖吊线图、现代/古籍世系表）绘制器（消费 `PageRenderScene` IR）。 */

export function drawLineageIndexPage(
  ctx: WebBookDrawContext,
  box: ContentBox,
  scene: LineageIndexPageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const font = getCanvasFontFamily(layout.fontFamily);
  const cols = normalizeIndexColumnCount(scene.columns);
  const isModern = scene.isModernStrokeLayout;
  const pageNumberStyle = layout.pageNumberStyle ?? 'arabic';
  const effectiveGroups =
    scene.strokeGroups.length > 0
      ? scene.strokeGroups
      : groupIndexRowsByStrokeAndPinyin(
          scene.classicalRows.map((r) => ({
            name: r.name,
            generation: r.generation,
            fatherName: r.fatherName,
            pageRef: r.targetPageNo,
          })),
        );

  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.index.title, pxPerMm);
  if (scene.title) {
    ctx.fillStyle = '#1c1815';
    ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(scene.title, box.x + box.w / 2, box.y + titleFont + 4);
  }

  const startY = scene.title
    ? box.y + titleFont + Math.round(titleFont * 0.85)
    : box.y + Math.round(pxPerMm * 1.5);
  const availH = Math.max(40, box.h - (startY - box.y));

  if (scene.tableDirection === 'vertical') {
    const verticalLayout = buildVerticalIndexTiers(
      effectiveGroups,
      cols,
      pageNumberStyle,
    );
    const tierH = availH / verticalLayout.tierCount;
    const slotW = box.w / verticalLayout.slotsPerTier;
    const borderColor = isModern ? '#b9b1a6' : '#a86b5e';

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 0.8;
    for (let t = 0; t <= verticalLayout.tierCount; t++) {
      const ly = startY + t * tierH;
      ctx.beginPath();
      ctx.moveTo(box.x, ly);
      ctx.lineTo(box.x + box.w, ly);
      ctx.stroke();
    }

    const baseFont = Math.max(
      ptToPx(PDF_TYPOGRAPHY_PT.index.cellMin, pxPerMm),
      Math.min(ptToPx(PDF_TYPOGRAPHY_PT.index.cell, pxPerMm), slotW * 0.56),
    );
    const genFont = Math.max(baseFont * 0.78, ptToPx(6.8, pxPerMm));
    const pageFont = Math.max(baseFont * 0.82, ptToPx(7.2, pxPerMm));

    for (const tier of verticalLayout.tiers) {
      const tierTop = startY + tier.tierIndex * tierH;
      const padY = Math.max(4, tierH * 0.05);
      const innerTop = tierTop + padY;
      const innerBottom = tierTop + tierH - padY;

      tier.slots.forEach((slot, sIdx) => {
        const rightEdge = box.x + box.w - sIdx * slotW;
        const centerX = rightEdge - slotW / 2;

        if (slot.kind === 'stroke') {
          const boxW = Math.max(10, slotW * 0.78);
          const bx = centerX - boxW / 2;
          const bh = Math.max(16, innerBottom - innerTop);
          if (isModern) {
            ctx.fillStyle = '#1c1815';
            ctx.fillRect(bx, innerTop, boxW, bh);
            ctx.fillStyle = '#ffffff';
          } else {
            ctx.fillStyle = '#f8f2ee';
            ctx.fillRect(bx, innerTop, boxW, bh);
            ctx.strokeStyle = '#8f3a2b';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(bx, innerTop, boxW, bh);
            ctx.fillStyle = '#8f3a2b';
          }
          const chars = Array.from(slot.label);
          const strokeFont = baseFont * 0.92;
          const stepY = baseFont * 1.15;
          const textH = chars.length * stepY;
          const textStartY = innerTop + Math.max(2, (bh - textH) / 2) + strokeFont * 0.85;
          ctx.font = `700 ${strokeFont}px ${PDF_HEADING_FONT_STACK}`;
          ctx.textAlign = 'center';
          drawVerticalColumn(
            ctx,
            slot.label,
            centerX,
            textStartY,
            stepY,
            innerBottom,
          );
          return;
        }

        if (slot.kind === 'initial') {
          ctx.fillStyle = isModern ? '#5c544d' : '#8f3a2b';
          ctx.font = `700 ${genFont}px ${PDF_HEADING_FONT_STACK}`;
          ctx.textAlign = 'center';
          ctx.fillText(slot.initial, centerX, innerTop + genFont);
          ctx.strokeStyle = '#d6cfc7';
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(centerX, innerTop + genFont + 4);
          ctx.lineTo(centerX, innerBottom - 2);
          ctx.stroke();
          return;
        }

        const nameStepY = baseFont * 1.08;
        ctx.fillStyle = '#1c1815';
        ctx.font = `500 ${baseFont}px ${font}`;
        ctx.textAlign = 'center';
        const nameEndY = drawVerticalColumn(
          ctx,
          slot.name,
          centerX,
          innerTop + baseFont * 0.88,
          nameStepY,
          innerBottom - pageFont - 6,
        );

        const pageY = innerBottom - 1;
        ctx.fillStyle = '#3f3832';
        ctx.font = `500 ${pageFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.fillText(slot.compactPageLabel, centerX, pageY);

        let bottomOccupiedTop = pageY - pageFont - 2;
        if (slot.generationLabel) {
          const genChars = Array.from(slot.generationLabel);
          const genStepY = genFont * 1.05;
          const genStartY =
            bottomOccupiedTop - genChars.length * genStepY;
          if (genStartY > nameEndY + 2) {
            ctx.fillStyle = '#7a7167';
            ctx.font = `400 ${genFont}px ${font}`;
            ctx.textAlign = 'center';
            drawVerticalColumn(
              ctx,
              slot.generationLabel,
              centerX,
              genStartY + genFont * 0.88,
              genStepY,
              bottomOccupiedTop + genFont,
            );
            bottomOccupiedTop = genStartY - 2;
          }
        }

        if (bottomOccupiedTop - nameEndY > 6) {
          ctx.strokeStyle = '#c8c0b4';
          ctx.lineWidth = 0.6;
          ctx.setLineDash?.([1.5, 2.2]);
          ctx.beginPath();
          ctx.moveTo(centerX, nameEndY + 3);
          ctx.lineTo(centerX, bottomOccupiedTop - 2);
          ctx.stroke();
          ctx.setLineDash?.([]);
        }
      });
    }
    return;
  }

  // Horizontal deterministic N-column layout (matches Web preview 1:1)
  const columns = buildHorizontalIndexColumns(
    effectiveGroups,
    cols,
    pageNumberStyle,
  );
  const colGap = Math.max(8, Math.round(box.w * 0.018));
  const colWidth = (box.w - colGap * (cols - 1)) / cols;

  ctx.strokeStyle = isModern ? '#c8c2ba' : '#c6a59d';
  ctx.lineWidth = 0.8;
  for (let c = 1; c < cols; c++) {
    const divX = box.x + c * colWidth + (c - 0.5) * colGap;
    ctx.beginPath();
    ctx.moveTo(divX, startY);
    ctx.lineTo(divX, box.y + box.h - 4);
    ctx.stroke();
  }

  const maxColWeight = Math.max(
    1,
    ...columns.map((col) =>
      col.reduce(
        (sum, item) =>
          sum + (item.kind === 'stroke' ? 1.55 : item.kind === 'initial' ? 1.15 : 1),
        0,
      ),
    ),
  );
  const targetCellFont = ptToPx(PDF_TYPOGRAPHY_PT.index.cell, pxPerMm);
  const minCellFont = ptToPx(PDF_TYPOGRAPHY_PT.index.cellMin, pxPerMm);
  const rowH = Math.min(
    Math.round(targetCellFont * 1.62),
    Math.max(Math.round(minCellFont * 1.35), availH / maxColWeight),
  );
  const cellFont = Math.max(
    minCellFont,
    Math.min(targetCellFont, rowH * 0.64, Math.round(colWidth * 0.12)),
  );
  const genFont = Math.max(cellFont * 0.82, ptToPx(6.8, pxPerMm));
  const strokeH = rowH * 1.45;
  const initH = rowH * 1.1;

  columns.forEach((colItems, colIdx) => {
    const cx = box.x + colIdx * (colWidth + colGap);
    let cursorY = startY;

    for (const item of colItems) {
      if (item.kind === 'stroke') {
        const pillH = Math.max(12, strokeH - 4);
        if (isModern) {
          const radius = Math.max(2, Math.round(pillH * 0.18));
          ctx.fillStyle = '#1c1815';
          ctx.beginPath();
          ctx.roundRect(cx + 2, cursorY + 1, colWidth - 4, pillH, radius);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
        } else {
          ctx.fillStyle = '#f8f2ee';
          ctx.fillRect(cx + 2, cursorY + 1, colWidth - 4, pillH);
          ctx.strokeStyle = '#8f3a2b';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(cx + 2, cursorY + 1);
          ctx.lineTo(cx + colWidth - 2, cursorY + 1);
          ctx.moveTo(cx + 2, cursorY + 1 + pillH);
          ctx.lineTo(cx + colWidth - 2, cursorY + 1 + pillH);
          ctx.stroke();
          ctx.fillStyle = '#8f3a2b';
        }
        ctx.font = `700 ${Math.round(cellFont * 0.96)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(item.label, cx + colWidth / 2, cursorY + 1 + pillH * 0.72);
        cursorY += strokeH;
        continue;
      }

      if (item.kind === 'initial') {
        const midY = cursorY + initH * 0.55;
        ctx.fillStyle = '#6b635b';
        ctx.font = `700 ${Math.round(cellFont * 0.88)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(item.label, cx + colWidth / 2, cursorY + initH * 0.74);
        const labelW = ctx.measureText(item.label).width + 8;
        const leftEnd = cx + colWidth / 2 - labelW / 2;
        const rightStart = cx + colWidth / 2 + labelW / 2;
        ctx.strokeStyle = '#d6cfc7';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        if (leftEnd > cx + 4) {
          ctx.moveTo(cx + 4, midY);
          ctx.lineTo(leftEnd, midY);
        }
        if (rightStart < cx + colWidth - 4) {
          ctx.moveTo(rightStart, midY);
          ctx.lineTo(cx + colWidth - 4, midY);
        }
        ctx.stroke();
        cursorY += initH;
        continue;
      }

      const baselineY = cursorY + rowH * 0.72;
      ctx.fillStyle = '#1c1815';
      ctx.font = `500 ${cellFont}px ${font}`;
      ctx.textAlign = 'left';
      ctx.fillText(item.name, cx + 3, baselineY);
      const nameW = ctx.measureText(item.name).width;

      let leftEndX = cx + 3 + nameW;
      if (item.generationLabel) {
        ctx.fillStyle = '#7a7167';
        ctx.font = `400 ${genFont}px ${font}`;
        ctx.fillText(item.generationLabel, leftEndX + 3, baselineY);
        leftEndX += 3 + ctx.measureText(item.generationLabel).width;
      }

      ctx.fillStyle = '#1c1815';
      ctx.font = `500 ${cellFont}px ${font}`;
      ctx.textAlign = 'right';
      ctx.fillText(item.compactPageLabel, cx + colWidth - 3, baselineY);
      const pageW = ctx.measureText(item.compactPageLabel).width;
      const rightStartX = cx + colWidth - 3 - pageW;

      if (rightStartX - leftEndX > 8) {
        ctx.strokeStyle = '#c8c0b4';
        ctx.lineWidth = 0.6;
        ctx.setLineDash?.([1.2, 2.2]);
        ctx.beginPath();
        ctx.moveTo(leftEndX + 4, baselineY - cellFont * 0.2);
        ctx.lineTo(rightStartX - 4, baselineY - cellFont * 0.2);
        ctx.stroke();
        ctx.setLineDash?.([]);
      }

      cursorY += rowH;
    }
  });
}

export async function drawLineageTablePage(
  ctx: WebBookDrawContext,
  box: ContentBox,
  scene: LineageTablePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): Promise<void> {
  const regTypo = resolveRegisterTypography(layout, pxPerMm);
  const bodyFontFamily = regTypo.bodyFontFamily;
  const nameFontFamily = regTypo.nameFontFamily;
  const headingFontFamily = regTypo.headingFontFamily;
  const titleFontFamily = regTypo.titleFontFamily;
  const ink = '#1c1815';
  const muted = '#5c544d';

  if (scene.variant === 'modern_horizontal_flow') {
    let y = box.y + 4;
    const titleFont = regTypo.titleFontPx;
    const headFont = regTypo.headingFontPx;
    const nameFont = regTypo.nameFontPx;
    const bodyFont = regTypo.bodyFontPx;
    const refFont = regTypo.bodyFontPx;
    const lineStep = Math.round(bodyFont * regTypo.lineHeight);
    const indentX = box.x + Math.round(bodyFont * 2);

    if (scene.title) {
      ctx.fillStyle = ink;
      ctx.font = `700 ${titleFont}px ${titleFontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `${scene.title}${scene.genRangeLabel}`,
        box.x + box.w / 2,
        y + titleFont,
      );
      y += titleFont + Math.round(titleFont * 0.6);
    }

    for (const group of scene.groups) {
      if (y > box.y + box.h - 48) break;
      if (group.branchHeader) {
        const branchFont = headFont;
        ctx.font = `700 ${branchFont}px ${headingFontFamily}`;
        const labelW = ctx.measureText(group.branchHeader).width;
        const centerX = box.x + box.w / 2;
        const lineY = y + Math.round(branchFont * 0.6);
        const lineLen = Math.min(48, Math.max(18, Math.round((box.w - labelW) * 0.14)));
        ctx.strokeStyle = '#c8b8a2';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(centerX - labelW / 2 - 8 - lineLen, lineY);
        ctx.lineTo(centerX - labelW / 2 - 8, lineY);
        ctx.moveTo(centerX + labelW / 2 + 8, lineY);
        ctx.lineTo(centerX + labelW / 2 + 8 + lineLen, lineY);
        ctx.stroke();
        ctx.fillStyle = '#7a2e22';
        ctx.textAlign = 'center';
        ctx.fillText(group.branchHeader, centerX, y + branchFont);
        y += Math.round(branchFont * 1.65);
        if (y > box.y + box.h - 48) break;
      }
      const plaqueW = Math.min(
        Math.round(box.w * 0.28),
        Math.round(headFont * 9),
      );
      const plaqueH = Math.round(headFont * 1.95);
      if (scene.generationTitleBorderStyle) {
        drawPdfGenerationTitlePlaque(ctx, {
          styleId: scene.generationTitleBorderStyle,
          label: `第${group.chineseGenerationLabel}`,
          x: box.x + (box.w - plaqueW) / 2,
          y,
          w: plaqueW,
          h: plaqueH,
          orientation: 'horizontal',
          fontFamily: headingFontFamily,
          fontSize: headFont,
        });
      } else {
        drawChamferedPlaque(
          ctx,
          box.x + (box.w - plaqueW) / 2,
          y,
          plaqueW,
          plaqueH,
          `第${group.chineseGenerationLabel}`,
          headFont,
        );
      }
      y += plaqueH + Math.round(bodyFont * 1.45);

      for (const entry of group.entries) {
        if (y > box.y + box.h - 24) break;
        ctx.fillStyle = ink;
        ctx.font = `700 ${nameFont}px ${nameFontFamily}`;
        ctx.textAlign = 'left';
        ctx.fillText(entry.name, box.x + 6, y);
        y += Math.round(nameFont * 1.38);

        if (entry.hasRenderedBio) {
          y = drawWrappedRichHorizontalLines(
            ctx,
            entry.bioSpans,
            indentX,
            y,
            box.w - (indentX - box.x) - 8,
            lineStep,
            box.y + box.h - 14,
            `400 ${bodyFont}px ${bodyFontFamily}`,
            `700 ${bodyFont}px ${bodyFontFamily}`,
            '#2c2724',
            ink,
          );
          if (
            entry.secondaryKinshipNotes.length > 0 &&
            y <= box.y + box.h - 14
          ) {
            y = drawWrappedRichHorizontalLines(
              ctx,
              [
                {
                  text: `注：${entry.secondaryKinshipNotes.join('、')}`,
                  bold: false,
                },
              ],
              indentX,
              y,
              box.w - (indentX - box.x) - 8,
              lineStep,
              box.y + box.h - 14,
              `400 ${refFont}px ${bodyFontFamily}`,
              `700 ${refFont}px ${bodyFontFamily}`,
              muted,
              ink,
            );
          }
        } else {
          if (entry.fatherName && y <= box.y + box.h - 14) {
            const rankText = entry.rank ? entry.rank : '之子';
            ctx.textAlign = 'left';
            ctx.fillStyle = ink;
            ctx.font = `700 ${bodyFont}px ${bodyFontFamily}`;
            ctx.fillText(entry.fatherName, indentX, y);
            let fx = indentX + ctx.measureText(entry.fatherName).width;
            ctx.fillStyle = '#2c2724';
            ctx.font = `400 ${bodyFont}px ${bodyFontFamily}`;
            ctx.fillText(rankText, fx, y);
            fx += ctx.measureText(rankText).width;
            if (entry.fatherCompactPageNo) {
              ctx.fillStyle = muted;
              ctx.font = `400 ${refFont}px ${bodyFontFamily}`;
              ctx.fillText(` P${entry.fatherCompactPageNo}`, fx + 2, y);
            }
            y += lineStep;
          }

          if (entry.spouseFallback && y <= box.y + box.h - 14) {
            ctx.fillStyle = '#2c2724';
            ctx.font = `400 ${bodyFont}px ${bodyFontFamily}`;
            const prefixText = `${entry.spouseFallback.prefix} `;
            ctx.fillText(prefixText, indentX, y);
            const prefixW = ctx.measureText(prefixText).width;
            ctx.fillStyle = ink;
            ctx.font = `700 ${bodyFont}px ${bodyFontFamily}`;
            ctx.fillText(entry.spouseFallback.names, indentX + prefixW, y);
            y += lineStep;
          }

          const childGroups = [
            ...(entry.sons.length > 0
              ? [{ label: `${entry.sonsCountLabel} `, items: entry.sons }]
              : []),
            ...(entry.daughters.length > 0
              ? [
                  {
                    label: `${entry.daughtersCountLabel} `,
                    items: entry.daughters,
                  },
                ]
              : []),
          ];

          if (childGroups.length > 0 && y <= box.y + box.h - 14) {
            let cx = indentX;
            const maxRight = box.x + box.w - 8;
            ctx.textAlign = 'left';
            for (let gIdx = 0; gIdx < childGroups.length; gIdx++) {
              const grp = childGroups[gIdx];
              if (gIdx > 0 && cx > indentX) {
                cx += Math.round(bodyFont * 0.6);
              }
              ctx.fillStyle = '#2c2724';
              ctx.font = `400 ${bodyFont}px ${bodyFontFamily}`;
              const labelW = ctx.measureText(grp.label).width;
              if (cx + labelW > maxRight && cx > indentX) {
                y += lineStep;
                if (y > box.y + box.h - 14) break;
                cx = indentX;
              }
              ctx.fillText(grp.label, cx, y);
              cx += labelW;

              for (const child of grp.items) {
                ctx.font = `700 ${bodyFont}px ${bodyFontFamily}`;
                const nw = ctx.measureText(child.name).width;
                const noteLabel = child.annotation ? `（${child.annotation}）` : '';
                const refLabel = child.compactPageNo
                  ? ` P${child.compactPageNo}`
                  : '';
                ctx.font = `400 ${refFont}px ${bodyFontFamily}`;
                const aw = noteLabel ? ctx.measureText(noteLabel).width : 0;
                const rw = refLabel ? ctx.measureText(refLabel).width : 0;
                const segW = nw + aw + rw + Math.round(bodyFont * 0.65);
                if (cx + segW > maxRight && cx > indentX) {
                  y += lineStep;
                  if (y > box.y + box.h - 14) break;
                  cx = indentX;
                }
                ctx.fillStyle = ink;
                ctx.font = `700 ${bodyFont}px ${bodyFontFamily}`;
                ctx.fillText(child.name, cx, y);
                cx += nw;
                if (noteLabel) {
                  ctx.fillStyle = muted;
                  ctx.font = `400 ${refFont}px ${bodyFontFamily}`;
                  ctx.fillText(noteLabel, cx, y);
                  cx += aw;
                }
                if (refLabel) {
                  ctx.fillStyle = muted;
                  ctx.font = `400 ${refFont}px ${bodyFontFamily}`;
                  ctx.fillText(refLabel, cx + 1, y);
                  cx += rw + 1;
                }
                cx += Math.round(bodyFont * 0.65);
              }
            }
            y += lineStep;
          }
        }

        y += Math.round(bodyFont * 0.65);
      }
    }
    return;
  }

  // 苏式无横格流式右起竖排（ADR-0182，与 Web CompiledPageBody 同源）
  if (scene.variant === 'su_vertical_flow') {
    const titleFont = regTypo.titleFontPx;
    const topY = scene.title
      ? box.y + Math.round(titleFont * 1.6)
      : box.y + 8;
    if (scene.title) {
      ctx.fillStyle = ink;
      ctx.font = `700 ${titleFont}px ${titleFontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(scene.title, box.x + box.w / 2, box.y + titleFont);
    }
    const nameFont = regTypo.nameFontPx;
    const bioFont = regTypo.bodyFontPx;
    const colGap = Math.max(2, Math.round(bioFont * (regTypo.lineHeight - 1)));
    const badgeW = Math.round(nameFont * 1.45);
    const colH = Math.max(40, box.y + box.h - topY - 12);
    let cursorRightX = box.x + box.w - 6;

    for (const group of scene.groups) {
      if (cursorRightX < box.x + badgeW) break;
      const badgeX = cursorRightX - badgeW;
      const badgeText = `第${group.chineseGenerationLabel}`;
      const badgeH = Math.min(colH * 0.42, Math.max(48, Array.from(badgeText).length * nameFont * 1.25));
      if (scene.generationTitleBorderStyle) {
        drawPdfGenerationTitlePlaque(ctx, {
          styleId: scene.generationTitleBorderStyle,
          label: badgeText,
          x: badgeX,
          y: topY,
          w: badgeW,
          h: badgeH,
          orientation: 'vertical',
          fontFamily: headingFontFamily,
          fontSize: regTypo.headingFontPx,
        });
      } else {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(badgeX, topY, badgeW, badgeH);
        ctx.fillStyle = ink;
        ctx.font = `700 ${regTypo.headingFontPx}px ${headingFontFamily}`;
        ctx.textAlign = 'center';
        drawVerticalColumn(
          ctx,
          badgeText,
          badgeX + badgeW / 2,
          topY + regTypo.headingFontPx,
          regTypo.headingFontPx * EULER_CHAR_STEP_RATIO,
          topY + badgeH - 4,
        );
      }
      cursorRightX -= badgeW + colGap + 6;

      for (const entry of group.entries) {
        if (cursorRightX < box.x + bioFont * 2) break;
        ctx.fillStyle = ink;
        ctx.font = `700 ${nameFont}px ${nameFontFamily}`;
        ctx.textAlign = 'center';
        drawVerticalColumn(
          ctx,
          entry.name,
          cursorRightX - nameFont * 0.55,
          topY + nameFont,
          nameFont * EULER_CHAR_STEP_RATIO,
          topY + colH,
        );
        cursorRightX -= nameFont + colGap + 4;

        const bioSpans: BiographyTextSpan[] = [];
        if (entry.hasRenderedBio) {
          bioSpans.push(...entry.bioSpans);
        } else if (entry.spouseFallback) {
          bioSpans.push(
            { text: `${entry.spouseFallback.prefix} `, bold: false },
            { text: entry.spouseFallback.names, bold: true },
          );
        }
        if (bioSpans.length > 0 && cursorRightX > box.x + bioFont) {
          const colsUsed = drawVerticalRichTextBlock(
            ctx,
            bioSpans,
            {
              x: box.x + 6,
              y: topY,
              w: Math.max(20, cursorRightX - box.x - 6),
              h: colH,
            },
            bioFont,
            colGap,
            EULER_CHAR_STEP_RATIO,
            true,
            Math.max(2, Math.floor((cursorRightX - box.x) / (bioFont + colGap))),
            `400 ${bioFont}px ${bodyFontFamily}`,
            `700 ${bioFont}px ${bodyFontFamily}`,
            muted,
            ink,
          );
          cursorRightX -= colsUsed * (bioFont + colGap) + bioFont * 0.9;
        }
      }
      cursorRightX -= Math.round(bioFont * 0.8);
    }
    return;
  }

  // 欧式五世横格竖排（ADR-0182 / ADR-0184，严格直读版式设置「字体设置」，禁止缩放/改字号）
  const eulerGrid = scene.eulerGridPage;
  if (!eulerGrid) return;

  const titleOffset = scene.title
    ? computeEulerTitleReserveH(layout, pxPerMm)
    : 0;
  if (scene.title) {
    const titleFont = regTypo.titleFontPx;
    ctx.fillStyle = ink;
    ctx.font = `700 ${titleFont}px ${titleFontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(scene.title, box.x + box.w / 2, box.y + titleFont);
  }

  const gridY = box.y + titleOffset;
  const gridH = Math.max(60, box.h - titleOffset);
  const tierCount = Math.max(1, eulerGrid.tiers.length);
  const tierH = gridH / tierCount;
  const badgeW = Math.round(box.w * EULER_BADGE_WIDTH_RATIO);
  const cols = Math.max(1, eulerGrid.columnsPerPage);
  const textRightX = eulerGrid.showTierPlaques
    ? box.x + box.w - badgeW - 6
    : box.x + box.w - 7;
  const textLeftX = box.x + 7;
  const textAreaW = Math.max(40, textRightX - textLeftX);
  const colStepX = textAreaW / cols;

  const typo = computeEulerTypographyPx(layout, pxPerMm);
  const nameFont = typo.nameFontPx;
  const bioFont = typo.bioFontPx;
  const refFont = typo.refFontPx;
  const stepY = typo.stepY;
  const topPad = typo.tierVertPadPx;

  // 并行预加载本页全部头像，避免多张失效图片在嵌套循环中串行阻塞导出
  const uniqueAvatarUrls = Array.from(
    new Set(
      eulerGrid.tiers.flatMap((tier) =>
        tier.fragments
          .map((frag) => frag.avatar?.avatarUrl)
          .filter((url): url is string => Boolean(url)),
      ),
    ),
  );
  const loadedAvatars = new Map<string, HTMLImageElement | null>();
  if (uniqueAvatarUrls.length > 0) {
    const entries = await Promise.all(
      uniqueAvatarUrls.map(async (url) => [url, await loadImage(url)] as const),
    );
    for (const [url, img] of entries) {
      loadedAvatars.set(url, img);
    }
  }

  // 外框（无世次栏通顶竖分割线）
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(box.x, gridY, box.w, gridH);
  ctx.restore();

  for (let i = 0; i < tierCount; i += 1) {
    const tier = eulerGrid.tiers[i];
    const tierY = gridY + i * tierH;

    if (i > 0) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(box.x, tierY);
      ctx.lineTo(box.x + box.w, tierY);
      ctx.stroke();
    }

    if (eulerGrid.showTierPlaques) {
      const plaqueFont = regTypo.plaqueFontPx;
      const plaqueLabel = tier.chineseLabel;
      const plaqueW = Math.min(
        Math.max(18, badgeW - 2),
        Math.max(badgeW - 8, Math.ceil(plaqueFont + 14)),
      );
      const plaqueH = Math.min(
        tierH - 10,
        Math.max(
          Math.round(badgeW * 2.15),
          Math.ceil(Array.from(plaqueLabel).length * plaqueFont * 1.15 + 22),
        ),
      );
      const plaqueX = box.x + box.w - plaqueW - Math.max(1, Math.round((badgeW - plaqueW) / 2));
      const plaqueY = tierY + (tierH - plaqueH) / 2;
      drawPdfGenerationTitlePlaque(ctx, {
        styleId: scene.generationTitleBorderStyle ?? 'style_1',
        label: plaqueLabel,
        x: plaqueX,
        y: plaqueY,
        w: plaqueW,
        h: plaqueH,
        orientation: 'vertical',
        fontFamily: headingFontFamily,
        fontSize: plaqueFont,
      });
    }

    for (const frag of tier.fragments) {
      if (frag.avatar) {
        const avatarLeftX =
          textRightX - (frag.avatar.colOffset + frag.avatar.colSpan) * colStepX;
        const avatarW = Math.max(12, frag.avatar.colSpan * colStepX - 4);
        const avatarH = Math.min(tierH - 18, Math.round(avatarW * 1.28));
        const avatarY = tierY + topPad;
        const img = loadedAvatars.get(frag.avatar.avatarUrl) ?? null;
        if (img) {
          drawImageCover(
            ctx,
            img,
            avatarLeftX + 2,
            avatarY,
            avatarW,
            avatarH,
          );
          ctx.save();
          ctx.strokeStyle = 'rgba(28, 24, 21, 0.25)';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(avatarLeftX + 2, avatarY, avatarW, avatarH);
          ctx.restore();
        }
      }

      for (const col of frag.columns) {
        const cx = textRightX - (col.colOffset + 0.5) * colStepX;
        let y = tierY + topPad;
        const maxY = tierY + tierH - 6;

        if (col.isContinuationStart) {
          const boxSize = Math.round(bioFont * EULER_CHAR_STEP_RATIO);
          ctx.save();
          ctx.strokeStyle = '#9a9086';
          ctx.lineWidth = 0.7;
          ctx.strokeRect(cx - boxSize / 2, y, boxSize, boxSize);
          ctx.fillStyle = '#6b635b';
          ctx.font = `400 ${bioFont}px ${bodyFontFamily}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(eulerGrid.continuationBadgeLabel ?? '续', cx, y + boxSize / 2);
          ctx.restore();
          y += stepY;
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';

        if (col.isNameColumn) {
          ctx.fillStyle = ink;
          ctx.font = `700 ${nameFont}px ${nameFontFamily}`;
          const charStep = typo.nameStepY;
          for (const span of col.spans) {
            for (const ch of Array.from(mapVerticalRegisterPunctuation(span.text))) {
              if (y + nameFont * 0.85 > maxY) break;
              ctx.fillText(ch, cx, y + nameFont * 0.85);
              y += charStep;
            }
          }
          continue;
        }

        if (col.isCrossRefColumn) {
          ctx.fillStyle = muted;
          ctx.font = `400 ${refFont}px ${bodyFontFamily}`;
          const tokens = col.spans.flatMap((span) =>
            tokenizeVerticalRegisterText(
              mapVerticalRegisterPunctuation(span.text),
            ),
          );
          drawVerticalTokensColumn(
            ctx,
            tokens,
            cx,
            y,
            maxY,
            refFont,
            typo.refStepY,
          );
          continue;
        }

        for (const span of col.spans) {
          ctx.fillStyle = span.bold ? ink : '#2c2724';
          ctx.font = `${span.bold ? 700 : 400} ${bioFont}px ${bodyFontFamily}`;
          const tokens = tokenizeVerticalRegisterText(
            mapVerticalRegisterPunctuation(span.text),
          );
          y = drawVerticalTokensColumn(
            ctx,
            tokens,
            cx,
            y,
            maxY,
            bioFont,
            stepY,
          );
        }
      }
    }
  }
}
