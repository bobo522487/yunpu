import type { BookLayoutConfig } from '../types';
import type { BiographyTextSpan } from './bookBiographyHighlight';
import {
  resolveDiaoxianSpouseItems,
  type LineageIndexPageScene,
  type LineageTablePageScene,
  type LineageTreePageScene,
} from './bookPageScene';
import {
  formatCompactPageNo,
  getBookFontStack as getCanvasFontFamily,
  ptToPx,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  computeHorizontalDiaoxianConnectors,
  computeHorizontalDiaoxianLayout,
  computeVerticalDiaoxianLayout,
  type VerticalDiaoxianMode,
} from './diaoxianLayout';
import {
  drawChamferedPlaque,
  drawVerticalColumn,
  drawVerticalRichTextBlock,
  drawWrappedRichHorizontalLines,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  toChineseGenerationLabel,
} from './pdfCanvasPrimitives';

/** Canvas PDF 谱系三页（族人检索表、横竖吊线图、现代/古籍谱系表）绘制器（消费 `PageRenderScene` IR）。 */

export function drawLineageIndexPage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  scene: LineageIndexPageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const font = getCanvasFontFamily(layout.fontFamily);
  const cols = scene.columns;
  const colW = box.w / cols;

  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.index.title, pxPerMm);
  ctx.fillStyle = '#1c1815';
  ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.fillText(scene.title, box.x + box.w / 2, box.y + titleFont + 4);

  const startY = box.y + titleFont + Math.round(titleFont * 0.9);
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

