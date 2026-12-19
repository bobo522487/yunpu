import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { resolvePageChromeSpec } from './banxinChromeModel';
import type { BanxinSide } from './bookFlipReaderModel';
import {
  getBookFontStack as getCanvasFontFamily,
  ptToPx,
  type ContentBox,
} from './bookTypesettingEngine';
import {
  resolveClassicInnerInsetPx,
  resolveNoneBorderPadPx,
  resolvePageEdgeMarginsMm,
} from './bookTypesettingSpec';
import {
  drawFishtail,
  drawSingleVerticalColumnFit,
} from './pdfCanvasPrimitives';

function drawOuterFrame(
  ctx: CanvasRenderingContext2D,
  marginX: number,
  marginY: number,
  frameW: number,
  frameH: number,
  borderStyle: BookLayoutConfig['borderStyle'],
  ink: string,
): void {
  if (borderStyle === 'none') return;
  ctx.strokeStyle = ink;
  if (borderStyle === 'double') {
    ctx.lineWidth = 5;
    ctx.strokeRect(marginX, marginY, frameW, frameH);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(marginX + 9, marginY + 9, frameW - 18, frameH - 18);
  } else if (borderStyle === 'ornate') {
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
  } else {
    ctx.lineWidth = 2.5;
    ctx.strokeRect(marginX + 4, marginY + 4, frameW - 8, frameH - 8);
  }
}

/**
 * 绘制「古典一」上下鱼尾六角框（与 BanxinPageOverlay Style1BanxinRail / CompiledPageRenderer 1:1 对齐，ADR-0131）。
 * 黑鱼尾：实心墨底 + 内嵌白色六角鱼尾切口多边形；白鱼尾：白底上下墨线 + 细描边六角鱼尾框。
 */
