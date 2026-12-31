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
  buildHorizontalLineageTreeDrawPlan,
  buildVerticalLineageTreeDrawPlan,
  createPdfHorizontalTreeMetrics,
  createPdfVerticalTreeMetrics,
} from './lineageTreeDrawPlan';
import {
  drawChamferedPlaque,
  drawVerticalColumn,
  drawVerticalTokensColumn,
  measureVerticalTokensHeight,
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
  plaqueBorderImage?: HTMLImageElement | null,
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

  const startY = title
    ? box.y + titleFont + Math.round(titleFont * 0.95)
    : box.y + Math.round(pxPerMm * 1.5);

  if (direction === 'horizontal') {
    const plan = buildHorizontalLineageTreeDrawPlan(
      {
        persons,
        generationsPerPage,
        variant: scene.variant,
        pageNumberStyle: layout.pageNumberStyle,
        showSpouse,
        lineColor: scene.lineColor,
        personPageRefMode: scene.personPageRefMode,
      },
      createPdfHorizontalTreeMetrics({
        box,
        startY,
        pxPerMm,
        plaqueBaseFontPx: ptToPx(PDF_TYPOGRAPHY_PT.index.cell, pxPerMm),
        plaqueMinFontPx: ptToPx(9, pxPerMm),
        plaqueMaxFontPx: ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.genBadge, pxPerMm),
        nodeNameMinFontPx: ptToPx(10.5, pxPerMm),
        nodeNameMaxFontPx: ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeName, pxPerMm),
        nodeNameFloorFontPx: ptToPx(
          PDF_TYPOGRAPHY_PT.diaoxian.nodeNameMin,
          pxPerMm,
        ),
        refFontPx: ptToPx(6.8, pxPerMm),
        measureTextWidth: (label, fontSize, isSpouse) => {
          ctx.font = `${isSpouse ? 'italic 400' : '700'} ${fontSize}px ${font}`;
          return ctx.measureText(label).width;
        },
      }),
    );

    const { variant, canvas, generationPlaques, nodes, segments } = plan;
    const { colWidth: colW, dotRadius: dotR, refFont, strokeColor: lineStroke } = canvas;

    for (const plaque of generationPlaques) {
      if (scene.generationTitleBorderStyle) {
        drawPdfGenerationTitlePlaque(ctx, {
          styleId: scene.generationTitleBorderStyle,
          label: plaque.label,
          x: plaque.x,
          y: plaque.y,
          w: plaque.w,
          h: plaque.h,
          orientation: 'horizontal',
          fontFamily: font,
          fontSize: plaque.fontSize,
          borderImage: plaqueBorderImage,
        });
      } else if (variant === 'style_1') {
        ctx.save();
        ctx.fillStyle = '#fdfaf7';
        ctx.fillRect(plaque.x, plaque.y, plaque.w, plaque.h);
        ctx.strokeStyle = '#c88c7e';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(plaque.x, plaque.y, plaque.w, plaque.h);
        ctx.strokeStyle = '#d9aba0';
        ctx.lineWidth = 0.9;
        ctx.strokeRect(
          plaque.x + 3,
          plaque.y + 3,
          plaque.w - 6,
          plaque.h - 6,
        );
        ctx.fillStyle = '#3a2520';
        ctx.font = `700 ${plaque.fontSize}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          plaque.label,
          plaque.x + plaque.w / 2,
          plaque.y + plaque.h / 2,
        );
        ctx.restore();
      } else {
        drawChamferedPlaque(
          ctx,
          plaque.x,
          plaque.y,
          plaque.w,
          plaque.h,
          plaque.label,
          plaque.fontSize,
        );
      }
    }

    ctx.strokeStyle = lineStroke;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (const seg of segments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    for (const node of nodes) {
      const { captions, isSpouse: isSpouseNode } = node;

      if (captions.parentContinuationName) {
        ctx.fillStyle = '#7a2e22';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          captions.parentContinuationName,
          node.colCenterX,
          node.y - Math.round(node.fittedFont * 0.92),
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
        ctx.fillRect(node.dotX - dotR, node.y - dotR, dotR * 2, dotR * 2);
        ctx.strokeRect(node.dotX - dotR, node.y - dotR, dotR * 2, dotR * 2);
        ctx.restore();
      } else if (node.isFemale) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = lineStroke;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(node.dotX, node.y, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = lineStroke;
        ctx.beginPath();
        ctx.arc(node.dotX, node.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (captions.topCaption) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(
          captions.topCaption,
          node.colCenterX,
          node.y - Math.round(node.fittedFont * 0.58),
        );
      }

      ctx.fillStyle = isSpouseNode ? '#4a423b' : ink;
      ctx.font = `${isSpouseNode ? 'italic 400' : '700'} ${node.fittedFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const hDisplayLabel = captions.besidePageRef
        ? `${node.label} ${captions.besidePageRef.label}`
        : node.label;
      ctx.fillText(hDisplayLabel, node.colCenterX, node.y);

      let subY = node.y + Math.round(node.fittedFont * 0.62);
      if (captions.kinshipNote) {
        ctx.fillStyle = '#7a2e22';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(captions.kinshipNote, node.colCenterX, subY);
        subY += Math.round(refFont * 1.2);
      }
      if (captions.bottomCaption) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(captions.bottomCaption, node.colCenterX, subY);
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
        ctx.fillText(bioText, node.colCenterX, subY);
        subY += Math.round(bioFont * 1.28);
      }
      if (captions.spouseItems.length > 0) {
        const spouseFont = Math.max(
          ptToPx(6.5, pxPerMm),
          Math.round(node.fittedFont * 0.82),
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
          let drawX = Math.round(node.colCenterX - lineTotalW / 2);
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
        ctx.fillText(captions.continuationForward.label, node.colCenterX, subY);
        subY += Math.round(refFont * 1.2);
      }
      if (captions.continuationBack) {
        ctx.fillStyle = '#6b635b';
        ctx.font = `400 ${refFont}px ${font}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(captions.continuationBack.label, node.colCenterX, subY);
      }
    }
    ctx.textBaseline = 'alphabetic';
    return;
  }

  const isEulerGridInput = scene.chartGeometry === 'euler_grid';
  const badgeFont = ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.genBadge, pxPerMm);
  const plan = buildVerticalLineageTreeDrawPlan(
    {
      persons,
      variant: scene.variant,
      chartGeometry: scene.chartGeometry,
      showTierPlaques: scene.showTierPlaques,
      generations: scene.generations,
      crossPageBuses: scene.crossPageBuses,
      pageNumberStyle: layout.pageNumberStyle,
      showSpouse,
      lineColor: scene.lineColor,
      personPageRefMode: scene.personPageRefMode,
    },
    createPdfVerticalTreeMetrics({
      box,
      startY,
      pxPerMm,
      badgeFontPx: badgeFont,
      baseNameFontPx: ptToPx(PDF_TYPOGRAPHY_PT.diaoxian.nodeName, pxPerMm),
      refFontPx: isEulerGridInput
        ? ptToPx(7.5, pxPerMm)
        : ptToPx(6.8, pxPerMm),
      eulerTopNameFontPx: ptToPx(15.5, pxPerMm),
      eulerSubNameFontPx: ptToPx(11, pxPerMm),
    }),
  );

  const {
    isEulerGrid,
    showPlaques,
    variantSpec,
    canvas,
    tiers,
    nodes,
    connectors,
    crossPageBuses,
    prevPageContinuationLines,
  } = plan;
  const { tierH, dotRadius: dotR, refFont, strokeColor: lineStroke } = canvas;
  const chartFont = isEulerGrid
    ? getCanvasFontFamily(scene.typography.body.fontFamily)
    : font;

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
      Number.POSITIVE_INFINITY,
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

  if (showPlaques) {
    for (const tier of tiers) {
      const { x: badgeX, y: badgeY, w: badgeW, h: badgeH } = tier.badgeBox;
      const genText = tier.label;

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
          borderImage: plaqueBorderImage,
        });
        continue;
      }
      ctx.save();
      if (plan.variant === 'style_1') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
        ctx.strokeStyle = '#b91c1c';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(badgeX, badgeY, badgeW, badgeH);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(badgeX + 2.5, badgeY + 2.5, badgeW - 5, badgeH - 5);
        ctx.fillStyle = ink;
      } else if (variantSpec.isDetailed) {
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
    }
  }

  ctx.strokeStyle = lineStroke;
  ctx.lineWidth = 1.4;
  for (const conn of connectors) {
    ctx.save();
    ctx.strokeStyle = conn.isSecondary ? '#7a2e22' : lineStroke;
    ctx.lineWidth = 1.4;
    if (
      conn.isSecondary &&
      'setLineDash' in ctx &&
      typeof ctx.setLineDash === 'function'
    ) {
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
    ctx.save();
    ctx.strokeStyle = lineStroke;
    ctx.lineWidth = 1.4;
    if (bus.parentDrop) {
      ctx.beginPath();
      ctx.moveTo(bus.parentDrop.x, bus.parentDrop.y1);
      ctx.lineTo(bus.parentDrop.x, bus.parentDrop.y2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(bus.busStartX, bus.busY);
    ctx.lineTo(bus.busEndX, bus.busY);
    ctx.stroke();
    for (const drop of bus.childDrops) {
      ctx.save();
      ctx.strokeStyle = drop.isSecondary ? '#7a2e22' : lineStroke;
      if (
        drop.isSecondary &&
        'setLineDash' in ctx &&
        typeof ctx.setLineDash === 'function'
      ) {
        ctx.setLineDash([4, 3]);
      }
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y1);
      ctx.lineTo(drop.x, drop.y2);
      ctx.stroke();
      ctx.restore();
    }
    if (bus.edgeLabel) {
      ctx.fillStyle = '#7a2e22';
      ctx.font = `400 ${refFont}px ${chartFont}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(bus.edgeLabel, bus.edgeLabelX, bus.busY - 2);
    }
    ctx.restore();
  }

  for (const line of prevPageContinuationLines) {
    ctx.beginPath();
    ctx.moveTo(line.x, line.y1);
    ctx.lineTo(line.x, line.y2);
    ctx.stroke();
  }

  for (const node of nodes) {
    const { person: p, captions, isTopTierEuler } = node;
    const tierY = canvas.startY + node.tierIdx * tierH;

    if (isEulerGrid) {
      if (isTopTierEuler && captions.continuationBack) {
        const stepRef = refFont * 1.12;
        const backTokens = tokenizeVerticalRegisterText(
          captions.continuationBack.label,
        );
        const refStartY =
          node.dotCenterY - measureVerticalTokensHeight(backTokens, stepRef) - 2;
        drawVerticalBracketedRefPdf(
          captions.continuationBack.label,
          node.x,
          refStartY,
          stepRef,
          refFont,
          ink,
        );
      }
      if (!isTopTierEuler) {
        if (captions.isMissingPlaceholder) {
          ctx.save();
          ctx.fillStyle = '#faf8f5';
          ctx.strokeStyle = '#9c9288';
          ctx.lineWidth = 1;
          if ('setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
            ctx.setLineDash([2, 2]);
          }
          ctx.fillRect(
            node.x - dotR,
            node.dotCenterY - dotR,
            dotR * 2,
            dotR * 2,
          );
          ctx.strokeRect(
            node.x - dotR,
            node.dotCenterY - dotR,
            dotR * 2,
            dotR * 2,
          );
          ctx.restore();
        } else if (node.isFemale) {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = lineStroke;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(node.x, node.dotCenterY, dotR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = lineStroke;
          ctx.beginPath();
          ctx.arc(node.x, node.dotCenterY, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const nameStartY = isTopTierEuler
        ? node.dotCenterY + node.nameFont * 0.92
        : node.dotCenterY + dotR + node.nameFont + 2;
      ctx.fillStyle = captions.isMissingPlaceholder ? '#7c746a' : ink;
      ctx.font = `${captions.isMissingPlaceholder ? '400' : '700'} ${node.nameFont}px ${chartFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      const nameEndY = drawVerticalColumn(
        ctx,
        p.name,
        node.x,
        nameStartY,
        node.nameFont * 1.12,
        tierY + tierH - 12,
      );

      if (captions.spouseItems.length > 0) {
        const spouseFont = Math.max(
          ptToPx(6.5, pxPerMm),
          Math.round(node.nameFont * 0.72),
        );
        const colX = node.x - Math.round(node.nameFont * 0.85);
        const maxY = tierY + tierH - 10;
        const stepY = spouseFont * 1.12;
        const spouseSlice = captions.spouseItems.slice(0, 2);
        const totalChars = spouseSlice.reduce(
          (sum, sp) => sum + Array.from(sp.prefix).length + Array.from(sp.name).length,
          0,
        );
        const gapSpan = Math.max(0, spouseSlice.length - 1) * Math.round(spouseFont * 0.25);
        const spouseSpan = Math.max(0, totalChars - 1) * stepY + gapSpan;
        const husbandBottomBaselineY = Math.min(
          maxY,
          nameEndY - node.nameFont * 1.12,
        );
        let cy = husbandBottomBaselineY - spouseSpan;
        ctx.textAlign = 'center';
        for (const sp of spouseSlice) {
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

      const footTopY = nameEndY - node.nameFont * 0.75 + 3;
      if (captions.continuationForward) {
        drawVerticalBracketedRefPdf(
          captions.continuationForward.label,
          node.x,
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
        const iconStartX = node.x - totalW / 2;
        drawMicroBookIconPdf(iconStartX, footTopY + 1, iconW, iconH, '#3a332d');
        ctx.fillStyle = '#3a332d';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, iconStartX + iconW + gap, footTopY + 1 + iconH / 2);
        ctx.textBaseline = 'alphabetic';
      }
      continue;
    }

    if (captions.ancestorLabel) {
      const ancFont = Math.max(ptToPx(6.5, pxPerMm), refFont);
      ctx.fillStyle = '#3a332d';
      ctx.font = `400 ${ancFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(captions.ancestorLabel, node.x, node.dotCenterY - dotR - 2);
    } else if (captions.continuationBackMeta) {
      const tagY = node.dotCenterY - dotR - 2;
      ctx.fillStyle = '#3a332d';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(captions.continuationBackMeta.pageTag, node.x, tagY);
      if (captions.continuationBackMeta.fatherNote) {
        const stepRef = refFont * 1.1;
        const noteChars = Array.from(captions.continuationBackMeta.fatherNote);
        const noteTopY = tagY - refFont - noteChars.length * stepRef;
        drawVerticalColumn(
          ctx,
          captions.continuationBackMeta.fatherNote,
          node.x,
          noteTopY + refFont,
          stepRef,
          tagY - refFont + 2,
        );
      }
    } else if (captions.continuationBack) {
      const stepRef = refFont * 1.12;
      const backTokens = tokenizeVerticalRegisterText(
        captions.continuationBack.label,
      );
      const refTopY =
        node.dotCenterY -
        dotR -
        measureVerticalTokensHeight(backTokens, stepRef) -
        2;
      drawVerticalBracketedRefPdf(
        captions.continuationBack.label,
        node.x,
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
      ctx.fillText(
        captions.parentContinuationName,
        node.x,
        node.dotCenterY - dotR - 2,
      );
    } else if (captions.topCaption) {
      ctx.fillStyle = '#6b635b';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(captions.topCaption, node.x, node.dotCenterY - dotR - 2);
    }

    if (captions.isMissingPlaceholder) {
      ctx.save();
      ctx.fillStyle = '#faf8f5';
      ctx.strokeStyle = '#9c9288';
      ctx.lineWidth = 1;
      if ('setLineDash' in ctx && typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([2, 2]);
      }
      ctx.fillRect(
        node.x - dotR,
        node.dotCenterY - dotR,
        dotR * 2,
        dotR * 2,
      );
      ctx.strokeRect(
        node.x - dotR,
        node.dotCenterY - dotR,
        dotR * 2,
        dotR * 2,
      );
      ctx.restore();
    } else if (node.isFemale) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = lineStroke;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(node.x, node.dotCenterY, dotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = lineStroke;
      ctx.beginPath();
      ctx.arc(node.x, node.dotCenterY, dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    const nameTopY = node.dotCenterY + dotR + node.nameFont + 3;
    ctx.fillStyle = captions.isMissingPlaceholder ? '#7c746a' : ink;
    ctx.font = `${captions.isMissingPlaceholder ? '400' : '700'} ${node.nameFont}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const nameEndY = drawVerticalColumn(
      ctx,
      p.name.slice(0, 3),
      node.x,
      nameTopY,
      node.nameFont * 1.15,
      tierY + tierH - 12,
    );

    if (captions.besidePageRef) {
      const bFont = Math.max(ptToPx(6.5, pxPerMm), refFont);
      ctx.fillStyle = '#5c544d';
      ctx.font = `400 ${bFont}px ${font}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        captions.besidePageRef.label,
        node.x - Math.round(node.nameFont * 0.85),
        node.dotCenterY + dotR + bFont + 3,
        bFont * 1.12,
        tierY + tierH - 12,
      );
    }

    if (captions.inlineBriefBio) {
      const briefFont = Math.max(
        ptToPx(6, pxPerMm),
        Math.round(node.nameFont * 0.62),
      );
      ctx.fillStyle = '#5c544d';
      ctx.font = `400 ${briefFont}px ${font}`;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        captions.inlineBriefBio.slice(0, 18),
        node.x - Math.round(node.nameFont * 0.9),
        node.dotCenterY + dotR + briefFont + 4,
        briefFont * 1.12,
        tierY + tierH - 14,
      );
    }

    if (captions.spouseItems.length > 0) {
      const spouseFont = Math.max(
        ptToPx(6.5, pxPerMm),
        Math.round(node.nameFont * 0.78),
      );
      const colX = node.x + Math.round(node.nameFont * 0.85);
      const maxY = tierY + tierH - 10;
      const stepY = spouseFont * 1.12;
      const spouseSlice = captions.spouseItems.slice(0, 2);
      const totalChars = spouseSlice.reduce(
        (sum, sp) => sum + Array.from(sp.prefix).length + Array.from(sp.name).length,
        0,
      );
      const gapSpan = Math.max(0, spouseSlice.length - 1) * Math.round(spouseFont * 0.25);
      const spouseSpan = Math.max(0, totalChars - 1) * stepY + gapSpan;
      const husbandBottomBaselineY = Math.min(
        maxY,
        nameEndY - node.nameFont * 1.15,
      );
      let cy = husbandBottomBaselineY - spouseSpan;
      ctx.textAlign = 'center';
      for (const sp of spouseSlice) {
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

    let footY = node.bottomY - Math.round(refFont * 1.2);
    if (captions.kinshipNote) {
      ctx.fillStyle = '#7a2e22';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(captions.kinshipNote, node.x, footY);
      footY += Math.round(refFont * 1.18);
    }
    if (captions.bottomCaption) {
      ctx.fillStyle = '#6b635b';
      ctx.font = `400 ${refFont}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(captions.bottomCaption, node.x, footY);
      footY += Math.round(refFont * 1.18);
    }
    if (captions.continuationForward) {
      drawVerticalBracketedRefPdf(
        captions.continuationForward.label,
        node.x,
        footY,
        refFont * 1.12,
        refFont,
        '#7a2e22',
      );
    }
  }
  ctx.textBaseline = 'alphabetic';
}