export function drawLineageTreePage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  scene: LineageTreePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const font = getCanvasFontFamily(layout.fontFamily);
  const { persons, title, direction, generationsPerPage, showSpouse } = scene;
  const variant = scene.variant ?? 'style_1';
  const ink = '#1c1815';

  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.title, pxPerMm);
  if (title) {
    ctx.fillStyle = ink;
    ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(title, box.x + box.w / 2, box.y + titleFont + 4);
  }

  if (persons.length === 0) return;

  const startY = box.y + titleFont + Math.round(titleFont * 0.95);

  if (direction === 'horizontal') {
    const hLayout = computeHorizontalDiaoxianLayout(
      persons,
      generationsPerPage,
      variant === 'style_2' ? 'center' : 'top',
    );
    const {
      minGen,
      colCount,
      totalRows,
      nodes,
      edges,
      spouseEdges,
      topContinuationNodes,
      topSpouseContinuationNodes,
    } = hLayout;
    const red = '#c81e1e';
    const colGap = Math.max(
      Math.round(pxPerMm * 2.0),
      Math.round(box.w * 0.014),
    );
    const colW = (box.w - colGap * (colCount - 1)) / colCount;
    const hasTitle = Boolean(title);
    const plaqueTopY = hasTitle ? startY : box.y + Math.round(pxPerMm * 1.5);

    const plaqueH = Math.max(22, Math.round(pxPerMm * 6.8));
    const plaqueFont = Math.max(
      ptToPx(9, pxPerMm),
      Math.min(
        ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.genBadge, pxPerMm),
        Math.round(colW * 0.28),
      ),
    );
    for (let c = 0; c < colCount; c++) {
      const gx = box.x + c * (colW + colGap);
      const genNum = minGen + c;
      const genLabel =
        variant === 'style_3'
          ? `第${toChineseGenerationLabel(genNum)}`
          : toChineseGenerationLabel(genNum);
      if (variant === 'style_1') {
        ctx.save();
        ctx.fillStyle = '#fdfaf7';
        ctx.fillRect(gx, plaqueTopY, colW, plaqueH);
        ctx.strokeStyle = '#c88c7e';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(gx, plaqueTopY, colW, plaqueH);
        ctx.strokeStyle = '#d9aba0';
        ctx.lineWidth = 0.9;
        ctx.strokeRect(gx + 3, plaqueTopY + 3, colW - 6, plaqueH - 6);
        ctx.fillStyle = '#3a2520';
        ctx.font = `700 ${plaqueFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(genLabel, gx + colW / 2, plaqueTopY + plaqueH / 2);
        ctx.restore();
      } else {
        drawChamferedPlaque(
          ctx,
          gx,
          plaqueTopY,
          colW,
          plaqueH,
          genLabel,
          plaqueFont,
        );
      }
    }

    const treeTop = plaqueTopY + plaqueH + Math.round(pxPerMm * 5);
    const treeAvailH = Math.max(60, box.y + box.h - treeTop - 12);
    const maxRowStep = Math.round(pxPerMm * 14.5);
    const minRowStep = Math.round(pxPerMm * 8.6);
    const rowStep = Math.max(
      minRowStep,
      Math.min(maxRowStep, Math.floor(treeAvailH / totalRows)),
    );

    const baseNameFont = Math.max(
      ptToPx(10.5, pxPerMm),
      Math.min(
        ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeName, pxPerMm),
        Math.round(colW * 0.34),
      ),
    );
    const minNameFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeNameMin, pxPerMm);
    const refFont = ptToPx(6.8, pxPerMm);
    const dotR = Math.max(2.6, Math.round(baseNameFont * 0.17));
    const dotTextGap = Math.max(6, Math.round(pxPerMm * 1.8));
    const maxNameBoxW = Math.max(
      Math.round(baseNameFont * 1.4),
      colW - (dotR * 2 + dotTextGap + 8),
    );

    const nodeAnchor = new Map<
      string,
      {
        colIdx: number;
        colCenterX: number;
        dotX: number;
        rightX: number;
        y: number;
        fittedFont: number;
        label: string;
        isFemale: boolean;
      }
    >();

    for (const node of nodes) {
      const { person: p, colIdx, rowIdx } = node;
      const gx = box.x + colIdx * (colW + colGap);
      const colCenterX = Math.round(gx + colW / 2);
      const ny = Math.round(treeTop + rowIdx * rowStep + rowStep * 0.34);
      if (ny > box.y + box.h - 14) continue;

      const isSpouse = Boolean(p.isSpouse);
      const label = isSpouse ? p.name.slice(0, 4) : p.name.slice(0, 3);
      const fontPrefix = isSpouse ? 'italic 400' : '700';
      let fittedFont = isSpouse
        ? Math.max(minNameFont, Math.round(baseNameFont * 0.92))
        : baseNameFont;
      ctx.font = `${fontPrefix} ${fittedFont}px ${font}`;
      let nameW = ctx.measureText(label).width;
      while (nameW > maxNameBoxW && fittedFont > minNameFont) {
        fittedFont -= 1;
        ctx.font = `${fontPrefix} ${fittedFont}px ${font}`;
        nameW = ctx.measureText(label).width;
      }

      const dotX = Math.max(
        Math.round(gx + dotR + 2),
        Math.round(colCenterX - nameW / 2 - dotTextGap - dotR),
      );
      const rightX = Math.min(
        Math.round(gx + colW - 2),
        Math.round(colCenterX + nameW / 2 + 4),
      );
      nodeAnchor.set(p.id, {
        colIdx,
        colCenterX,
        dotX,
        rightX,
        y: ny,
        fittedFont,
        label,
        isFemale: p.sex === 'female',
      });
    }

    // Align dots vertically within each couple group so the vertical red line runs straight dot-to-dot (ADR-0123)
    for (const sEdge of spouseEdges) {
      const groupAnchors = [sEdge.partnerId, ...sEdge.spouseIds]
        .map((id) => nodeAnchor.get(id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a));
      if (groupAnchors.length > 1) {
        const alignedDotX = Math.min(...groupAnchors.map((a) => a.dotX));
        for (const a of groupAnchors) {
          a.dotX = alignedDotX;
        }
      }
    }

    ctx.strokeStyle = red;
    ctx.lineWidth = 1.25;

    const contTopY = plaqueTopY + plaqueH + Math.round(pxPerMm * 1.2);
    const segments = computeHorizontalDiaoxianConnectors({
      edges,
      spouseEdges,
      topContinuationNodes,
      topSpouseContinuationNodes,
      getAnchor: (id) => nodeAnchor.get(id),
      getSpineXForColumn: (colIdx, fallbackX) => {
        if (colIdx >= 0) {
          const colLeft = box.x + colIdx * (colW + colGap);
          return Math.max(box.x + 2, Math.round(colLeft - colGap / 2));
        }
        const approxX = fallbackX ?? box.x + 2;
        const approxCol = Math.max(
          0,
          Math.round((approxX - box.x) / (colW + colGap)),
        );
        const colLeft = box.x + approxCol * (colW + colGap);
        return Math.max(box.x + 2, Math.round(colLeft - colGap / 2));
      },
      contTopY,
    });
    ctx.beginPath();
    for (const seg of segments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    for (const node of nodes) {
      if (!node.person.continuationFromPageRef) continue;
      const pos = nodeAnchor.get(node.person.id);
      if (!pos) continue;
      const stubStart = Math.max(box.x + 1, pos.dotX - Math.round(pxPerMm * 3.0));
      if (pos.dotX - stubStart >= 3) {
        ctx.beginPath();
        ctx.moveTo(stubStart, pos.y);
        ctx.lineTo(pos.dotX, pos.y);
        ctx.stroke();
      }
    }

    for (const node of nodes) {
      const p = node.person;
      const pos = nodeAnchor.get(p.id);
      if (!pos) continue;

      if (pos.isFemale) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = red;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pos.dotX, pos.y, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = red;
        ctx.beginPath();
        ctx.arc(pos.dotX, pos.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      const isSpouseNode = Boolean(p.isSpouse);
      const pageRefLabel = p.shixiPageRef
        ? formatCompactPageNo(p.shixiPageRef, layout.pageNumberStyle)
        : null;
      if (!isSpouseNode && variant === 'style_1' && pageRefLabel) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          `${pageRefLabel}页`,
          pos.colCenterX,
          pos.y - Math.round(pos.fittedFont * 0.58),
        );
      }
      if (!isSpouseNode && variant === 'style_3' && p.rank) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          p.rank,
          pos.colCenterX,
          pos.y - Math.round(pos.fittedFont * 0.58),
        );
      }

      ctx.fillStyle = isSpouseNode ? '#4a423b' : ink;
      ctx.font = `${isSpouseNode ? 'italic 400' : '700'} ${pos.fittedFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pos.label, pos.colCenterX, pos.y);

      let subY = pos.y + Math.round(pos.fittedFont * 0.62);
      if (!isSpouseNode && variant === 'style_2' && pageRefLabel) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`${pageRefLabel}页`, pos.colCenterX, subY);
        subY += Math.round(refFont * 1.25);
      }
      if (!isSpouseNode && variant === 'style_3' && p.briefBio) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(p.briefBio.slice(0, 12), pos.colCenterX, subY);
        subY += Math.round(refFont * 1.25);
      }
      const spouseItems = !isSpouseNode
        ? resolveDiaoxianSpouseItems(p, showSpouse)
        : [];
      if (spouseItems.length > 0) {
        const spouseFont = Math.max(
          ptToPx(6.5, pxPerMm),
          Math.round(pos.fittedFont * 0.82),
        );
        const lineH = Math.round(spouseFont * 1.28);
        const maxLineW = Math.max(Math.round(spouseFont * 3), colW - 4);
        const spaceW = Math.round(spouseFont * 0.35);

        const measured = spouseItems.map((sp) => {
          ctx.font = `400 ${spouseFont}px ${font}`;
          const prefixW = sp.prefix ? ctx.measureText(sp.prefix).width : 0;
          ctx.font = `700 ${spouseFont}px ${font}`;
          const nameW = ctx.measureText(sp.name).width;
          return { ...sp, prefixW, nameW, totalW: prefixW + nameW };
        });

        const lines: Array<typeof measured> = [];
        let curLine: typeof measured = [];
        let curW = 0;
        for (const item of measured) {
          const addW = curLine.length > 0 ? spaceW + item.totalW : item.totalW;
          if (curLine.length > 0 && curW + addW > maxLineW) {
            lines.push(curLine);
            curLine = [item];
            curW = item.totalW;
          } else {
            curLine.push(item);
            curW += addW;
          }
        }
        if (curLine.length > 0) lines.push(curLine);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        for (const line of lines.slice(0, 2)) {
          const lineTotalW =
            line.reduce((acc, it) => acc + it.totalW, 0) +
            Math.max(0, line.length - 1) * spaceW;
          let drawX = Math.round(pos.colCenterX - lineTotalW / 2);
          for (let i = 0; i < line.length; i += 1) {
            const it = line[i]!;
            if (i > 0) drawX += spaceW;
            if (it.prefix) {
              ctx.fillStyle = '#6b635b';
              ctx.font = `400 ${spouseFont}px ${font}`;
              ctx.fillText(it.prefix, drawX, subY);
              drawX += it.prefixW;
            }
            ctx.fillStyle = '#3a332d';
            ctx.font = `700 ${spouseFont}px ${font}`;
            ctx.fillText(it.name, drawX, subY);
            drawX += it.nameW;
          }
          subY += lineH;
        }
      }
      if (p.continuationPageRef) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(
          `↘${formatCompactPageNo(p.continuationPageRef, layout.pageNumberStyle)}`,
          pos.colCenterX,
          subY,
        );
        subY += Math.round(refFont * 1.2);
      }
      if (p.continuationFromPageRef) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(
          `↖${formatCompactPageNo(p.continuationFromPageRef, layout.pageNumberStyle)}`,
          pos.colCenterX,
          subY,
        );
      }
    }
    ctx.textBaseline = 'alphabetic';
    return;
  }

  const vMode: VerticalDiaoxianMode =
    variant === 'style_2'
      ? 'rtl_right'
      : variant === 'style_3'
        ? 'ltr_left'
        : 'rtl_center';
  const isLeftBadge = variant === 'style_3';
  const vLayout = computeVerticalDiaoxianLayout(persons, vMode);
  const treeH = box.h - (startY - box.y);
  const tierCount = Math.max(1, vLayout.generations.length);
  const tierH = treeH / tierCount;
  const badgeFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.genBadge, pxPerMm);
  const badgeW = Math.max(26, Math.round(badgeFont * 2.1));
  const badgeGap = Math.round(pxPerMm * 2.2);
  const treeAreaX = isLeftBadge ? box.x + badgeW + badgeGap : box.x;
  const treeAreaW = Math.max(60, box.w - badgeW - badgeGap);
  const red = '#c81e1e';
  const dotR = Math.max(2.6, Math.round(pxPerMm * 0.9));
  const refFont = ptToPx(6.8, pxPerMm);

  const nodePositions = new Map<
    string,
    { x: number; dotY: number; bottomY: number; nameFont: number }
  >();

  vLayout.generations.forEach((gen, tierIdx) => {
    const tierY = startY + tierIdx * tierH;
    const badgeX = isLeftBadge ? box.x : box.x + box.w - badgeW;
    const badgeH = Math.min(tierH * 0.72, Math.max(badgeFont * 3.6, 46));
    const badgeY = tierY + (tierH - badgeH) / 2;
    const genText =
      variant === 'style_3'
        ? `第${toChineseGenerationLabel(gen)}`
        : toChineseGenerationLabel(gen);

    ctx.save();
    if (variant === 'style_3') {
      ctx.fillStyle = '#fdfaf7';
      ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
      ctx.strokeStyle = '#c88c7e';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(badgeX, badgeY, badgeW, badgeH);
      ctx.strokeStyle = '#d9aba0';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(badgeX + 3, badgeY + 3, badgeW - 6, badgeH - 6);
      ctx.fillStyle = '#3a2520';
    } else {
      ctx.fillStyle = ink;
      ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.strokeRect(badgeX + 2.5, badgeY + 2.5, badgeW - 5, badgeH - 5);
      ctx.fillStyle = '#ffffff';
    }
    const chars = Array.from(genText);
    const bFont = Math.min(badgeFont, Math.floor((badgeH - 8) / Math.max(1, chars.length) * 0.88));
    ctx.font = `700 ${bFont}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const stepC = (badgeH - 8) / Math.max(1, chars.length);
    chars.forEach((ch, ci) => {
      ctx.fillText(ch, badgeX + badgeW / 2, badgeY + 4 + stepC * (ci + 0.5));
    });
    ctx.restore();
  });

  const baseNameFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeName, pxPerMm);
  for (const n of vLayout.nodes) {
    const tierY = startY + n.tierIdx * tierH;
    const cx = treeAreaX + n.centerRatio * treeAreaW;
    const topPad = variant === 'style_3' ? Math.round(refFont * 1.4) : Math.round(pxPerMm * 1.6);
    const dotY = tierY + topPad + dotR;
    const isFirstTier = n.tierIdx === 0 && variant === 'style_1';
    const nameFont = isFirstTier ? Math.round(baseNameFont * 1.15) : baseNameFont;
    const chars = Array.from(n.person.name.slice(0, 3));
    const nameEndY = dotY + dotR + 4 + chars.length * nameFont * 1.15;
    const bottomY = Math.min(tierY + tierH - 6, nameEndY + Math.round(refFont * 1.5));
    nodePositions.set(n.person.id, { x: cx, dotY, bottomY, nameFont });
  }

  ctx.strokeStyle = red;
  ctx.lineWidth = 1.4;
  for (const edge of vLayout.edges) {
    const parentPos = nodePositions.get(edge.parentId);
    const childPos = nodePositions.get(edge.childId);
    if (!parentPos || !childPos) continue;
    const midY = (parentPos.bottomY + childPos.dotY) / 2;
    ctx.beginPath();
    ctx.moveTo(parentPos.x, parentPos.bottomY);
    ctx.lineTo(parentPos.x, midY);
    ctx.lineTo(childPos.x, midY);
    ctx.lineTo(childPos.x, childPos.dotY - dotR);
    ctx.stroke();
  }

  for (const n of vLayout.nodes) {
    const p = n.person;
    const pos = nodePositions.get(p.id);
    if (!pos) continue;
    const tierY = startY + n.tierIdx * tierH;

    if (variant === 'style_3' && p.rank) {
      ctx.fillStyle = '#6b635b';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(p.rank, pos.x, pos.dotY - dotR - 2);
    }

    if (p.sex === 'female') {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = red;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pos.x, pos.dotY, dotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = red;
      ctx.beginPath();
      ctx.arc(pos.x, pos.dotY, dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    const spouseItems = resolveDiaoxianSpouseItems(p, showSpouse);
    const hasSpouseCaption = spouseItems.length > 0;
    const nameTopY = pos.dotY + dotR + pos.nameFont + 3;
    ctx.fillStyle = ink;
    ctx.font = `700 ${pos.nameFont}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    drawVerticalColumn(
      ctx,
      p.name.slice(0, 3),
      pos.x,
      nameTopY,
      pos.nameFont * 1.15,
      tierY + tierH - 12,
    );

    if (hasSpouseCaption) {
      const spouseFont = Math.max(
        ptToPx(6.5, pxPerMm),
        Math.round(pos.nameFont * 0.78),
      );
      const colX = pos.x + Math.round(pos.nameFont * 0.85);
      const maxY = tierY + tierH - 10;
      const stepY = spouseFont * 1.12;
      let cy = pos.dotY + dotR + spouseFont + 4;
      ctx.textAlign = 'center';
      for (const sp of spouseItems.slice(0, 2)) {
        for (const ch of Array.from(sp.prefix)) {
          if (cy > maxY) break;
          ctx.fillStyle = '#6b635b';
          ctx.font = `400 ${spouseFont}px ${font}`;
          ctx.fillText(ch, colX, cy);
          cy += stepY;
        }
        for (const ch of Array.from(sp.name)) {
          if (cy > maxY) break;
          ctx.fillStyle = '#3a332d';
          ctx.font = `700 ${spouseFont}px ${font}`;
          ctx.fillText(ch, colX, cy);
          cy += stepY;
        }
        cy += Math.round(spouseFont * 0.25);
        if (cy > maxY) break;
      }
    }

    if (p.shixiPageRef) {
      const refStr = formatCompactPageNo(p.shixiPageRef, layout.pageNumberStyle);
      ctx.fillStyle = '#6b635b';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(
        variant === 'style_3' ? `（转${refStr}页）` : `${refStr}页`,
        pos.x,
        pos.bottomY - Math.round(refFont * 1.2),
      );
    }
  }
  ctx.textBaseline = 'alphabetic';
}