function drawStyle1FishtailBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isWhiteFishtail: boolean,
  ink: string,
  paperBg: string,
): { textTop: number; textBottom: number } {
  const padX = Math.max(2, Math.round(w * 0.07));
  const padY = Math.max(6, Math.round(h * 0.09));
  const ix = x + padX;
  const iy = y + padY;
  const iw = Math.max(8, w - padX * 2);
  const ih = Math.max(16, h - padY * 2);
  const notchY = Math.round(ih * 0.1);

  const traceHexagon = () => {
    ctx.beginPath();
    ctx.moveTo(ix + iw / 2, iy);
    ctx.lineTo(ix + iw, iy + notchY);
    ctx.lineTo(ix + iw, iy + ih - notchY);
    ctx.lineTo(ix + iw / 2, iy + ih);
    ctx.lineTo(ix, iy + ih - notchY);
    ctx.lineTo(ix, iy + notchY);
    ctx.closePath();
  };

  if (isWhiteFishtail) {
    ctx.fillStyle = paperBg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.stroke();

    traceHexagon();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else {
    ctx.fillStyle = ink;
    ctx.fillRect(x, y, w, h);
    traceHexagon();
    ctx.fillStyle = paperBg;
    ctx.fill();
  }

  return {
    textTop: iy + notchY + 4,
    textBottom: iy + ih - notchY - 4,
  };
}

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
  const ink = '#111827';
  const muted = '#6b5c4d';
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
  const frameW = Math.max(40, w - marginLeft - marginRight);
  const frameH = Math.max(40, h - marginTop - marginBottom);

  if (chrome.variant === 'none') {
    if (layout.borderStyle !== 'none') {
      drawOuterFrame(
        ctx,
        marginLeft,
        marginTop,
        frameW,
        frameH,
        layout.borderStyle,
        ink,
      );
      const pad = resolveNoneBorderPadPx(pxPerMm);
      return {
        x: marginLeft + pad,
        y: marginTop + pad,
        w: Math.max(40, frameW - pad * 2),
        h: Math.max(40, frameH - pad * 2),
      };
    }
    return {
      x: marginLeft,
      y: marginTop,
      w: frameW,
      h: frameH,
    };
  }

  if (chrome.variant === 'borderless_header') {
    drawOuterFrame(
      ctx,
      marginLeft,
      marginTop,
      frameW,
      frameH,
      layout.borderStyle,
      '#2b2118',
    );
    const frameInset =
      layout.borderStyle !== 'none' ? Math.round(pxPerMm * 4.5) : 0;
    const headerFontPx = ptToPx(9.5, pxPerMm);
    const metaFontPx = ptToPx(8.8, pxPerMm);
    const leftX = marginLeft + frameInset;
    const rightX = w - marginRight - frameInset;
    const topY = marginTop + frameInset + Math.round(headerFontPx * 0.85);
    const botY = h - marginBottom - frameInset - Math.round(metaFontPx * 0.2);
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
    ctx.strokeStyle = '#b8b0a4';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(leftX, ruleY);
    ctx.lineTo(rightX, ruleY);
    ctx.stroke();

    const footerRuleY = botY - Math.round(metaFontPx * 1.15);
    ctx.strokeStyle = '#d6cfc7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(leftX, footerRuleY);
    ctx.lineTo(rightX, footerRuleY);
    ctx.stroke();

    ctx.fillStyle = muted;
    ctx.font = `400 ${metaFontPx}px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText(pageNoLabel, (leftX + rightX) / 2, botY);

    const contentTop = ruleY + Math.round(pxPerMm * 4.5);
    return {
      x: leftX,
      y: contentTop,
      w: Math.max(40, rightX - leftX),
      h: Math.max(40, footerRuleY - Math.round(pxPerMm * 3.5) - contentTop),
    };
  }

  const marginX = marginLeft;
  const marginY = marginTop;
  drawOuterFrame(ctx, marginX, marginY, frameW, frameH, layout.borderStyle, ink);

  const innerInset = resolveClassicInnerInsetPx(pxPerMm);
  const innerX = marginX + innerInset;
  const innerY = marginY + innerInset;
  const innerW = Math.max(20, frameW - innerInset * 2);
  const innerH = Math.max(20, frameH - innerInset * 2);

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

  // 古典三：上下方框书名/堂号 + 对向斜切实心黑栏版心（ADR-0132）
  if (chrome.banxinLayout === 'classical_3') {
    const titleMaxFont = Math.round(railW * 0.5);
    const titleChars =
      layout.showHeaderName !== false && headerName
        ? Array.from(headerName.trim()).length
        : 0;
    const topBoxH = Math.max(
      Math.round(innerH * 0.16),
      Math.min(
        Math.round(innerH * 0.34),
        Math.round(titleChars * titleMaxFont * 1.24) + 32,
      ),
    );
    const botBoxH = Math.round(innerH * 0.16);
    const slantH = Math.round(innerH * 0.055);
    const slantShortH = Math.round(slantH * 0.34);

    // 顶部白底黑框书名
    ctx.fillStyle = paperBg;
    ctx.fillRect(railX + 1, innerY, railW - 2, topBoxH);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(railX, innerY + topBoxH);
    ctx.lineTo(railX + railW, innerY + topBoxH);
    ctx.stroke();

    if (layout.showHeaderName !== false && headerName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        headerName,
        railCenterX,
        innerY + 14,
        innerY + topBoxH - 14,
        titleMaxFont,
        '700',
        banxinSongFont,
        1.22,
        'center',
      );
    }

    // 上方斜切实心黑栏（靠近正文的内侧更长，外侧更短）
    const upperSlantTopY = innerY + topBoxH;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(railX, upperSlantTopY);
    ctx.lineTo(railX + railW, upperSlantTopY);
    if (railOnLeft) {
      ctx.lineTo(railX + railW, upperSlantTopY + slantH);
      ctx.lineTo(railX, upperSlantTopY + slantShortH);
    } else {
      ctx.lineTo(railX + railW, upperSlantTopY + slantShortH);
      ctx.lineTo(railX, upperSlantTopY + slantH);
    }
    ctx.closePath();
    ctx.fill();

    // 底部白底黑框堂号
    const botBoxTopY = innerY + innerH - botBoxH;
    ctx.fillStyle = paperBg;
    ctx.fillRect(railX + 1, botBoxTopY, railW - 2, botBoxH);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(railX, botBoxTopY);
    ctx.lineTo(railX + railW, botBoxTopY);
    ctx.stroke();

    if (layout.showHallName !== false && hallName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        hallName,
        railCenterX,
        botBoxTopY + 14,
        innerY + innerH - 14,
        titleMaxFont,
        '700',
        banxinSongFont,
        1.24,
        'center',
      );
    }

    // 下方对向斜切实心黑栏
    const lowerSlantBotY = botBoxTopY;
    ctx.fillStyle = ink;
    ctx.beginPath();
    if (railOnLeft) {
      ctx.moveTo(railX, lowerSlantBotY - slantShortH);
      ctx.lineTo(railX + railW, lowerSlantBotY - slantH);
    } else {
      ctx.moveTo(railX, lowerSlantBotY - slantH);
      ctx.lineTo(railX + railW, lowerSlantBotY - slantShortH);
    }
    ctx.lineTo(railX + railW, lowerSlantBotY);
    ctx.lineTo(railX, lowerSlantBotY);
    ctx.closePath();
    ctx.fill();

    // 中段留白：上排卷次/篇名，下排页码
    const midMaxFont = Math.round(railW * 0.34);
    const midTop = upperSlantTopY + slantH + 14;
    const midBot = lowerSlantBotY - slantH - 12;
    const pageCodeBoxH = Math.min(
      Math.round(midMaxFont * 5.2),
      Math.round((midBot - midTop) * 0.32),
    );
    const textBot = midBot - pageCodeBoxH - 8;
    let bodyTopY = midTop;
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
        '400',
        banxinSongFont,
        1.22,
        'top',
      );
      bodyTopY = midTop + volBoxH + Math.round(midMaxFont * 0.4);
    }
    if (chrome.middleBodyText && bodyTopY < textBot - midMaxFont) {
      drawSingleVerticalColumnFit(
        ctx,
        chrome.middleBodyText,
        railCenterX,
        bodyTopY,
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
      chrome.pageCode,
      railCenterX,
      midBot - pageCodeBoxH,
      midBot,
      midMaxFont,
      '400',
      banxinSongFont,
      1.18,
      'bottom',
    );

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

  const isDoubleBlackFishtail =
    chrome.banxinLayout === 'double_black_fishtail';
  const headerTargetFont = Math.round(railW * 0.44);
  const headerCharCount =
    layout.showHeaderName !== false && headerName
      ? Array.from(headerName.trim()).length
      : 0;

  if (isDoubleBlackFishtail) {
    // 古典二：上下对向双黑鱼尾完整外版心
    const minUpperFishY = innerY + Math.round(innerH * 0.21);
    const maxUpperFishY = innerY + Math.round(innerH * 0.4);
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

    ctx.fillStyle = ink;
    ctx.fillRect(railX + fishPad, upperFishY - 6, railW - fishPad * 2, 3);
    drawFishtail(
      ctx,
      railX + fishPad,
      upperFishY,
      railW - fishPad * 2,
      fishH,
      'down',
      true,
      ink,
      paperBg,
    );

    drawFishtail(
      ctx,
      railX + fishPad,
      lowerFishY,
      railW - fishPad * 2,
      fishH,
      'up',
      true,
      ink,
      paperBg,
    );
    ctx.fillStyle = ink;
    ctx.fillRect(
      railX + fishPad,
      lowerFishY + fishH + 3,
      railW - fishPad * 2,
      3,
    );

    const midMaxFont = Math.round(railW * 0.36);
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
      bodyTop = midTop + volBoxH + Math.round(midMaxFont * 0.4);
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
        1.22,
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
      1.18,
      'bottom',
    );

    if (layout.showHallName !== false && hallName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        hallName,
        railCenterX,
        lowerFishY + fishH + 14,
        innerY + innerH - 12,
        midMaxFont,
        '700',
        banxinSongFont,
        1.24,
        'center',
      );
    }
  } else {
    // 古典一：上下鱼尾六角框完整外版心（支持黑鱼尾 / 白鱼尾，与谱文编辑器 & 预览 1:1 对齐，ADR-0131）
    const minUpperBoxH = Math.round(innerH * 0.22);
    const maxUpperBoxH = Math.round(innerH * 0.36);
    const neededHeaderBoxH =
      headerCharCount > 0
        ? Math.round(headerCharCount * headerTargetFont * 1.24) +
          Math.round(innerH * 0.08)
        : minUpperBoxH;
    const upperBoxH = Math.max(
      minUpperBoxH,
      Math.min(maxUpperBoxH, neededHeaderBoxH),
    );
    const lowerBoxH = Math.round(innerH * 0.19);
    const lowerBoxY = innerY + innerH - lowerBoxH;

    const topTextZone = drawStyle1FishtailBox(
      ctx,
      railX,
      innerY,
      railW,
      upperBoxH,
      chrome.isWhiteFishtail,
      ink,
      paperBg,
    );
    if (layout.showHeaderName !== false && headerName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        headerName,
        railCenterX,
        topTextZone.textTop,
        topTextZone.textBottom,
        headerTargetFont,
        '700',
        banxinSongFont,
        1.2,
        'center',
      );
    }

    const midMaxFont = Math.round(railW * 0.36);
    const midTop = innerY + upperBoxH + 14;
    const midBot = lowerBoxY - 12;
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
      bodyTop = midTop + volBoxH + Math.round(midMaxFont * 0.4);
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
        1.22,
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
      1.18,
      'bottom',
    );

    const botTextZone = drawStyle1FishtailBox(
      ctx,
      railX,
      lowerBoxY,
      railW,
      lowerBoxH,
      chrome.isWhiteFishtail,
      ink,
      paperBg,
    );
    if (layout.showHallName !== false && hallName) {
      ctx.fillStyle = ink;
      drawSingleVerticalColumnFit(
        ctx,
        hallName,
        railCenterX,
        botTextZone.textTop,
        botTextZone.textBottom,
        midMaxFont,
        '700',
        banxinSongFont,
        1.22,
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
