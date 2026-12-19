import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { resolvePageChromeSpec } from './banxinChromeModel';
import type { BanxinSide } from './bookFlipReaderModel';
import {
  formatCompactPageNo,
  getBookFontStack as getCanvasFontFamily,
  ptToPx,
  type ContentBox,
} from './bookTypesettingEngine';
import { resolvePageEdgeMarginsMm } from './bookTypesettingSpec';
import {
  drawFishtail,
  drawSingleVerticalColumnFit,
} from './pdfCanvasPrimitives';

/** Canvas PDF 版心与无框页眉外框绘制器（消费 `banxinChromeModel.resolvePageChromeSpec`）。 */
export function drawPageChrome(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  layout: BookLayoutConfig,
  resolvedHall: string,
  paperBg: string,
  pxPerMm: number,
  banxinSide?: BanxinSide,
): ContentBox {
  const font = getCanvasFontFamily(layout.fontFamily);
  const ink = '#1c1815';
  const muted = '#5c544d';
  const chrome = resolvePageChromeSpec({
    page,
    book,
    layout,
    resolvedHall,
    banxinSide,
  });
  const headerName = chrome.headerNameText;
  const hallName = chrome.hallNameText;
  const pageNoLabel = chrome.pageNumberLabel;

  ctx.fillStyle = paperBg;
  ctx.fillRect(0, 0, w, h);

  const banxinSongFont = getCanvasFontFamily('song');
  const edgeMm = resolvePageEdgeMarginsMm(layout, banxinSide);
  const marginLeft = Math.round(edgeMm.leftMm * pxPerMm);
  const marginRight = Math.round(edgeMm.rightMm * pxPerMm);
  const marginTop = Math.round(edgeMm.topMm * pxPerMm);
  const marginBottom = Math.round(edgeMm.bottomMm * pxPerMm);

  if (chrome.variant === 'borderless_header') {
    const leftX = marginLeft;
    const rightX = w - marginRight;
    const topY = marginTop;
    const botY = h - marginBottom;
    const headerFontPx = ptToPx(9.5, pxPerMm);
    const metaFontPx = ptToPx(8.8, pxPerMm);
    const navText = chrome.middleCombinedText;

    ctx.fillStyle = ink;
    ctx.font = `700 ${headerFontPx}px ${banxinSongFont}`;
    ctx.textAlign = 'left';
    const leftParts: string[] = [];
    if (layout.showHeaderName !== false && headerName) {
      leftParts.push(headerName);
    }
    if (layout.showHallName !== false && hallName) leftParts.push(hallName);
    if (leftParts.length > 0) {
      ctx.fillText(leftParts.join(' · '), leftX, topY);
    }

    if (navText) {
      ctx.fillStyle = muted;
      ctx.font = `400 ${metaFontPx}px ${banxinSongFont}`;
      ctx.textAlign = 'right';
      ctx.fillText(navText, rightX, topY);
    }

    const ruleY = topY + Math.round(headerFontPx * 0.65);
    ctx.strokeStyle = '#8b1e1e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(leftX, ruleY);
    ctx.lineTo(rightX, ruleY);
    ctx.stroke();

    const footerRuleY = botY - Math.round(metaFontPx * 1.15);
    ctx.strokeStyle = '#d6cfc7';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(leftX, footerRuleY);
    ctx.lineTo(rightX, footerRuleY);
    ctx.stroke();

    ctx.fillStyle = muted;
    ctx.font = `400 ${metaFontPx}px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      layout.pageNumberStyle === 'chinese' ? pageNoLabel : `第 ${pageNoLabel} 页`,
      (leftX + rightX) / 2,
      botY + 4,
    );

    const contentTop = ruleY + Math.round(pxPerMm * 5);
    return {
      x: leftX,
      y: contentTop,
      w: Math.max(40, rightX - leftX),
      h: Math.max(40, footerRuleY - Math.round(pxPerMm * 4) - contentTop),
    };
  }

  const marginX = marginLeft;
  const marginY = marginTop;
  const frameW = Math.max(40, w - marginLeft - marginRight);
  const frameH = Math.max(40, h - marginTop - marginBottom);

  ctx.strokeStyle = ink;
  if (layout.borderStyle === 'double') {
    ctx.lineWidth = 5;
    ctx.strokeRect(marginX, marginY, frameW, frameH);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(marginX + 9, marginY + 9, frameW - 18, frameH - 18);
  } else if (layout.borderStyle === 'ornate') {
    ctx.strokeStyle = '#7c2d23';
    ctx.lineWidth = 4;
    ctx.strokeRect(marginX, marginY, frameW, frameH);
    ctx.strokeStyle = '#b97a6b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(marginX + 8, marginY + 8, frameW - 16, frameH - 16);
    const corner = Math.round(Math.min(frameW, frameH) * 0.035);
    ctx.strokeStyle = '#7c2d23';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(marginX, marginY + corner);
    ctx.lineTo(marginX + corner, marginY + corner);
    ctx.lineTo(marginX + corner, marginY);
    ctx.moveTo(marginX + frameW, marginY + corner);
    ctx.lineTo(marginX + frameW - corner, marginY + corner);
    ctx.lineTo(marginX + frameW - corner, marginY);
    ctx.moveTo(marginX, marginY + frameH - corner);
    ctx.lineTo(marginX + corner, marginY + frameH - corner);
    ctx.lineTo(marginX + corner, marginY + frameH);
    ctx.moveTo(marginX + frameW, marginY + frameH - corner);
    ctx.lineTo(marginX + frameW - corner, marginY + frameH - corner);
    ctx.lineTo(marginX + frameW - corner, marginY + frameH);
    ctx.stroke();
    ctx.strokeStyle = ink;
  } else if (layout.borderStyle !== 'none') {
    ctx.lineWidth = 2.5;
    ctx.strokeRect(marginX + 4, marginY + 4, frameW - 8, frameH - 8);
  }

  const innerX = marginX + 10;
  const innerY = marginY + 10;
  const innerW = frameW - 20;
  const innerH = frameH - 20;

  const railW = chrome.isSplitTongzi
    ? Math.round(w * 0.044)
    : Math.round(w * 0.064);
  const railOnLeft = chrome.railOnLeft;
  const railX = railOnLeft ? innerX : innerX + innerW - railW;
  const railCenterX = railX + railW / 2;

  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  const dividerX = railOnLeft ? railX + railW : railX;
  ctx.moveTo(dividerX, innerY);
  ctx.lineTo(dividerX, innerY + innerH);
  ctx.stroke();

  // 筒子页 / 筒子页-居中：以折边为轴半裁超大书名、双黑鱼尾与堂号（ADR-0126）
  if (chrome.isSplitTongzi) {
    const foldX = railOnLeft ? railX : railX + railW;
    const upperFishY = innerY + Math.round(innerH * 0.28);
    const lowerFishY = innerY + Math.round(innerH * 0.74);
    const fishH = Math.round(innerH * 0.032);
    const fullFishW = Math.round(railW * 1.85);

    ctx.save();
    ctx.beginPath();
    ctx.rect(railX, innerY, railW, innerH);
    ctx.clip();

    if (layout.showHeaderName !== false && headerName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        headerName,
        foldX,
        innerY + 12,
        upperFishY - 14,
        Math.round(railW * 1.12),
        '700',
        banxinSongFont,
        1.18,
        'center',
      );
    }

    // 上黑口横杠 + 下向实心黑鱼尾
    ctx.fillStyle = ink;
    ctx.fillRect(foldX - fullFishW / 2, upperFishY - 6, fullFishW, 3);
    drawFishtail(
      ctx,
      foldX - fullFishW / 2,
      upperFishY,
      fullFishW,
      fishH,
      'down',
      true,
      ink,
      paperBg,
    );

    // 上向实心黑鱼尾 + 下黑口横杠
    drawFishtail(
      ctx,
      foldX - fullFishW / 2,
      lowerFishY,
      fullFishW,
      fishH,
      'up',
      true,
      ink,
      paperBg,
    );
    ctx.fillStyle = ink;
    ctx.fillRect(foldX - fullFishW / 2, lowerFishY + fishH + 3, fullFishW, 3);

    // 中段可读篇名与页码（落在可见半栏中央）
    const midMaxFont = Math.round(railW * 0.44);
    const midTop = upperFishY + fishH + 14;
    const midBot = lowerFishY - 10;
    const pageCodeBoxH = Math.min(
      Math.round(midMaxFont * 4.8),
      Math.round((midBot - midTop) * 0.3),
    );
    const textBot = midBot - pageCodeBoxH - 8;
    let bodyTop = midTop;
    ctx.fillStyle = ink;
    if (chrome.middleVolumeNo) {
      const volChars = Array.from(chrome.middleVolumeNo).length;
      const volBoxH = Math.min(
        Math.round((textBot - midTop) * 0.34),
        Math.round(volChars * midMaxFont * 1.2) + 4,
      );
      drawSingleVerticalColumnFit(
        ctx,
        chrome.middleVolumeNo,
        railCenterX,
        midTop,
        midTop + volBoxH,
        midMaxFont,
        '700',
        banxinSongFont,
        1.2,
        'top',
      );
      bodyTop = midTop + volBoxH + Math.round(midMaxFont * 0.35);
    }
    if (chrome.middleBodyText && bodyTop < textBot - midMaxFont) {
      drawSingleVerticalColumnFit(
        ctx,
        chrome.middleBodyText,
        railCenterX,
        bodyTop,
        textBot,
        midMaxFont,
        '400',
        banxinSongFont,
        1.2,
        'top',
      );
    }
    drawSingleVerticalColumnFit(
      ctx,
      chrome.pageCode,
      railCenterX,
      midBot - pageCodeBoxH,
      midBot,
      midMaxFont,
      '400',
      banxinSongFont,
      1.16,
      'bottom',
    );

    if (layout.showHallName !== false && hallName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        hallName,
        foldX,
        lowerFishY + fishH + 14,
        innerY + innerH - 12,
        Math.round(railW * 0.96),
        '700',
        banxinSongFont,
        1.2,
        'center',
      );
    }

    ctx.restore();

    const contentPad = Math.round(w * 0.022);
    const contentX = railOnLeft
      ? railX + railW + contentPad
      : innerX + contentPad;
    const contentW = innerW - railW - contentPad * 2;
    return {
      x: contentX,
      y: innerY + contentPad,
      w: contentW,
      h: innerH - contentPad * 2,
    };
  }

  const filledFishtail = !chrome.isWhiteFishtail;
  const headerTargetFont = Math.round(railW * 0.48);
  const headerCharCount =
    layout.showHeaderName !== false && headerName
      ? Array.from(headerName.trim()).length
      : 0;
  const minUpperFishY = innerY + Math.round(innerH * 0.21);
  const maxUpperFishY = innerY + Math.round(innerH * 0.42);
  const neededHeaderSpan =
    headerCharCount > 0
      ? Math.round(headerCharCount * headerTargetFont * 1.24) + 28
      : 0;
  const upperFishY = Math.max(
    minUpperFishY,
    Math.min(maxUpperFishY, innerY + neededHeaderSpan),
  );
  const lowerFishY = innerY + Math.round(innerH * 0.74);
  const fishH = Math.round(innerH * 0.032);
  const fishPad = 6;

  if (layout.showHeaderName !== false && headerName) {
    ctx.fillStyle = ink;
    drawSingleVerticalColumnFit(
      ctx,
      headerName,
      railCenterX,
      innerY + 12,
      upperFishY - 10,
      headerTargetFont,
      '700',
      banxinSongFont,
      1.22,
      'center',
    );
  }

  const isModernBook = chrome.isModernBook;
  const isDoubleBlackFishtail =
    chrome.banxinLayout === 'double_black_fishtail';

  if (isDoubleBlackFishtail) {
    ctx.fillStyle = ink;
    ctx.fillRect(railX + fishPad, upperFishY - 6, railW - fishPad * 2, 3);
  }

  drawFishtail(
    ctx,
    railX + fishPad,
    upperFishY,
    railW - fishPad * 2,
    fishH,
    'down',
    filledFishtail,
    ink,
    paperBg,
  );

  if (isModernBook && !isDoubleBlackFishtail) {
    const barH = Math.round(innerH * 0.024);
    const barY = innerY + Math.round(innerH * 0.77);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(railX, barY - 4);
    ctx.lineTo(railX + railW, barY - 4);
    ctx.stroke();
    if (filledFishtail) {
      ctx.fillStyle = ink;
      ctx.fillRect(railX, barY, railW, barH);
    } else {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(railX + 2, barY, railW - 4, barH);
    }

    const midMaxFont = Math.round(railW * 0.34);
    const midTop = upperFishY + fishH + 16;
    const midBot = barY - 14;
    let bodyTopY = midTop;
    if (chrome.middleVolumeNo) {
      const volChars = Array.from(chrome.middleVolumeNo).length;
      const volBoxH = Math.min(
        Math.round((midBot - midTop) * 0.32),
        Math.round(volChars * midMaxFont * 1.24) + 4,
      );
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        chrome.middleVolumeNo,
        railCenterX,
        midTop,
        midTop + volBoxH,
        midMaxFont,
        '700',
        banxinSongFont,
        1.22,
        'top',
      );
      bodyTopY = midTop + volBoxH + Math.round(midMaxFont * 0.45);
    }
    if (chrome.middleBodyText && bodyTopY < midBot - midMaxFont) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        chrome.middleBodyText,
        railCenterX,
        bodyTopY,
        midBot,
        midMaxFont,
        '400',
        banxinSongFont,
        1.22,
        'top',
      );
    }

    const footPageFont = Math.max(12, Math.round(railW * 0.3));
    const footPageY = innerY + innerH - Math.round(footPageFont * 0.85);
    if (layout.showHallName !== false && hallName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        hallName,
        railCenterX,
        barY + barH + 12,
        footPageY - footPageFont - 8,
        midMaxFont,
        '400',
        banxinSongFont,
        1.24,
        'center',
      );
    }
    ctx.fillStyle = ink;
    ctx.font = `400 ${footPageFont}px ${banxinSongFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      formatCompactPageNo(page.pageNo, layout.pageNumberStyle),
      railCenterX,
      footPageY,
    );
  } else {
    drawFishtail(
      ctx,
      railX + fishPad,
      lowerFishY,
      railW - fishPad * 2,
      fishH,
      'up',
      filledFishtail,
      ink,
      paperBg,
    );
    if (isDoubleBlackFishtail) {
      ctx.fillStyle = ink;
      ctx.fillRect(
        railX + fishPad,
        lowerFishY + fishH + 3,
        railW - fishPad * 2,
        3,
      );
    }

    const midMaxFont = Math.round(railW * 0.34);
    const midTop = upperFishY + fishH + 12;
    const midBot = lowerFishY - 10;
    const pageCodeBoxH = Math.min(
      Math.round(midMaxFont * 5.2),
      Math.round((midBot - midTop) * 0.32),
    );
    const textBot = midBot - pageCodeBoxH - 8;
    let classicalBodyTop = midTop;
    ctx.fillStyle = ink;
    if (chrome.middleVolumeNo) {
      const volChars = Array.from(chrome.middleVolumeNo).length;
      const volBoxH = Math.min(
        Math.round((textBot - midTop) * 0.34),
        Math.round(volChars * midMaxFont * 1.24) + 4,
      );
      drawSingleVerticalColumnFit(
        ctx,
        chrome.middleVolumeNo,
        railCenterX,
        midTop,
        midTop + volBoxH,
        midMaxFont,
        '700',
        banxinSongFont,
        1.22,
        'top',
      );
      classicalBodyTop = midTop + volBoxH + Math.round(midMaxFont * 0.4);
    }
    if (chrome.middleBodyText && classicalBodyTop < textBot - midMaxFont) {
      drawSingleVerticalColumnFit(
        ctx,
        chrome.middleBodyText,
        railCenterX,
        classicalBodyTop,
        textBot,
        midMaxFont,
        '400',
        banxinSongFont,
        1.22,
        'top',
      );
    }
    drawSingleVerticalColumnFit(
      ctx,
      pageNoLabel,
      railCenterX,
      midBot - pageCodeBoxH,
      midBot,
      midMaxFont,
      '400',
      font,
      1.18,
      'bottom',
    );

    if (layout.showHallName !== false && hallName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        hallName,
        railCenterX,
        lowerFishY + fishH + 12,
        innerY + innerH - 12,
        midMaxFont,
        '400',
        font,
        1.24,
        'center',
      );
    }
  }

  const contentPad = Math.round(w * 0.022);
  const contentX = railOnLeft ? railX + railW + contentPad : innerX + contentPad;
  const contentW = innerW - railW - contentPad * 2;
  return {
    x: contentX,
    y: innerY + contentPad,
    w: contentW,
    h: innerH - contentPad * 2,
  };
}
