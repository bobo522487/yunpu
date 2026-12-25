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
  mapVerticalPunctuation,
  ptToPx,
  resolveRegisterTypography,
  tokenizeVerticalCombineText,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  drawChamferedPlaque,
  drawImageCover,
  drawVerticalColumn,
  drawVerticalRichTextBlock,
  drawWrappedRichHorizontalLines,
  loadImage,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  toChineseGenerationLabel,
} from './pdfCanvasPrimitives';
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
            for (const ch of Array.from(mapVerticalPunctuation(span.text))) {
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
          const charStep = typo.refStepY;
          for (const span of col.spans) {
            const tokens = span.combineUpright
              ? [{ text: span.text, combineUpright: true, weight: 1.0 }]
              : tokenizeVerticalCombineText(mapVerticalPunctuation(span.text));
            for (const token of tokens) {
              if (y + refFont * 0.85 > maxY) break;
              ctx.fillText(token.text, cx, y + refFont * 0.85);
              y += token.weight * charStep;
            }
          }
          continue;
        }

        for (const span of col.spans) {
          ctx.fillStyle = span.bold ? ink : '#2c2724';
          ctx.font = `${span.bold ? 700 : 400} ${bioFont}px ${bodyFontFamily}`;
          const tokens = span.combineUpright
            ? [{ text: span.text, combineUpright: true, weight: 1.0 }]
            : tokenizeVerticalCombineText(mapVerticalPunctuation(span.text));
          for (const token of tokens) {
            if (y + bioFont * 0.85 > maxY) break;
            ctx.fillText(token.text, cx, y + bioFont * 0.85);
            y += token.weight * stepY;
          }
        }
      }
    }
  }
}
