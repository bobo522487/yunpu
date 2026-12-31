import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookLayoutConfig } from '../types';
import type { BiographyTextSpan } from './bookBiographyHighlight';
import {
  resolveIndexPageLayout,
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
  computeEulerTitleReserveH,
  computeEulerTypographyPx,
  EULER_BADGE_WIDTH_RATIO,
  EULER_CHAR_STEP_RATIO,
} from './eulerRegisterLayout';
import {
  drawPdfGenerationTitlePlaque,
  loadCachedGenerationPlaqueImage,
} from './pdfGenerationPlaque';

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
  const pageNumberStyle = layout.pageNumberStyle ?? 'arabic';
  const indexLayout = resolveIndexPageLayout(scene, pageNumberStyle);
  const cols = indexLayout.colCount;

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

  if (indexLayout.verticalLayout) {
    const { verticalLayout } = indexLayout;
    const tierH = availH / verticalLayout.tierCount;
    const slotW = box.w / verticalLayout.slotsPerTier;
    ctx.strokeStyle = '#a8a29e';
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
    const initFont = Math.max(baseFont * 0.84, ptToPx(7.2, pxPerMm));
    const pageFont = Math.max(baseFont * 0.86, ptToPx(7.4, pxPerMm));

    for (const tier of verticalLayout.tiers) {
      const tierTop = startY + tier.tierIndex * tierH;
      const padY = Math.max(4, tierH * 0.05);
      const innerTop = tierTop + padY;
      const innerBottom = tierTop + tierH - padY;

      tier.slots.forEach((slot, sIdx) => {
        const leftEdge = box.x + sIdx * slotW;
        const centerX = leftEdge + slotW / 2;

        if (slot.kind === 'generation' || slot.kind === 'stroke') {
          const boxW = Math.max(12, Math.min(slotW * 0.78, baseFont * 1.65));
          const bx = centerX - boxW / 2;
          const bh = Math.max(24, (innerBottom - innerTop) * 0.68);
          const outerRadius = Math.min(5, boxW * 0.28);
          const inset = Math.max(1.4, boxW * 0.09);
          const innerRadius = Math.max(1.5, outerRadius - inset * 0.7);

          // Outer rounded border
          ctx.save();
          ctx.strokeStyle = '#111111';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(bx, innerTop, boxW, bh, outerRadius);
          } else {
            ctx.rect(bx, innerTop, boxW, bh);
          }
          ctx.stroke();

          // Inner solid black rounded plaque
          ctx.fillStyle = '#111111';
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(
              bx + inset,
              innerTop + inset,
              Math.max(4, boxW - inset * 2),
              Math.max(8, bh - inset * 2),
              innerRadius,
            );
          } else {
            ctx.rect(
              bx + inset,
              innerTop + inset,
              Math.max(4, boxW - inset * 2),
              Math.max(8, bh - inset * 2),
            );
          }
          ctx.fill();
          ctx.restore();

          ctx.fillStyle = '#ffffff';
          const chars = Array.from(slot.label);
          const plaqueFont = baseFont * 0.92;
          const stepY = baseFont * 1.18;
          const textH = chars.length * stepY;
          const textStartY =
            innerTop + Math.max(2, (bh - textH) / 2) + plaqueFont * 0.85;
          ctx.font = `700 ${plaqueFont}px ${PDF_HEADING_FONT_STACK}`;
          ctx.textAlign = 'center';
          drawVerticalColumn(
            ctx,
            slot.label,
            centerX,
            textStartY,
            stepY,
            innerTop + bh,
          );
          return;
        }

        if (slot.kind === 'initial') {
          ctx.fillStyle = '#111111';
          ctx.font = `700 ${initFont}px ${PDF_HEADING_FONT_STACK}`;
          ctx.textAlign = 'center';
          ctx.fillText(slot.initial, centerX, innerTop + initFont);
          return;
        }

        const pageBlockH = slot.compactPageLabel ? pageFont * 2.25 : 0;
        const nameStepY = baseFont * 1.12;
        const nameStartY = innerTop + baseFont * 0.88;
        const nameMaxY = innerBottom - pageBlockH - 6;
        ctx.fillStyle = '#1c1815';
        ctx.font = `400 ${baseFont}px ${font}`;
        ctx.textAlign = 'center';
        drawVerticalColumn(
          ctx,
          slot.name,
          centerX,
          nameStartY,
          nameStepY,
          nameMaxY,
        );

        const drawnChars = Math.max(
          1,
          Math.min(
            Array.from(slot.name).length,
            Math.floor((nameMaxY - nameStartY) / nameStepY) + 1,
          ),
        );
        const nameBottomY = nameStartY + (drawnChars - 1) * nameStepY + baseFont * 0.28;

        if (slot.compactPageLabel) {
          const unitY = innerBottom - 1;
          const numY = unitY - pageFont * 1.08;
          const leaderTopY = nameBottomY + 3;
          const leaderBottomY = numY - pageFont * 0.95;

          if (leaderBottomY - leaderTopY >= 6) {
            ctx.save();
            ctx.strokeStyle = '#4a4540';
            ctx.lineWidth = 0.9;
            if ('setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
              ctx.setLineDash([1.2, 2.4]);
            }
            ctx.beginPath();
            ctx.moveTo(centerX, leaderTopY);
            ctx.lineTo(centerX, leaderBottomY);
            ctx.stroke();
            if ('setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
              ctx.setLineDash([]);
            }
            ctx.restore();
          }

          ctx.fillStyle = '#1c1815';
          ctx.font = `400 ${pageFont}px ${font}`;
          ctx.textAlign = 'center';
          ctx.fillText(slot.compactPageLabel, centerX, numY);
          ctx.fillText('页', centerX, unitY);
        }
      });
    }
    return;
  }

  // Horizontal deterministic N-column layout (matches Web preview 1:1)
  const columns = indexLayout.horizontalColumns ?? [];
  const colGap = Math.max(8, Math.round(box.w * 0.018));
  const colWidth = (box.w - colGap * (cols - 1)) / cols;

  ctx.strokeStyle = '#9a948c';
  ctx.lineWidth = 0.75;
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
    Math.min(targetCellFont, rowH * 0.64, Math.round(colWidth * 0.14)),
  );
  const strokeH = rowH * 1.45;
  const initH = rowH * 1.15;

  columns.forEach((colItems, colIdx) => {
    const cx = box.x + colIdx * (colWidth + colGap);
    let cursorY = startY;

    for (const item of colItems) {
      if (item.kind === 'stroke') {
        const pillH = Math.max(12, strokeH - 4);
        const radius = Math.max(2, Math.round(pillH * 0.18));
        ctx.fillStyle = '#111111';
        ctx.beginPath();
        ctx.roundRect(cx + 2, cursorY + 1, colWidth - 4, pillH, radius);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(cellFont * 0.96)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(item.label, cx + colWidth / 2, cursorY + 1 + pillH * 0.72);
        cursorY += strokeH;
        continue;
      }

      if (item.kind === 'initial') {
        ctx.fillStyle = '#111111';
        ctx.font = `700 ${Math.round(cellFont * 0.94)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText(`【 ${item.label} 】`, cx + colWidth / 2, cursorY + initH * 0.74);
        cursorY += initH;
        continue;
      }

      const baselineY = cursorY + rowH * 0.72;
      ctx.fillStyle = '#1c1815';
      ctx.font = `400 ${cellFont}px ${font}`;
      ctx.textAlign = 'left';
      ctx.fillText(item.name, cx + 3, baselineY);

      ctx.textAlign = 'right';
      ctx.fillText(item.compactPageLabel, cx + colWidth - 3, baselineY);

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
  const needsPlaqueImage = Boolean(
    scene.generationTitleBorderStyle &&
      (scene.variant === 'modern_horizontal_table' ||
        scene.variant === 'modern_horizontal_flow' ||
        scene.variant === 'su_vertical_flow' ||
        (scene.eulerGridPage && scene.eulerGridPage.showTierPlaques !== false)),
  );
  const plaqueBorderImage = needsPlaqueImage
    ? await loadCachedGenerationPlaqueImage(scene.generationTitleBorderStyle)
    : null;

  if (scene.variant === 'modern_horizontal_table') {
    const borderColor = '#1c1815';
    const titleFont = regTypo.titleFontPx;
    const headFont = regTypo.headingFontPx;
    const nameFont = regTypo.nameFontPx;
    const bodyFont = regTypo.bodyFontPx;
    const refFont = Math.max(7, Math.round(bodyFont * 0.78));
    const chartRefFont = Math.max(7, Math.round(nameFont * 0.72));
    const lineStep = Math.round(bodyFont * regTypo.lineHeight);
    const padX = Math.max(6, Math.round(bodyFont * 0.65));
    const padY = Math.max(6, Math.round(bodyFont * 0.5));
    const col1W = Math.round(box.w * 0.12);
    const col2W = Math.round(box.w * 0.16);
    const col1X = box.x;
    const col2X = box.x + col1W;
    const col3X = box.x + col1W + col2W;
    const col3W = box.w - col1W - col2W;
    const tableTopY = box.y + 2;
    const maxBottomY = box.y + box.h - 2;
    let y = tableTopY;

    const strokeHLine = (ly: number, fromX: number = box.x) => {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fromX, ly);
      ctx.lineTo(box.x + box.w, ly);
      ctx.stroke();
    };

    const strokeRowVLines = (topY: number, bottomY: number) => {
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(col2X, topY);
      ctx.lineTo(col2X, bottomY);
      ctx.moveTo(col3X, topY);
      ctx.lineTo(col3X, bottomY);
      ctx.stroke();
    };

    // Row 0: 可选顶部通栏标题行（仅当无页眉模式启用标题时）
    if (scene.title) {
      const titleRowH = Math.round(titleFont * 1.9);
      ctx.fillStyle = ink;
      ctx.font = `700 ${titleFont}px ${titleFontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${scene.title}${scene.genRangeLabel}`,
        box.x + box.w / 2,
        y + titleRowH / 2,
      );
      ctx.textBaseline = 'alphabetic';
      y += titleRowH;
      strokeHLine(y);
    }

    const plaqueStyleId = scene.generationTitleBorderStyle ?? 'style_1';
    const normalFontStr = `400 ${bodyFont}px ${bodyFontFamily}`;
    const boldFontStr = `700 ${bodyFont}px ${bodyFontFamily}`;
    const pageRefFontStr = `400 ${refFont}px ${bodyFontFamily}`;

    const buildFallbackSpans = (
      entry: LineageTablePageScene['groups'][number]['entries'][number],
    ): BiographyTextSpan[] => {
      const spans: BiographyTextSpan[] = [];
      const pushLineBreak = () => {
        if (spans.length > 0) spans.push({ text: '\n', bold: false });
      };
      if (!entry.isSpouseRow && entry.fatherName) {
        spans.push({ text: entry.fatherName, bold: true });
        spans.push({ text: entry.rank ? entry.rank : '之子', bold: false });
        if (entry.fatherCompactPageNo) {
          spans.push({ text: ' ', bold: false });
          spans.push({
            text: `☞${entry.fatherCompactPageNo}`,
            bold: false,
            isPageRef: true,
          });
        }
      }
      if (!entry.isSpouseRow && entry.spouseFallback) {
        pushLineBreak();
        spans.push({ text: `${entry.spouseFallback.prefix} `, bold: false });
        spans.push({ text: entry.spouseFallback.names, bold: true });
      }
      if (entry.sons.length > 0 || entry.daughters.length > 0) {
        pushLineBreak();
        const groups = [
          entry.sons.length > 0
            ? { label: entry.sonsCountLabel, list: entry.sons }
            : null,
          entry.daughters.length > 0
            ? { label: entry.daughtersCountLabel, list: entry.daughters }
            : null,
        ].filter(
          (g): g is { label: string; list: typeof entry.sons } => g !== null,
        );
        groups.forEach((g, gIdx) => {
          if (gIdx > 0) spans.push({ text: '  ', bold: false });
          spans.push({ text: `${g.label} `, bold: false });
          g.list.forEach((c, cIdx) => {
            if (cIdx > 0) spans.push({ text: ' ', bold: false });
            spans.push({ text: c.name, bold: true });
            if (c.annotation) {
              spans.push({ text: `（${c.annotation}）`, bold: false });
            }
            if (c.compactPageNo) {
              spans.push({ text: ' ', bold: false });
              spans.push({
                text: `☞${c.compactPageNo}`,
                bold: false,
                isPageRef: true,
              });
            }
          });
        });
      }
      return spans;
    };

    for (const group of scene.groups) {
      if (y > maxBottomY - 36) break;

      if (group.branchHeader) {
        const branchRowH = Math.round(headFont * 1.85);
        ctx.fillStyle = '#7a2e22';
        ctx.font = `700 ${headFont}px ${headingFontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(group.branchHeader, box.x + box.w / 2, y + branchRowH / 2);
        ctx.textBaseline = 'alphabetic';
        y += branchRowH;
        strokeHLine(y);
        if (y > maxBottomY - 36) break;
      }

      // 世次通栏行（无内部竖线；默认 style_1 黑底圆角双线牌匾，简洁「一世」「二世」）
      const plaqueW = Math.min(
        Math.round(box.w * 0.24),
        Math.round(headFont * 7.5),
      );
      const plaqueH =
        plaqueStyleId === 'none'
          ? Math.round(headFont * 1.55)
          : Math.round(headFont * 1.95);
      const genRowH = plaqueH + Math.round(padY * 1.3);
      if (plaqueStyleId === 'none') {
        ctx.fillStyle = ink;
        ctx.font = `700 ${headFont}px ${headingFontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          group.chineseGenerationLabel,
          box.x + box.w / 2,
          y + genRowH / 2,
        );
        ctx.textBaseline = 'alphabetic';
      } else {
        drawPdfGenerationTitlePlaque(ctx, {
          styleId: plaqueStyleId,
          label: group.chineseGenerationLabel,
          x: box.x + (box.w - plaqueW) / 2,
          y: y + (genRowH - plaqueH) / 2,
          w: plaqueW,
          h: plaqueH,
          orientation: 'horizontal',
          fontFamily: headingFontFamily,
          fontSize: headFont,
          borderImage: plaqueBorderImage,
        });
      }
      y += genRowH;
      strokeHLine(y);

      let pendingCol1Span: {
        topY: number;
        entry: LineageTablePageScene['groups'][number]['entries'][number];
      } | null = null;

      const flushCol1Span = (bottomY: number) => {
        if (!pendingCol1Span) return;
        const { topY, entry: spanEntry } = pendingCol1Span;
        const midY = (topY + bottomY) / 2;
        ctx.fillStyle = ink;
        ctx.font = `400 ${bodyFont}px ${bodyFontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (spanEntry.identityLabel) {
          ctx.fillText(spanEntry.identityLabel, col1X + col1W / 2, midY);
        } else if (spanEntry.fatherName) {
          const lineGap = Math.round(bodyFont * 0.68);
          ctx.fillText(spanEntry.fatherName, col1X + col1W / 2, midY - lineGap);
          ctx.fillText(
            spanEntry.rank || '之子',
            col1X + col1W / 2,
            midY + lineGap,
          );
        }
        ctx.textBaseline = 'alphabetic';
        pendingCol1Span = null;
      };

      for (let entryIdx = 0; entryIdx < group.entries.length; entryIdx += 1) {
        const entry = group.entries[entryIdx];
        if (y > maxBottomY - 20) break;
        const rowTopY = y;
        const isMergedSpouseFollower = entry.isSpouseRow && entryIdx > 0;
        const nextEntry = group.entries[entryIdx + 1];
        const nextIsMergedSpouse = Boolean(nextEntry?.isSpouseRow);

        if (!isMergedSpouseFollower) {
          pendingCol1Span = { topY: rowTopY, entry };
        }

        const hasAvatar = Boolean(entry.avatarUrl);
        const avatarW = hasAvatar
          ? Math.max(
              24,
              Math.min(Math.round(col2W * 0.8), Math.round(bodyFont * 5.2)),
            )
          : 0;
        const avatarH = hasAvatar ? Math.round((avatarW * 4) / 3) : 0;
        const avatarGap = hasAvatar ? Math.round(bodyFont * 0.45) : 0;

        // Col 3 enjoys 100% of its 72% width now that portrait lives under name in Col 2
        const textStartX = col3X + padX;
        const textMaxW = Math.max(bodyFont * 6, col3W - padX * 2);

        const rowSpans: BiographyTextSpan[] = entry.hasRenderedBio
          ? [
              ...entry.bioSpans,
              ...(entry.secondaryKinshipNotes.length > 0
                ? [
                    { text: '\n', bold: false },
                    {
                      text: `注：${entry.secondaryKinshipNotes.join('、')}`,
                      bold: false,
                    },
                  ]
                : []),
            ]
          : buildFallbackSpans(entry);

        const firstBaselineY = rowTopY + padY + bodyFont;
        const measuredEndY =
          rowSpans.length > 0
            ? drawWrappedRichHorizontalLines(
                ctx,
                rowSpans,
                textStartX,
                firstBaselineY,
                textMaxW,
                lineStep,
                maxBottomY - padY,
                normalFontStr,
                boldFontStr,
                '#2c2724',
                ink,
                {
                  pageRefFont: pageRefFontStr,
                  pageRefColor: muted,
                  dryRun: true,
                },
              )
            : firstBaselineY + lineStep;

        const textContentH = Math.max(
          Math.round(nameFont * 2.35),
          measuredEndY - firstBaselineY + Math.round(bodyFont * 0.25),
        );

        const roleLineH =
          entry.isSpouseRow && entry.identityLabel
            ? Math.round(bodyFont * 1.25)
            : 0;
        const nameLineH = Math.round(nameFont * 1.35);
        const chartRefLineH = entry.chartCompactPageNo
          ? Math.round(chartRefFont * 1.3)
          : 0;
        const col2StackH =
          roleLineH + nameLineH + chartRefLineH + (hasAvatar ? avatarGap + avatarH : 0);

        const minRowH = Math.max(textContentH, col2StackH) + padY * 2;
        const rowBottomY = Math.min(maxBottomY, rowTopY + minRowH);

        // Col 2: 配偶称谓（仅配偶行）+ 谱名 + 世系图反查页码 ↖N + 谱名正下方 3:4 肖像（水平+垂直居中）
        let col2CursorY = (rowTopY + rowBottomY - col2StackH) / 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (entry.isSpouseRow && entry.identityLabel) {
          ctx.fillStyle = ink;
          ctx.font = `400 ${bodyFont}px ${bodyFontFamily}`;
          ctx.fillText(
            entry.identityLabel,
            col2X + col2W / 2,
            col2CursorY + roleLineH / 2,
          );
          col2CursorY += roleLineH;
        }
        ctx.fillStyle = ink;
        ctx.font = `500 ${nameFont}px ${nameFontFamily}`;
        ctx.fillText(
          entry.name,
          col2X + col2W / 2,
          col2CursorY + nameLineH / 2,
        );
        col2CursorY += nameLineH;
        if (entry.chartCompactPageNo) {
          ctx.fillStyle = muted;
          ctx.font = `400 ${chartRefFont}px ${bodyFontFamily}`;
          ctx.fillText(
            `↖${entry.chartCompactPageNo}`,
            col2X + col2W / 2,
            col2CursorY + chartRefLineH / 2,
          );
          col2CursorY += chartRefLineH;
        }
        ctx.textBaseline = 'alphabetic';

        if (entry.avatarUrl && avatarW > 0 && avatarH > 0) {
          const img = await loadImage(entry.avatarUrl).catch(() => null);
          if (img) {
            const imgX = col2X + Math.round((col2W - avatarW) / 2);
            const imgY = Math.round(col2CursorY + avatarGap);
            drawImageCover(ctx, img, imgX, imgY, avatarW, avatarH);
            ctx.strokeStyle = '#d6cfc7';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(imgX, imgY, avatarW, avatarH);
          }
        }

        // Col 3: 100% 宽度行传富文本
        if (rowSpans.length > 0) {
          drawWrappedRichHorizontalLines(
            ctx,
            rowSpans,
            textStartX,
            firstBaselineY,
            textMaxW,
            lineStep,
            rowBottomY - padY * 0.5,
            normalFontStr,
            boldFontStr,
            '#2c2724',
            ink,
            {
              pageRefFont: pageRefFontStr,
              pageRefColor: muted,
            },
          );
        }

        strokeRowVLines(rowTopY, rowBottomY);
        y = rowBottomY;
        if (nextIsMergedSpouse) {
          // 夫妻不分栏：第 1 列内部不画横线，仅从第 2 列起绘制分隔线
          strokeHLine(y, col2X);
        } else {
          flushCol1Span(y);
          strokeHLine(y);
        }
      }
      flushCol1Span(y);
    }

    // 表格统一 crisp 1px 黑框
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x, tableTopY, box.w, Math.max(0, y - tableTopY));
    return;
  }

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
          borderImage: plaqueBorderImage,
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
          borderImage: plaqueBorderImage,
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

  // 欧式五世分格（横排 / 竖排，ADR-0182 / ADR-0184 / ADR-0192）
  const eulerGrid = scene.eulerGridPage;
  if (!eulerGrid) return;

  const isHorizontalEuler =
    scene.variant === 'euler_horizontal_grid' ||
    eulerGrid.direction === 'horizontal';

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

  if (isHorizontalEuler) {
    const hTextLeftX = eulerGrid.showTierPlaques
      ? box.x + badgeW + 6
      : box.x + 7;
    const hTextRightX = box.x + box.w - 7;
    const hTextAreaW = Math.max(40, hTextRightX - hTextLeftX);
    const cellW = hTextAreaW / cols;
    const lineStepY = Math.max(bioFont + 2, Math.round(bioFont * typo.lineHeight));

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
        const plaqueX = box.x + Math.max(1, Math.round((badgeW - plaqueW) / 2));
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
          borderImage: plaqueBorderImage,
        });
      }

      for (const frag of tier.fragments) {
        if (frag.avatar) {
          const avatarX = hTextLeftX + frag.avatar.colOffset * cellW + 2;
          const avatarW = Math.max(12, frag.avatar.colSpan * cellW - 4);
          const avatarH = Math.min(tierH - 18, Math.round(avatarW * 1.28));
          const avatarY = tierY + topPad;
          const img = loadedAvatars.get(frag.avatar.avatarUrl) ?? null;
          if (img) {
            drawImageCover(ctx, img, avatarX, avatarY, avatarW, avatarH);
            ctx.save();
            ctx.strokeStyle = 'rgba(28, 24, 21, 0.25)';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(avatarX, avatarY, avatarW, avatarH);
            ctx.restore();
          }
        }

        for (const col of frag.columns) {
          const cellBoxX = hTextLeftX + col.colOffset * cellW;
          const baseCellX = cellBoxX + 4;
          const maxCellRightX = hTextLeftX + (col.colOffset + 1) * cellW - 4;
          const maxY = tierY + tierH - 4;
          let lineY = tierY + topPad;
          ctx.save();
          ctx.beginPath();
          ctx.rect(cellBoxX, tierY + 1, cellW, Math.max(0, tierH - 2));
          ctx.clip();
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';

          for (const [lineIdx, line] of (col.horizontalLines ?? []).entries()) {
            const lineFont = line.isNameLine ? nameFont : bioFont;
            if (lineY + lineFont > maxY) break;
            let cursorX = baseCellX;
            if (lineIdx === 0 && col.isContinuationStart) {
              const boxSize = Math.round(bioFont * EULER_CHAR_STEP_RATIO);
              ctx.save();
              ctx.strokeStyle = '#9a9086';
              ctx.lineWidth = 0.7;
              ctx.strokeRect(cursorX, lineY, boxSize, boxSize);
              ctx.fillStyle = '#6b635b';
              ctx.font = `400 ${bioFont}px ${bodyFontFamily}`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(
                eulerGrid.continuationBadgeLabel ?? '续',
                cursorX + boxSize / 2,
                lineY + boxSize / 2,
              );
              ctx.restore();
              cursorX += boxSize + 3;
            }
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
            const baselineY = lineY + lineFont * 0.88;
            for (const span of line.spans) {
              if (!span.text || cursorX >= maxCellRightX) continue;
              ctx.fillStyle = line.isNameLine
                ? ink
                : line.isCrossRefLine
                  ? muted
                  : span.bold
                    ? ink
                    : '#2c2724';
              const weight = line.isNameLine || span.bold ? 700 : 400;
              const family = line.isNameLine ? nameFontFamily : bodyFontFamily;
              ctx.font = `${weight} ${lineFont}px ${family}`;
              ctx.fillText(span.text, cursorX, baselineY);
              cursorX += ctx.measureText(span.text).width;
            }
            lineY += line.isNameLine
              ? Math.max(lineFont + 2, Math.round(lineFont * typo.lineHeight))
              : lineStepY;
          }
          ctx.restore();
        }
      }
    }
    return;
  }

  const textRightX = eulerGrid.showTierPlaques
    ? box.x + box.w - badgeW - 6
    : box.x + box.w - 7;
  const textLeftX = box.x + 7;
  const textAreaW = Math.max(40, textRightX - textLeftX);
  const colStepX = textAreaW / cols;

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
        borderImage: plaqueBorderImage,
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

        if (col.childColumn) {
          const cc = col.childColumn;
          if (cc.groupHeader) {
            ctx.fillStyle = '#2c2724';
            ctx.font = `400 ${bioFont}px ${bodyFontFamily}`;
            const headerTokens = tokenizeVerticalRegisterText(
              mapVerticalRegisterPunctuation(cc.groupHeader),
            );
            y = drawVerticalTokensColumn(
              ctx,
              headerTokens,
              cx,
              y,
              maxY,
              bioFont,
              stepY,
            );
          }
          const headerBottomY = y;
          const bottomReserveH = Math.min(
            Math.max(0, maxY - headerBottomY - 2),
            cc.reserveBottomUnits * stepY,
          );
          const nameStartY = Math.max(headerBottomY + 1, maxY - bottomReserveH);
          ctx.fillStyle = '#2c2724';
          ctx.font = `400 ${bioFont}px ${bodyFontFamily}`;
          const nameTokens = tokenizeVerticalRegisterText(
            mapVerticalRegisterPunctuation(cc.childName),
          );
          const afterNameY = drawVerticalTokensColumn(
            ctx,
            nameTokens,
            cx,
            nameStartY,
            maxY,
            bioFont,
            stepY,
          );
          if (cc.pageBadgeText) {
            const badgeFont = Math.max(6.5, bioFont * 0.54);
            const badgeH = Math.round(badgeFont + 3);
            const badgeW = Math.min(
              colStepX - 1.5,
              Math.max(
                badgeFont * 1.9,
                Array.from(cc.pageBadgeText).length * badgeFont * 0.92 + 3,
              ),
            );
            const badgeY = Math.max(
              afterNameY + 0.5,
              Math.min(maxY - badgeH, afterNameY + 1.5),
            );
            ctx.save();
            ctx.strokeStyle = '#6b635b';
            ctx.lineWidth = 0.65;
            ctx.strokeRect(cx - badgeW / 2, badgeY, badgeW, badgeH);
            ctx.fillStyle = '#4a433d';
            ctx.font = `400 ${badgeFont}px ${bodyFontFamily}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(
              cc.pageBadgeText,
              cx,
              badgeY + badgeH / 2 + 0.3,
              Math.max(1, badgeW - 2),
            );
            ctx.restore();
          } else if (cc.pageSuffixText) {
            ctx.fillStyle = muted;
            ctx.font = `400 ${bioFont}px ${bodyFontFamily}`;
            const sfxTokens = tokenizeVerticalRegisterText(
              mapVerticalRegisterPunctuation(cc.pageSuffixText),
            );
            drawVerticalTokensColumn(
              ctx,
              sfxTokens,
              cx,
              afterNameY,
              maxY,
              bioFont,
              stepY,
            );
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
