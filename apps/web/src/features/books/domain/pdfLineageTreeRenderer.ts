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
  computeVerticalDiaoxianLayout,
  type VerticalDiaoxianMode,
} from './diaoxianLayout';
import {
  drawChamferedPlaque,
  drawVerticalColumn,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
  toChineseGenerationLabel,
} from './pdfCanvasPrimitives';
import { drawPdfGenerationTitlePlaque } from './pdfGenerationPlaque';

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
      if (scene.generationTitleBorderStyle) {
        drawPdfGenerationTitlePlaque(ctx, {
          styleId: scene.generationTitleBorderStyle,
          label: genLabel,
          x: gx,
          y: plaqueTopY,
          w: colW,
          h: plaqueH,
          orientation: 'horizontal',
          fontFamily: font,
          fontSize: plaqueFont,
        });
      } else if (variant === 'style_1') {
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
        const bioText = p.briefBio;
        const minBioFont = ptToPx(5.5, pxPerMm);
        const maxBioW = Math.max(Math.round(refFont * 5), colW - 4);
        let bioFont = refFont;
        ctx.font = `400 ${bioFont}px ${font}`;
        const measuredW = ctx.measureText(bioText).width;
        if (measuredW > maxBioW && measuredW > 0) {
          bioFont = Math.max(
            minBioFont,
            Math.floor((bioFont * maxBioW) / measuredW),
          );
          ctx.font = `400 ${bioFont}px ${font}`;
        }
        ctx.fillStyle = '#6b635b';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(bioText, pos.colCenterX, subY);
        subY += Math.round(bioFont * 1.28);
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

    if (scene.generationTitleBorderStyle) {
      const chars = Array.from(genText);
      const bFont = Math.min(
        badgeFont,
        Math.floor(((badgeH - 8) / Math.max(1, chars.length)) * 0.88),
      );
      drawPdfGenerationTitlePlaque(ctx, {
        styleId: scene.generationTitleBorderStyle,
        label: genText,
        x: badgeX,
        y: badgeY,
        w: badgeW,
        h: badgeH,
        orientation: 'vertical',
        fontFamily: font,
        fontSize: bFont,
      });
      return;
    }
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
