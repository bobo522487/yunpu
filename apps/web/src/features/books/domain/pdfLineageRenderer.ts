import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookLayoutConfig } from '../types';
import type { BiographyTextSpan } from './bookBiographyHighlight';
import {
  type LineageIndexPageScene,
  type LineageTablePageScene,
} from './bookPageScene';
import {
  formatCompactPageNo,
  getBookFontStack as getCanvasFontFamily,
  ptToPx,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  drawChamferedPlaque,
  drawVerticalColumn,
  drawVerticalRichTextBlock,
  drawWrappedRichHorizontalLines,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  toChineseGenerationLabel,
} from './pdfCanvasPrimitives';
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
  const cols = scene.columns;
  const colW = box.w / cols;

  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.index.title, pxPerMm);
  if (scene.title) {
    ctx.fillStyle = '#1c1815';
    ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(scene.title, box.x + box.w / 2, box.y + titleFont + 4);
  }

  const startY = scene.title
    ? box.y + titleFont + Math.round(titleFont * 0.9)
    : box.y + Math.round(pxPerMm * 1.5);
  const availH = box.h - (startY - box.y);

  if (scene.isModernStrokeLayout) {
    const colGap = Math.max(8, Math.round(box.w * 0.018));
    const colWidth = (box.w - colGap * (cols - 1)) / cols;
    ctx.strokeStyle = '#9b948c';
    ctx.lineWidth = 1;
    for (let c = 1; c < cols; c++) {
      const divX = box.x + c * colWidth + (c - 0.5) * colGap;
      ctx.beginPath();
      ctx.moveTo(divX, startY);
      ctx.lineTo(divX, box.y + box.h - 6);
      ctx.stroke();
    }

    type FlatIdxItem =
      | { kind: 'stroke'; label: string }
      | { kind: 'initial'; label: string }
      | { kind: 'row'; name: string; pageRef: number };
    const flat: FlatIdxItem[] = [];
    for (const g of scene.strokeGroups) {
      flat.push({ kind: 'stroke', label: g.strokeLabel });
      for (const ig of g.initialGroups) {
        flat.push({ kind: 'initial', label: `【 ${ig.initial} 】` });
        for (const r of ig.rows) {
          flat.push({ kind: 'row', name: r.name, pageRef: r.pageRef });
        }
      }
    }

    const cellFont = Math.max(
      ptToPx(PDF_TYPOGRAPHY_PT.index.cellMin, pxPerMm),
      Math.min(
        ptToPx(PDF_TYPOGRAPHY_PT.index.cell, pxPerMm),
        Math.round(colWidth * 0.12),
      ),
    );
    const pillH = Math.round(cellFont * 1.65);
    const initH = Math.round(cellFont * 1.5);
    const rowH = Math.round(cellFont * 1.62);
    const maxY = box.y + box.h - 8;

    let colIdx = 0;
    let cursorY = startY;
    for (let i = 0; i < flat.length; i++) {
      const item = flat[i];
      const itemH =
        item.kind === 'stroke'
          ? pillH + 6
          : item.kind === 'initial'
            ? initH + 2
            : rowH;
      const lookaheadH =
        item.kind === 'stroke'
          ? pillH + initH + rowH + 8
          : item.kind === 'initial'
            ? initH + rowH + 4
            : rowH;
      if (cursorY + lookaheadH > maxY && cursorY > startY) {
        colIdx += 1;
        cursorY = startY;
      }
      if (colIdx >= cols) break;

      const cx = box.x + colIdx * (colWidth + colGap);
      if (item.kind === 'stroke') {
        const radius = Math.max(3, Math.round(pillH * 0.2));
        ctx.fillStyle = '#1c1815';
        ctx.beginPath();
        ctx.roundRect(cx + 2, cursorY, colWidth - 4, pillH, radius);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(cellFont * 0.96)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(item.label, cx + colWidth / 2, cursorY + pillH * 0.72);
      } else if (item.kind === 'initial') {
        ctx.fillStyle = '#1c1815';
        ctx.font = `700 ${Math.round(cellFont * 0.92)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(item.label, cx + colWidth / 2, cursorY + initH * 0.74);
      } else {
        ctx.fillStyle = '#1c1815';
        ctx.font = `400 ${cellFont}px ${font}`;
        ctx.textAlign = 'left';
        ctx.fillText(item.name, cx + 4, cursorY + rowH * 0.72);
        ctx.textAlign = 'right';
        ctx.fillText(
          formatCompactPageNo(item.pageRef, layout.pageNumberStyle),
          cx + colWidth - 4,
          cursorY + rowH * 0.72,
        );
      }
      cursorY += itemH;
    }
    return;
  }

  const targetCellFont = ptToPx(PDF_TYPOGRAPHY_PT.index.cell, pxPerMm);
  const minCellFont = ptToPx(PDF_TYPOGRAPHY_PT.index.cellMin, pxPerMm);
  const cellFont = Math.max(
    minCellFont,
    Math.min(targetCellFont, Math.round(colW * 0.11)),
  );
  const rowH = Math.max(Math.round(cellFont * 1.68), Math.round(box.w * 0.038));
  const rowsPerCol = Math.max(1, Math.floor(availH / rowH));

  ctx.font = `400 ${cellFont}px ${font}`;
  scene.classicalRows.forEach((row, idx) => {
    const colIdx = Math.floor(idx / rowsPerCol);
    if (colIdx >= cols) return;
    const rowIdx = idx % rowsPerCol;
    const cx =
      scene.tableDirection === 'vertical'
        ? box.x + box.w - (colIdx + 1) * colW
        : box.x + colIdx * colW;
    const cy = startY + rowIdx * rowH;

    ctx.strokeStyle = '#d6cfc7';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx + 2, cy, colW - 4, rowH);

    ctx.fillStyle = '#1c1815';
    ctx.textAlign = 'left';
    const label = `${row.name}（${toChineseGenerationLabel(row.generation)}）`;
    ctx.fillText(label, cx + 8, cy + rowH * 0.66);

    ctx.fillStyle = '#6b635b';
    ctx.textAlign = 'right';
    ctx.fillText(`P.${row.pageNumberLabel}`, cx + colW - 8, cy + rowH * 0.66);
  });
}

export function drawLineageTablePage(
  ctx: WebBookDrawContext,
  box: ContentBox,
  scene: LineageTablePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const font = getCanvasFontFamily(layout.fontFamily);
  const ink = '#1c1815';
  const muted = '#5c544d';

  if (scene.variant === 'modern_horizontal_flow') {
    let y = box.y + 4;
    const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.title, pxPerMm);
    const headFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernGenHeader, pxPerMm);
    const nameFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernName, pxPerMm);
    const bodyFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.modernBody, pxPerMm);
    const refFont = Math.max(ptToPx(7.5, pxPerMm), Math.round(bodyFont * 0.72));
    const indentX = box.x + Math.round(bodyFont * 2);

    if (scene.title) {
      ctx.fillStyle = ink;
      ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `${scene.title}${scene.genRangeLabel}`,
        box.x + box.w / 2,
        y + titleFont,
      );
      y += titleFont + Math.round(titleFont * 0.75);
    }

    for (const group of scene.groups) {
      if (y > box.y + box.h - 48) break;
      if (group.branchHeader) {
        const branchFont = Math.max(10, Math.round(bodyFont * 1.05));
        ctx.font = `700 ${branchFont}px ${PDF_HEADING_FONT_STACK}`;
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
          fontFamily: PDF_HEADING_FONT_STACK,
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
        ctx.font = `700 ${nameFont}px ${PDF_HEADING_FONT_STACK}`;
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
            Math.round(bodyFont * 1.5),
            box.y + box.h - 14,
            `400 ${bodyFont}px ${font}`,
            `700 ${bodyFont}px ${font}`,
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
              Math.round(bodyFont * 1.42),
              box.y + box.h - 14,
              `400 ${refFont}px ${font}`,
              `700 ${refFont}px ${font}`,
              muted,
              ink,
            );
          }
        } else {
          if (entry.fatherName && y <= box.y + box.h - 14) {
            const rankText = entry.rank ? entry.rank : '之子';
            ctx.textAlign = 'left';
            ctx.fillStyle = ink;
            ctx.font = `700 ${bodyFont}px ${font}`;
            ctx.fillText(entry.fatherName, indentX, y);
            let fx = indentX + ctx.measureText(entry.fatherName).width;
            ctx.fillStyle = '#2c2724';
            ctx.font = `400 ${bodyFont}px ${font}`;
            ctx.fillText(rankText, fx, y);
            fx += ctx.measureText(rankText).width;
            if (entry.fatherCompactPageNo) {
              ctx.fillStyle = muted;
              ctx.font = `400 ${refFont}px ${font}`;
              ctx.fillText(` P${entry.fatherCompactPageNo}`, fx + 2, y);
            }
            y += Math.round(bodyFont * 1.48);
          }

          if (entry.spouseFallback && y <= box.y + box.h - 14) {
            ctx.fillStyle = '#2c2724';
            ctx.font = `400 ${bodyFont}px ${font}`;
            const prefixText = `${entry.spouseFallback.prefix} `;
            ctx.fillText(prefixText, indentX, y);
            const prefixW = ctx.measureText(prefixText).width;
            ctx.fillStyle = ink;
            ctx.font = `700 ${bodyFont}px ${PDF_HEADING_FONT_STACK}`;
            ctx.fillText(entry.spouseFallback.names, indentX + prefixW, y);
            y += Math.round(bodyFont * 1.48);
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
              ctx.font = `400 ${bodyFont}px ${font}`;
              const labelW = ctx.measureText(grp.label).width;
              if (cx + labelW > maxRight && cx > indentX) {
                y += Math.round(bodyFont * 1.48);
                if (y > box.y + box.h - 14) break;
                cx = indentX;
              }
              ctx.fillText(grp.label, cx, y);
              cx += labelW;

              for (const child of grp.items) {
                ctx.font = `700 ${bodyFont}px ${PDF_HEADING_FONT_STACK}`;
                const nw = ctx.measureText(child.name).width;
                const noteLabel = child.annotation ? `（${child.annotation}）` : '';
                const refLabel = child.compactPageNo
                  ? ` P${child.compactPageNo}`
                  : '';
                ctx.font = `400 ${refFont}px ${font}`;
                const aw = noteLabel ? ctx.measureText(noteLabel).width : 0;
                const rw = refLabel ? ctx.measureText(refLabel).width : 0;
                const segW = nw + aw + rw + Math.round(bodyFont * 0.65);
                if (cx + segW > maxRight && cx > indentX) {
                  y += Math.round(bodyFont * 1.48);
                  if (y > box.y + box.h - 14) break;
                  cx = indentX;
                }
                ctx.fillStyle = ink;
                ctx.font = `700 ${bodyFont}px ${PDF_HEADING_FONT_STACK}`;
                ctx.fillText(child.name, cx, y);
                cx += nw;
                if (noteLabel) {
                  ctx.fillStyle = muted;
                  ctx.font = `400 ${refFont}px ${font}`;
                  ctx.fillText(noteLabel, cx, y);
                  cx += aw;
                }
                if (refLabel) {
                  ctx.fillStyle = muted;
                  ctx.font = `400 ${refFont}px ${font}`;
                  ctx.fillText(refLabel, cx + 1, y);
                  cx += rw + 1;
                }
                cx += Math.round(bodyFont * 0.65);
              }
            }
            y += Math.round(bodyFont * 1.5);
          }
        }

        y += Math.round(bodyFont * 0.65);
      }
    }
    return;
  }

  // 苏式无横格流式右起竖排（ADR-0182，与 Web CompiledPageBody 同源）
  if (scene.variant === 'su_vertical_flow') {
    const topY = scene.title
      ? box.y + ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.title, pxPerMm) + 18
      : box.y + 8;
    if (scene.title) {
      const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.title, pxPerMm);
      ctx.fillStyle = ink;
      ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(scene.title, box.x + box.w / 2, box.y + titleFont);
    }
    const nameFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalName, pxPerMm);
    const bioFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalBio, pxPerMm);
    const colGap = Math.max(3, Math.round(bioFont * 0.42));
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
          fontFamily: PDF_HEADING_FONT_STACK,
          fontSize: Math.round(nameFont * 0.86),
        });
      } else {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(badgeX, topY, badgeW, badgeH);
        ctx.fillStyle = ink;
        ctx.font = `700 ${Math.round(nameFont * 0.86)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        drawVerticalColumn(
          ctx,
          badgeText,
          badgeX + badgeW / 2,
          topY + nameFont,
          nameFont * 1.15,
          topY + badgeH - 4,
        );
      }
      cursorRightX -= badgeW + colGap + 6;

      for (const entry of group.entries) {
        if (cursorRightX < box.x + bioFont * 2) break;
        ctx.fillStyle = ink;
        ctx.font = `700 ${nameFont}px ${font}`;
        ctx.textAlign = 'center';
        drawVerticalColumn(
          ctx,
          entry.name,
          cursorRightX - nameFont * 0.55,
          topY + nameFont,
          nameFont * 1.18,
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
            1.2,
            true,
            Math.max(2, Math.floor((cursorRightX - box.x) / (bioFont + colGap))),
            `400 ${bioFont}px ${font}`,
            `700 ${bioFont}px ${font}`,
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

  const tierCount = Math.min(6, Math.max(5, scene.classicalTierCount || 5));
  const minGen = scene.minGen;
  const tierH = box.h / tierCount;
  const badgeW = Math.round(box.w * 0.082);

  // 欧式五世横格外框（ADR-0182，与 Web CompiledPageBody border border-[#1c1815] 同源）
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  ctx.restore();

  for (let i = 0; i < tierCount; i++) {
    const gen = minGen + i;
    const tierY = box.y + i * tierH;

    if (i > 0) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(box.x, tierY);
      ctx.lineTo(box.x + box.w, tierY);
      ctx.stroke();
    }

    const badgeX = box.x + box.w - badgeW + 6;
    const badgeH = Math.min(tierH - 20, Math.round(badgeW * 2.15));
    const badgeY = tierY + (tierH - badgeH) / 2;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(badgeX, badgeY, badgeW - 12, badgeH);
    ctx.lineWidth = 0.9;
    ctx.strokeRect(badgeX + 4, badgeY + 4, badgeW - 20, badgeH - 8);

    const badgeText = toChineseGenerationLabel(gen);
    const badgeFont = Math.min(
      Math.round((badgeW - 24) * 0.62),
      Math.floor(
        (badgeH - 18) / Math.max(2, Array.from(badgeText).length) / 1.15,
      ),
    );
    ctx.fillStyle = ink;
    ctx.font = `700 ${badgeFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'center';
    const bChars = Array.from(badgeText);
    const bTotalH = bChars.length * badgeFont * 1.18;
    drawVerticalColumn(
      ctx,
      badgeText,
      badgeX + (badgeW - 12) / 2,
      badgeY + (badgeH - bTotalH) / 2 + badgeFont,
      badgeFont * 1.18,
      badgeY + badgeH - 6,
    );

    const tierEntries = scene.classicalEntries.filter(
      (e) => e.generation === gen,
    );
    if (tierEntries.length === 0) continue;

    const textAreaW = box.w - badgeW - 18;
    const nameFont = ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalName, pxPerMm);
    const bioFont = Math.max(
      ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalBioMin, pxPerMm),
      Math.min(
        ptToPx(PDF_TYPOGRAPHY_PT.shixi.classicalBio, pxPerMm),
        Math.round(tierH * 0.12),
      ),
    );
    const colGap = Math.round(bioFont * 0.42);
    let cursorRightX = box.x + textAreaW;

    for (const entry of tierEntries) {
      if (cursorRightX < box.x + bioFont * 2) break;
      ctx.fillStyle = ink;
      ctx.font = `700 ${nameFont}px ${font}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        entry.name,
        cursorRightX - nameFont * 0.6,
        tierY + 14 + nameFont,
        nameFont * 1.2,
        tierY + tierH - 12,
      );
      cursorRightX -= nameFont + colGap + 6;

      const bioSpans: BiographyTextSpan[] = [];
      if (entry.hasRenderedBio) {
        bioSpans.push(...entry.bioSpans);
      } else if (entry.spouseFallback) {
        bioSpans.push(
          { text: `${entry.spouseFallback.prefix} `, bold: false },
          { text: entry.spouseFallback.names, bold: true },
        );
      }
      if (bioSpans.length > 0) {
        const colsUsed = drawVerticalRichTextBlock(
          ctx,
          bioSpans,
          {
            x: box.x + 8,
            y: tierY + 12,
            w: Math.max(20, cursorRightX - box.x - 8),
            h: tierH - 22,
          },
          bioFont,
          colGap,
          1.2,
          true,
          Math.max(
            2,
            Math.floor(
              textAreaW /
                (bioFont + colGap) /
                Math.max(1, tierEntries.length),
            ),
          ),
          `400 ${bioFont}px ${font}`,
          `700 ${bioFont}px ${font}`,
          muted,
          ink,
        );
        cursorRightX -= colsUsed * (bioFont + colGap) + bioFont * 0.8;
      }
    }
  }
}
