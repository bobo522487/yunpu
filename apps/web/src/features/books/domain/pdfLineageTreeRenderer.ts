import type { BookLayoutConfig } from '../types';
import {
  resolveDiaoxianSpouseItems,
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
} from './diaoxianLayout';
import {
  drawChamferedPlaque,
  drawVerticalColumn,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  toChineseGenerationLabel,
} from './pdfCanvasPrimitives';

export function drawLineageTreePage(
  ctx: CanvasRenderingContext2D,
  box: ContentBox,
  scene: LineageTreePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const font = getCanvasFontFamily(layout.fontFamily);
  const { persons, title, direction, generationsPerPage, showSpouse } = scene;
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
    const hLayout = computeHorizontalDiaoxianLayout(persons, generationsPerPage);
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
      drawChamferedPlaque(
        ctx,
        gx,
        plaqueTopY,
        colW,
        plaqueH,
        `${minGen + c}世`,
        plaqueFont,
      );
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
      ctx.fillStyle = isSpouseNode ? '#4a423b' : ink;
      ctx.font = `${isSpouseNode ? 'italic 400' : '700'} ${pos.fittedFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pos.label, pos.colCenterX, pos.y);

      let subY = pos.y + Math.round(pos.fittedFont * 0.62);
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

  const treeH = box.h - (startY - box.y);
  const gens = Array.from(new Set(persons.map((p) => p.generation))).sort(
    (a, b) => a - b,
  );
  const tierCount = Math.max(1, gens.length);
  const tierH = treeH / tierCount;
  const nodePositions = new Map<
    string,
    { x: number; y: number; w: number; h: number }
  >();

  gens.forEach((gen, gIdx) => {
    const tierPersons = persons.filter((p) => p.generation === gen);
    const tierY = startY + gIdx * tierH;

    if (gIdx > 0) {
      ctx.save();
      ctx.strokeStyle = '#d6cfc7';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(box.x, tierY);
      ctx.lineTo(box.x + box.w, tierY);
      ctx.stroke();
      ctx.restore();
    }

    const badgeFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.genBadge, pxPerMm);
    ctx.fillStyle = '#6b635b';
    ctx.font = `600 ${badgeFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      toChineseGenerationLabel(gen),
      box.x + box.w - 4,
      tierY + badgeFont + 8,
    );

    const usableW = box.w - Math.max(64, Math.round(badgeFont * 3.4));
    const maxNodeW = Math.round(pxPerMm * 15);
    const minNodeW = Math.round(pxPerMm * 8.5);
    const maxNodeH = Math.round(pxPerMm * 19);
    const minNodeH = Math.round(pxPerMm * 11);
    const nodeW = Math.min(
      maxNodeW,
      Math.max(
        minNodeW,
        Math.floor(usableW / Math.max(1, tierPersons.length) - pxPerMm * 1.6),
      ),
    );
    const nodeH = Math.min(
      maxNodeH,
      Math.max(minNodeH, Math.floor(tierH * 0.64)),
    );
    const step = usableW / Math.max(1, tierPersons.length);

    tierPersons.forEach((p, pIdx) => {
      const cx = box.x + step * (pIdx + 0.5);
      const ny = tierY + (tierH - nodeH) / 2;
      nodePositions.set(p.id, { x: cx, y: ny, w: nodeW, h: nodeH });
    });
  });

  ctx.strokeStyle = '#c81e1e';
  ctx.lineWidth = 1.6;
  for (const p of persons) {
    if (!p.fatherId) continue;
    const parentPos = nodePositions.get(p.fatherId);
    const childPos = nodePositions.get(p.id);
    if (!parentPos || !childPos) continue;
    const midY = (parentPos.y + parentPos.h + childPos.y) / 2;
    ctx.beginPath();
    ctx.moveTo(parentPos.x, parentPos.y + parentPos.h);
    ctx.lineTo(parentPos.x, midY);
    ctx.lineTo(childPos.x, midY);
    ctx.lineTo(childPos.x, childPos.y);
    ctx.stroke();
  }

  for (const p of persons) {
    const pos = nodePositions.get(p.id);
    if (!pos) continue;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(pos.x - pos.w / 2, pos.y, pos.w, pos.h);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pos.x - pos.w / 2, pos.y, pos.w, pos.h);

    const nameFont = Math.max(
      ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeNameMin, pxPerMm),
      Math.min(
        ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeName, pxPerMm),
        Math.round(pos.w * 0.42),
      ),
    );
    const spouseItems = resolveDiaoxianSpouseItems(p, showSpouse);
    const hasSpouseCaption = spouseItems.length > 0;
    ctx.fillStyle = ink;
    ctx.font = `700 ${nameFont}px ${font}`;
    ctx.textAlign = 'center';
    drawVerticalColumn(
      ctx,
      p.name.slice(0, 3),
      hasSpouseCaption ? pos.x + Math.round(nameFont * 0.42) : pos.x,
      pos.y + nameFont + 6,
      nameFont * 1.15,
      pos.y + pos.h - 4,
    );
    if (hasSpouseCaption) {
      const spouseFont = Math.max(
        ptToPx(6.5, pxPerMm),
        Math.round(nameFont * 0.72),
      );
      const colX = pos.x - Math.round(nameFont * 0.48);
      const maxY = pos.y + pos.h - 4;
      const stepY = spouseFont * 1.12;
      let cy = pos.y + spouseFont + 6;
      ctx.textAlign = 'center';
      for (const sp of spouseItems) {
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
  }
}