export function drawLineageTablePage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  scene: LineageTablePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const font = getCanvasFontFamily(layout.fontFamily);
  const ink = '#1c1815';
  const muted = '#5c544d';

  if (scene.variant === 'modern_biography') {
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
      const plaqueW = Math.min(
        Math.round(box.w * 0.28),
        Math.round(headFont * 9),
      );
      const plaqueH = Math.round(headFont * 1.95);
      drawChamferedPlaque(
        ctx,
        box.x + (box.w - plaqueW) / 2,
        y,
        plaqueW,
        plaqueH,
        `第${group.chineseGenerationLabel}`,
        headFont,
      );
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
                const refLabel = child.compactPageNo
                  ? ` P${child.compactPageNo}`
                  : '';
                ctx.font = `400 ${refFont}px ${font}`;
                const rw = refLabel ? ctx.measureText(refLabel).width : 0;
                const segW = nw + rw + Math.round(bodyFont * 0.65);
                if (cx + segW > maxRight && cx > indentX) {
                  y += Math.round(bodyFont * 1.48);
                  if (y > box.y + box.h - 14) break;
                  cx = indentX;
                }
                ctx.fillStyle = ink;
                ctx.font = `700 ${bodyFont}px ${PDF_HEADING_FONT_STACK}`;
                ctx.fillText(child.name, cx, y);
                cx += nw;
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

  const tierCount = scene.classicalTierCount;
  const minGen = scene.minGen;
  const tierH = box.h / tierCount;
  const badgeW = Math.round(box.w * 0.082);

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
