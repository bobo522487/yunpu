import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookLayoutConfig } from '../types';
import type { LineageTreePageScene } from './bookPageScene';
import {
  getBookFontStack as getCanvasFontFamily,
  ptToPx,
  tokenizeVerticalRegisterText,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  alignSpouseGroupDotX,
  computeEulerTierMidY,
  computeHorizontalDiaoxianConnectors,
  computeHorizontalDiaoxianLayout,
  computeVerticalDiaoxianConnectors,
  computeVerticalDiaoxianLayout,
  formatEulerGenerationLabel,
  resolveCrossPageBusSpan,
  resolveDiaoxianNodeCaptions,
  resolveDiaoxianVariantSpec,
} from './diaoxianLayout';
import {
  drawChamferedPlaque,
  drawVerticalColumn,
  drawVerticalTokensColumn,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
} from './pdfCanvasPrimitives';
import { drawPdfGenerationTitlePlaque } from './pdfGenerationPlaque';

export function drawLineageTreePage(
  ctx: WebBookDrawContext,
  box: ContentBox,
  scene: LineageTreePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const font = getCanvasFontFamily(layout.fontFamily);
  const { persons, title, direction, generationsPerPage, showSpouse } = scene;
  const variant = scene.variant ?? 'style_1';
  const variantSpec = resolveDiaoxianVariantSpec(direction, variant);
  const ink = '#1c1815';

  const titleFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.title, pxPerMm);
  if (title) {
    ctx.fillStyle = ink;
    ctx.font = `700 ${titleFont}px ${PDF_HEADING_FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(title, box.x + box.w / 2, box.y + titleFont + 4);
  }

  if (persons.length === 0) return;

  const startY = title
    ? box.y + titleFont + Math.round(titleFont * 0.95)
    : box.y + Math.round(pxPerMm * 1.5);

  if (direction === 'horizontal') {
    const hLayout = computeHorizontalDiaoxianLayout(
      persons,
      generationsPerPage,
      variantSpec.horizontalAlign,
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
    const plaqueTopY = startY;

    const plaqueH = Math.max(
      18,
      Math.round(ptToPx(PDF_TYPOGRAPHY_PT.index.cell, pxPerMm) * 1.65),
    );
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
      const genLabel = variantSpec.formatGenerationLabel(genNum);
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

    alignSpouseGroupDotX(spouseEdges, (id) => nodeAnchor.get(id));

    ctx.strokeStyle = red;
    ctx.lineWidth = 1.25;

    const contTopY = plaqueTopY + plaqueH + Math.round(pxPerMm * 1.2);
    const segments = computeHorizontalDiaoxianConnectors({
      edges,
      spouseEdges,
      topContinuationNodes,
      topSpouseContinuationNodes,
      anchorStubNodes: nodes,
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
      getAnchorStubStartX: (_node, anchor) =>
        Math.max(box.x + 1, anchor.dotX - Math.round(pxPerMm * 3.0)),
      minAnchorStubLength: 3,
      contTopY,
    });
    ctx.beginPath();
    for (const seg of segments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    for (const node of nodes) {
      const p = node.person;
      const pos = nodeAnchor.get(p.id);
      if (!pos) continue;

      const isSpouseNode = Boolean(p.isSpouse);
      const captions = resolveDiaoxianNodeCaptions({
        person: p,
        direction: 'horizontal',
        variant,
        pageNumberStyle: layout.pageNumberStyle,
        showSpouse,
      });

      if (captions.parentContinuationName) {
        ctx.fillStyle = '#7a2e22';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          captions.parentContinuationName,
          pos.colCenterX,
          pos.y - Math.round(pos.fittedFont * 0.92),
        );
      }

      if (captions.isMissingPlaceholder) {
        ctx.save();
        ctx.fillStyle = '#faf8f5';
        ctx.strokeStyle = '#9c9288';
        ctx.lineWidth = 1;
        if ('setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
          ctx.setLineDash([2, 2]);
        }
        ctx.fillRect(pos.dotX - dotR, pos.y - dotR, dotR * 2, dotR * 2);
        ctx.strokeRect(pos.dotX - dotR, pos.y - dotR, dotR * 2, dotR * 2);
        ctx.restore();
      } else if (pos.isFemale) {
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

      if (captions.topCaption) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          captions.topCaption,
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
      if (captions.kinshipNote) {
        ctx.fillStyle = '#7a2e22';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(captions.kinshipNote, pos.colCenterX, subY);
        subY += Math.round(refFont * 1.2);
      }
      if (captions.bottomCaption) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(captions.bottomCaption, pos.colCenterX, subY);
        subY += Math.round(refFont * 1.25);
      }
      if (captions.lifespanCaption) {
        const bioText = captions.lifespanCaption;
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
      if (captions.spouseItems.length > 0) {
        const spouseFont = Math.max(
          ptToPx(6.5, pxPerMm),
          Math.round(pos.fittedFont * 0.82),
        );
        const lineH = Math.round(spouseFont * 1.28);
        const maxLineW = Math.max(Math.round(spouseFont * 3), colW - 4);
        const spaceW = Math.round(spouseFont * 0.35);

        const measured = captions.spouseItems.map((sp) => {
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
      if (captions.continuationForward) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(captions.continuationForward.label, pos.colCenterX, subY);
        subY += Math.round(refFont * 1.2);
      }
      if (captions.continuationBack) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(captions.continuationBack.label, pos.colCenterX, subY);
      }
    }
    ctx.textBaseline = 'alphabetic';
    return;
  }

  const isEulerGrid = scene.chartGeometry === 'euler_grid';
  const showPlaques = isEulerGrid ? scene.showTierPlaques !== false : true;
  const chartFont = isEulerGrid
    ? getCanvasFontFamily(scene.typography.body.fontFamily)
    : font;
  const secondaryNodeIds = new Set(
    persons
      .filter((p) => Boolean(p.isDualHeirRef || p.isAdoptedOutRef))
      .map((p) => p.id),
  );
  // 欧式世数牌匾固定置于右侧（ADR-0186 Q5/Q8）
  const isLeftBadge = isEulerGrid ? false : variantSpec.isLeftBadge;
  const vLayout = computeVerticalDiaoxianLayout(
    persons,
    variantSpec.verticalMode,
    {
      showSpouse,
      isEulerChart: isEulerGrid,
      ...(isEulerGrid && scene.generations?.length
        ? { fixedGenerations: scene.generations }
        : {}),
    },
  );
  const treeH = box.h - (startY - box.y);
  const tierCount = Math.max(1, vLayout.generations.length);
  const tierH = treeH / tierCount;
  const badgeFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.genBadge, pxPerMm);
  const badgeW = showPlaques ? Math.max(30, Math.round(badgeFont * 2.35)) : 0;
  const badgeGap = showPlaques ? Math.round(pxPerMm * 2.2) : 0;
  const treeAreaX = showPlaques && isLeftBadge ? box.x + badgeW + badgeGap : box.x;
  const treeAreaW = showPlaques
    ? Math.max(60, box.w - badgeW - badgeGap)
    : box.w;
  const red = '#c81e1e';
  const dotR = Math.max(2.6, Math.round(pxPerMm * 0.9));
  const refFont = isEulerGrid ? ptToPx(7.5, pxPerMm) : ptToPx(6.8, pxPerMm);
  const eulerTopNameFont = ptToPx(15.5, pxPerMm);
  const eulerSubNameFont = ptToPx(11, pxPerMm);

  const measureVerticalTokensHeight = (
    tokens: ReturnType<typeof tokenizeVerticalRegisterText>,
    stepY: number,
  ): number => tokens.reduce((sum, token) => sum + token.weight * stepY, 0);

  const drawVerticalBracketedRefPdf = (
    label: string,
    cx: number,
    topY: number,
    stepY: number,
    fSize: number,
    color: string,
  ): number => {
    const tokens = tokenizeVerticalRegisterText(label);
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = `400 ${fSize}px ${chartFont}`;
    const endY = drawVerticalTokensColumn(
      ctx,
      tokens,
      cx,
      topY,
      topY + 2000,
      fSize,
      stepY,
    );
    ctx.restore();
    return endY;
  };

  const drawMicroBookIconPdf = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
  ) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(0.7, w * 0.12);
    ctx.strokeRect(x, y, w, h);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.28, y + h * 0.28);
    ctx.lineTo(x + w * 0.72, y + h * 0.28);
    ctx.moveTo(x + w * 0.28, y + h * 0.52);
    ctx.lineTo(x + w * 0.72, y + h * 0.52);
    ctx.moveTo(x + w * 0.28, y + h * 0.75);
    ctx.lineTo(x + w * 0.58, y + h * 0.75);
    ctx.stroke();
    ctx.restore();
  };

  const nodePositions = new Map<
    string,
    { x: number; dotY: number; bottomY: number; nameFont: number }
  >();

  if (showPlaques) {
    vLayout.generations.forEach((gen, tierIdx) => {
      const tierY = startY + tierIdx * tierH;
      const badgeX = isLeftBadge ? box.x : box.x + box.w - badgeW;
      const badgeH = Math.min(tierH * 0.82, Math.max(Math.round(badgeFont * 4.5 + 14), 56));
      const badgeY = tierY + (tierH - badgeH) / 2;
      const genText = isEulerGrid
        ? formatEulerGenerationLabel(gen)
        : variantSpec.formatGenerationLabel(gen);

      if (scene.generationTitleBorderStyle || isEulerGrid) {
        const chars = Array.from(genText);
        const bFont = Math.min(
          badgeFont,
          Math.floor((badgeW - 10) * 0.85),
          Math.floor(((badgeH - 8) / Math.max(4, chars.length)) * 0.88),
        );
        drawPdfGenerationTitlePlaque(ctx, {
          styleId: scene.generationTitleBorderStyle ?? 'style_1',
          label: genText,
          x: badgeX,
          y: badgeY,
          w: badgeW,
          h: badgeH,
          orientation: 'vertical',
          fontFamily: chartFont,
          fontSize: bFont,
        });
        return;
      }
      ctx.save();
      if (variantSpec.isDetailed) {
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
      const bFont = Math.min(
        badgeFont,
        Math.floor(((badgeH - 8) / Math.max(1, chars.length)) * 0.88),
      );
      ctx.font = `700 ${bFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const stepC = (badgeH - 8) / Math.max(1, chars.length);
      chars.forEach((ch, ci) => {
        ctx.fillText(ch, badgeX + badgeW / 2, badgeY + 4 + stepC * (ci + 0.5));
      });
      ctx.restore();
    });
  }

  const eulerTopHasAnyBack =
    isEulerGrid &&
    vLayout.nodes.some(
      (n) => n.tierIdx === 0 && Boolean(n.person.continuationFromPageRef),
    );
  const eulerTopRefReserve = eulerTopHasAnyBack ? Math.round(refFont * 4.9) : Math.round(pxPerMm * 1.5);
  const baseNameFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeName, pxPerMm);
  for (const n of vLayout.nodes) {
    const tierY = startY + n.tierIdx * tierH;
    const cx = treeAreaX + n.centerRatio * treeAreaW;
    if (isEulerGrid) {
      const isTopTier = n.tierIdx === 0;
      const nameFont = isTopTier ? eulerTopNameFont : eulerSubNameFont;
      const dotY = isTopTier
        ? tierY + eulerTopRefReserve
        : tierY + Math.round(pxPerMm * 1.6) + dotR;
      const chars = Array.from(n.person.name);
      const nameEndY =
        (isTopTier ? dotY : dotY + dotR + 3) + chars.length * nameFont * 1.12;
      const footReserve = n.person.continuationPageRef
        ? Math.round(refFont * 4.8)
        : n.person.shixiPageRef
          ? Math.round(refFont * 1.6)
          : 4;
      const bottomY = Math.min(tierY + tierH - 10, nameEndY + footReserve);
      nodePositions.set(n.person.id, { x: cx, dotY, bottomY, nameFont });
    } else {
      const topPad = variantSpec.isDetailed
        ? Math.round(refFont * 1.4)
        : Math.round(pxPerMm * 1.6);
      const dotY = tierY + topPad + dotR;
      const isFirstTier = n.tierIdx === 0 && variant === 'style_1';
      const nameFont = isFirstTier ? Math.round(baseNameFont * 1.15) : baseNameFont;
      const chars = Array.from(n.person.name.slice(0, 3));
      const nameEndY = dotY + dotR + 4 + chars.length * nameFont * 1.15;
      const bottomY = Math.min(tierY + tierH - 6, nameEndY + Math.round(refFont * 1.5));
      nodePositions.set(n.person.id, { x: cx, dotY, bottomY, nameFont });
    }
  }

  const crossPageBuses = isEulerGrid ? (scene.crossPageBuses ?? []) : [];
  const crossBusParentIds = new Set(crossPageBuses.map((b) => b.parentId));
  const tierIdxByGen = new Map(vLayout.generations.map((g, i) => [g, i]));

  ctx.strokeStyle = red;
  ctx.lineWidth = 1.4;
  const verticalConnectors = computeVerticalDiaoxianConnectors({
    edges: isEulerGrid
      ? vLayout.edges.filter((e) => !crossBusParentIds.has(e.parentId))
      : vLayout.edges,
    getAnchor: (id) => {
      const pos = nodePositions.get(id);
      if (!pos) return undefined;
      return {
        x: pos.x,
        topY: pos.dotY - dotR,
        bottomY: pos.bottomY,
      };
    },
  }).map((conn) => {
    if (!isEulerGrid) return conn;
    const parentNode = vLayout.nodeById.get(conn.parentId);
    const busY = parentNode
      ? computeEulerTierMidY(
          (t) => startY + t * tierH,
          tierH,
          parentNode.tierIdx,
        )
      : conn.midY;
    return { ...conn, midY: busY };
  });
  for (const conn of verticalConnectors) {
    const isSecondary = secondaryNodeIds.has(conn.childId);
    ctx.save();
    ctx.strokeStyle = isSecondary ? '#7a2e22' : red;
    ctx.lineWidth = 1.4;
    if (isSecondary && 'setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([4, 3]);
    }
    ctx.beginPath();
    ctx.moveTo(conn.x1, conn.y1);
    ctx.lineTo(conn.x1, conn.midY);
    ctx.lineTo(conn.x2, conn.midY);
    ctx.lineTo(conn.x2, conn.y2);
    ctx.stroke();
    ctx.restore();
  }
  for (const bus of crossPageBuses) {
    const pTierIdx =
      tierIdxByGen.get(bus.parentGeneration) ??
      Math.max(0, (tierIdxByGen.get(bus.childGeneration) ?? 1) - 1);
    const busY = computeEulerTierMidY(
      (t) => startY + t * tierH,
      tierH,
      pTierIdx,
    );
    const parentPos = nodePositions.get(bus.parentId);
    const childPositions = bus.childIds
      .map((id) => ({ id, pos: nodePositions.get(id) }))
      .filter((item): item is { id: string; pos: NonNullable<typeof item.pos> } =>
        Boolean(item.pos),
      );
    const childXs = childPositions.map((c) => c.pos.x);
    const rightTreeEdge = treeAreaX + treeAreaW;
    const { startX: busStartX, endX: busEndX } = resolveCrossPageBusSpan({
      flow: bus.flow,
      parentX: parentPos ? parentPos.x : null,
      childXs,
      leftEdge: box.x,
      rightEdge: rightTreeEdge,
    });

    ctx.save();
    ctx.strokeStyle = red;
    ctx.lineWidth = 1.4;
    if (bus.parentOnThisPage && parentPos) {
      ctx.beginPath();
      ctx.moveTo(parentPos.x, parentPos.bottomY);
      ctx.lineTo(parentPos.x, busY);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(busStartX, busY);
    ctx.lineTo(busEndX, busY);
    ctx.stroke();
    for (const c of childPositions) {
      const isSecondary = secondaryNodeIds.has(c.id);
      ctx.save();
      ctx.strokeStyle = isSecondary ? '#7a2e22' : red;
      if (isSecondary && 'setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([4, 3]);
      }
      ctx.beginPath();
      ctx.moveTo(c.pos.x, busY);
      ctx.lineTo(c.pos.x, c.pos.dotY - dotR);
      ctx.stroke();
      ctx.restore();
    }
    if (bus.edgeLabel) {
      ctx.fillStyle = '#7a2e22';
      ctx.font = `400 ${refFont}px ${chartFont}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(bus.edgeLabel, rightTreeEdge - 4, busY - 2);
    }
    ctx.restore();
  }
  if (!isEulerGrid) {
    for (const n of vLayout.nodes) {
      if (
        n.person.parentOnPrevPage &&
        (!n.person.fatherId || !vLayout.nodeById.has(n.person.fatherId))
      ) {
        const pos = nodePositions.get(n.person.id);
        if (!pos) continue;
        ctx.beginPath();
        ctx.moveTo(pos.x, startY);
        ctx.lineTo(pos.x, pos.dotY - dotR);
        ctx.stroke();
      }
    }
  }

  for (const n of vLayout.nodes) {
    const p = n.person;
    const pos = nodePositions.get(p.id);
    if (!pos) continue;
    const tierY = startY + n.tierIdx * tierH;
    const captions = resolveDiaoxianNodeCaptions({
      person: p,
      direction: 'vertical',
      variant,
      pageNumberStyle: layout.pageNumberStyle,
      showSpouse,
      isEulerClassic: isEulerGrid,
    });

    if (isEulerGrid) {
      const isTopTier = n.tierIdx === 0;
      if (isTopTier && captions.continuationBack) {
        const stepRef = refFont * 1.12;
        const backTokens = tokenizeVerticalRegisterText(
          captions.continuationBack.label,
        );
        const refStartY =
          pos.dotY - measureVerticalTokensHeight(backTokens, stepRef) - 2;
        drawVerticalBracketedRefPdf(
          captions.continuationBack.label,
          pos.x,
          refStartY,
          stepRef,
          refFont,
          ink,
        );
      }
      if (!isTopTier) {
        if (captions.isMissingPlaceholder) {
          ctx.save();
          ctx.fillStyle = '#faf8f5';
          ctx.strokeStyle = '#9c9288';
          ctx.lineWidth = 1;
          if ('setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
            ctx.setLineDash([2, 2]);
          }
          ctx.fillRect(pos.x - dotR, pos.dotY - dotR, dotR * 2, dotR * 2);
          ctx.strokeRect(pos.x - dotR, pos.dotY - dotR, dotR * 2, dotR * 2);
          ctx.restore();
        } else if (p.sex === 'female') {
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
      }

      const nameStartY = isTopTier
        ? pos.dotY + pos.nameFont * 0.92
        : pos.dotY + dotR + pos.nameFont + 2;
      ctx.fillStyle = captions.isMissingPlaceholder ? '#7c746a' : ink;
      ctx.font = `${captions.isMissingPlaceholder ? '400' : '700'} ${pos.nameFont}px ${chartFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const nameEndY = drawVerticalColumn(
        ctx,
        p.name,
        pos.x,
        nameStartY,
        pos.nameFont * 1.12,
        tierY + tierH - 12,
      );

      if (captions.spouseItems.length > 0) {
        const spouseFont = Math.max(
          ptToPx(6.5, pxPerMm),
          Math.round(pos.nameFont * 0.72),
        );
        const colX = pos.x - Math.round(pos.nameFont * 0.85);
        const maxY = tierY + tierH - 10;
        const stepY = spouseFont * 1.12;
        let cy = nameStartY;
        ctx.textAlign = 'center';
        for (const sp of captions.spouseItems.slice(0, 2)) {
          for (const ch of Array.from(sp.prefix)) {
            if (cy > maxY) break;
            ctx.fillStyle = '#6b635b';
            ctx.font = `400 ${spouseFont}px ${chartFont}`;
            ctx.fillText(ch, colX, cy);
            cy += stepY;
          }
          for (const ch of Array.from(sp.name)) {
            if (cy > maxY) break;
            ctx.fillStyle = '#3a332d';
            ctx.font = `700 ${spouseFont}px ${chartFont}`;
            ctx.fillText(ch, colX, cy);
            cy += stepY;
          }
          cy += Math.round(spouseFont * 0.25);
          if (cy > maxY) break;
        }
      }

      const footTopY = nameEndY - pos.nameFont * 0.75 + 3;
      if (captions.continuationForward) {
        drawVerticalBracketedRefPdf(
          captions.continuationForward.label,
          pos.x,
          footTopY,
          refFont * 1.12,
          refFont,
          ink,
        );
      } else if (captions.bookPageRef) {
        const label = captions.bookPageRef.label;
        ctx.font = `400 ${refFont}px ${chartFont}`;
        const iconW = Math.max(5, Math.round(refFont * 0.72));
        const iconH = Math.max(6, Math.round(refFont * 0.92));
        const gap = Math.max(1.5, Math.round(refFont * 0.2));
        const textW = ctx.measureText(label).width;
        const totalW = iconW + gap + textW;
        const startX = pos.x - totalW / 2;
        drawMicroBookIconPdf(startX, footTopY + 1, iconW, iconH, '#3a332d');
        ctx.fillStyle = '#3a332d';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, startX + iconW + gap, footTopY + 1 + iconH / 2);
        ctx.textBaseline = 'alphabetic';
      }
      continue;
    }

    if (captions.continuationBack) {
      const stepRef = refFont * 1.12;
      const backTokens = tokenizeVerticalRegisterText(
        captions.continuationBack.label,
      );
      const refTopY =
        pos.dotY - dotR - measureVerticalTokensHeight(backTokens, stepRef) - 2;
      drawVerticalBracketedRefPdf(
        captions.continuationBack.label,
        pos.x,
        refTopY,
        stepRef,
        refFont,
        '#7a2e22',
      );
    } else if (captions.parentContinuationName) {
      ctx.fillStyle = '#7a2e22';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(captions.parentContinuationName, pos.x, pos.dotY - dotR - 2);
    } else if (captions.topCaption) {
      ctx.fillStyle = '#6b635b';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(captions.topCaption, pos.x, pos.dotY - dotR - 2);
    }

    if (captions.isMissingPlaceholder) {
      ctx.save();
      ctx.fillStyle = '#faf8f5';
      ctx.strokeStyle = '#9c9288';
      ctx.lineWidth = 1;
      if ('setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([2, 2]);
      }
      ctx.fillRect(pos.x - dotR, pos.dotY - dotR, dotR * 2, dotR * 2);
      ctx.strokeRect(pos.x - dotR, pos.dotY - dotR, dotR * 2, dotR * 2);
      ctx.restore();
    } else if (p.sex === 'female') {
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

    const nameTopY = pos.dotY + dotR + pos.nameFont + 3;
    ctx.fillStyle = captions.isMissingPlaceholder ? '#7c746a' : ink;
    ctx.font = `${captions.isMissingPlaceholder ? '400' : '700'} ${pos.nameFont}px ${font}`;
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

    if (captions.inlineBriefBio) {
      const briefFont = Math.max(ptToPx(6, pxPerMm), Math.round(pos.nameFont * 0.62));
      ctx.fillStyle = '#5c544d';
      ctx.font = `400 ${briefFont}px ${font}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        captions.inlineBriefBio.slice(0, 18),
        pos.x - Math.round(pos.nameFont * 0.9),
        pos.dotY + dotR + briefFont + 4,
        briefFont * 1.12,
        tierY + tierH - 14,
      );
    }

    if (captions.spouseItems.length > 0) {
      const spouseFont = Math.max(
        ptToPx(6.5, pxPerMm),
        Math.round(pos.nameFont * 0.78),
      );
      const colX = pos.x + Math.round(pos.nameFont * 0.85);
      const maxY = tierY + tierH - 10;
      const stepY = spouseFont * 1.12;
      let cy = pos.dotY + dotR + spouseFont + 4;
      ctx.textAlign = 'center';
      for (const sp of captions.spouseItems.slice(0, 2)) {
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

    let footY = pos.bottomY - Math.round(refFont * 1.2);
    if (captions.kinshipNote) {
      ctx.fillStyle = '#7a2e22';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(captions.kinshipNote, pos.x, footY);
      footY += Math.round(refFont * 1.18);
    }
    if (captions.bottomCaption) {
      ctx.fillStyle = '#6b635b';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(captions.bottomCaption, pos.x, footY);
      footY += Math.round(refFont * 1.18);
    }
    if (captions.continuationForward) {
      drawVerticalBracketedRefPdf(
        captions.continuationForward.label,
        pos.x,
        footY,
        refFont * 1.12,
        refFont,
        '#7a2e22',
      );
    }
  }
  ctx.textBaseline = 'alphabetic';
}
