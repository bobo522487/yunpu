import type { WebBookDrawContext } from './recordingDrawContext';
import {
  computeClassicalCoverSceneGeometry,
  type CoverScene,
  type FrontMatterBackground,
} from './frontMatterScene';
import {
  buildFieldCanvasFont,
  drawImageCover,
  drawSpacedHorizontalText,
  drawVerticalColumn,
  loadImage,
} from './pdfCanvasPrimitives';

import type { CoverPatternId } from './bookCover';

export type FrontMatterImageLoader = (
  url: string,
) => Promise<HTMLImageElement | null>;

export async function drawFrontMatterBackground(
  ctx: WebBookDrawContext,
  w: number,
  h: number,
  background: FrontMatterBackground,
  scale: number,
  imageLoader: FrontMatterImageLoader = loadImage,
): Promise<{ hasImage: boolean; isCustomImage: boolean }> {
  if (background.kind === 'custom_image' || background.kind === 'template_image') {
    ctx.fillStyle = background.fallbackColor;
    ctx.fillRect(0, 0, w, h);
    const img = await imageLoader(background.url);
    if (img) {
      drawImageCover(ctx, img, 0, 0, w, h);
      return {
        hasImage: true,
        isCustomImage: background.kind === 'custom_image',
      };
    }
    return { hasImage: false, isCustomImage: false };
  }

  ctx.fillStyle = background.color;
  ctx.fillRect(0, 0, w, h);
  if (background.kind === 'cloth') {
    drawCoverPatternOverlay(
      ctx,
      w,
      h,
      background.pattern,
      background.patternInk,
      scale,
    );
  }
  return { hasImage: false, isCustomImage: false };
}

export function drawCoverPatternOverlay(
  ctx: WebBookDrawContext,
  w: number,
  h: number,
  pattern: CoverPatternId | undefined,
  inkHex: string,
  scale: number,
): void {
  if (!pattern || pattern === 'none') return;
  ctx.save();
  ctx.strokeStyle = inkHex;
  ctx.globalAlpha = pattern === 'pattern_1' ? 0.085 : 0.095;
  ctx.lineWidth = Math.max(0.8, 1 * scale);
  const step = Math.round((pattern === 'pattern_1' ? 48 : 40) * scale);
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (pattern === 'pattern_1') {
        const p1 = step * 0.08;
        const p2 = step * 0.21;
        const p3 = step * 0.34;
        ctx.strokeRect(x + p1, y + p1, step - p1 * 2, step - p1 * 2);
        ctx.strokeRect(x + p2, y + p2, step - p2 * 2, step - p2 * 2);
        ctx.strokeRect(x + p3, y + p3, step - p3 * 2, step - p3 * 2);
      } else if (pattern === 'pattern_2') {
        ctx.beginPath();
        ctx.moveTo(x + step / 2, y);
        ctx.lineTo(x + step, y + step / 2);
        ctx.lineTo(x + step / 2, y + step);
        ctx.lineTo(x, y + step / 2);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + step / 2, y + step / 2, step * 0.08, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pattern === 'pattern_3') {
        // 云纹：波曲祥云
        ctx.beginPath();
        ctx.moveTo(x, y + step * 0.6);
        ctx.bezierCurveTo(
          x + step * 0.25,
          y + step * 0.25,
          x + step * 0.5,
          y + step * 0.25,
          x + step * 0.75,
          y + step * 0.6,
        );
        ctx.quadraticCurveTo(x + step * 0.9, y + step * 0.78, x + step, y + step * 0.55);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + step * 0.38, y + step * 0.38, step * 0.11, Math.PI, Math.PI * 2);
        ctx.stroke();
      } else {
        // 龟背：六边龟甲锦
        ctx.beginPath();
        ctx.moveTo(x + step * 0.25, y);
        ctx.lineTo(x + step * 0.75, y);
        ctx.lineTo(x + step, y + step * 0.5);
        ctx.lineTo(x + step * 0.75, y + step);
        ctx.lineTo(x + step * 0.25, y + step);
        ctx.lineTo(x, y + step * 0.5);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function drawSquareSeal(
  ctx: WebBookDrawContext,
  sealText: string,
  sealX: number,
  sealY: number,
  sealSize: number,
  sealBg: string,
): void {
  const sealFont = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';
  ctx.fillStyle = sealBg;
  ctx.fillRect(sealX, sealY, sealSize, sealSize);
  ctx.fillStyle = '#fff8f0';
  const sealCharFont = Math.round(sealSize * 0.4);
  ctx.font = `700 ${sealCharFont}px ${sealFont}`;
  ctx.textAlign = 'center';
  const sChars = Array.from(sealText).slice(0, 4);
  if (sChars.length >= 2) {
    ctx.fillText(sChars[0], sealX + sealSize * 0.72, sealY + sealSize * 0.44);
    ctx.fillText(sChars[1], sealX + sealSize * 0.72, sealY + sealSize * 0.84);
    if (sChars[2]) {
      ctx.fillText(sChars[2], sealX + sealSize * 0.28, sealY + sealSize * 0.44);
    }
    if (sChars[3]) {
      ctx.fillText(sChars[3], sealX + sealSize * 0.28, sealY + sealSize * 0.84);
    }
  }
}

export async function drawCoverScene(
  ctx: WebBookDrawContext,
  w: number,
  h: number,
  scene: CoverScene,
  mode: 'proof' | 'print' = 'proof',
  imageLoader: FrontMatterImageLoader = loadImage,
): Promise<void> {
  const {
    coverStyle,
    palette,
    modernPalette,
    background,
    isThreadBound,
    isThreadBinding,
    spineSide,
    junwang,
    fallbackEyebrow,
    eyebrowText: sceneEyebrowText,
    title,
    subtitle,
    volumeNo,
    sealText,
    fieldStyles,
  } = scene;
  const scale = w / 560;
  const sealFont = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';

  if (isThreadBound) {
    const { isCustomImage } = await drawFrontMatterBackground(
      ctx,
      w,
      h,
      background,
      scale,
      imageLoader,
    );

    if (mode !== 'print' && !isCustomImage) {
      const grad = ctx.createRadialGradient(
        w * 0.68,
        h * 0.36,
        0,
        w * 0.68,
        h * 0.36,
        Math.max(w, h) * 0.78,
      );
      grad.addColorStop(0, 'rgba(255,255,255,0.045)');
      grad.addColorStop(1, 'rgba(0,0,0,0.14)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    const coverScene = computeClassicalCoverSceneGeometry(w, h, spineSide);
    const coverSpineOnRight = spineSide === 'right';
    if (isThreadBinding) {
      const stitchX = coverScene.stitchLineX;
      const edgeX = coverSpineOnRight ? w : 0;
      ctx.strokeStyle = palette.threadColor;
      ctx.lineWidth = Math.max(1.8, 1.5 * scale);
      ctx.beginPath();
      ctx.moveTo(stitchX, 0);
      ctx.lineTo(stitchX, h);
      ctx.stroke();

      for (const hy of coverScene.stitchHoleYs) {
        ctx.beginPath();
        ctx.moveTo(edgeX, hy);
        ctx.lineTo(stitchX, hy);
        ctx.stroke();
        ctx.fillStyle = palette.threadColor;
        ctx.beginPath();
        ctx.arc(stitchX, hy, Math.max(3, 2.5 * scale), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const creaseX = Math.round(w * (coverSpineOnRight ? 0.96 : 0.04));
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = Math.max(1, 1 * scale);
      ctx.beginPath();
      ctx.moveTo(creaseX, 0);
      ctx.lineTo(creaseX, h);
      ctx.stroke();
    }

    const { x: slipX, y: slipY, w: slipW, h: slipH } = coverScene.titleSlipRect;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 18 * scale;
    ctx.shadowOffsetY = 6 * scale;
    ctx.fillStyle = palette.slipBg;
    ctx.fillRect(slipX, slipY, slipW, slipH);
    ctx.restore();

    const padOuter = Math.round(7 * scale);
    const padInner = Math.round(12 * scale);
    ctx.strokeStyle = palette.slipBorder;
    ctx.lineWidth = Math.max(2, 2 * scale);
    ctx.strokeRect(
      slipX + padOuter,
      slipY + padOuter,
      slipW - padOuter * 2,
      slipH - padOuter * 2,
    );
    ctx.lineWidth = Math.max(1, 1 * scale);
    ctx.strokeRect(
      slipX + padInner,
      slipY + padInner,
      slipW - padInner * 2,
      slipH - padInner * 2,
    );

    const innerTop = slipY + padInner + Math.round(14 * scale);
    const innerBot = slipY + slipH - padInner - Math.round(14 * scale);
    const innerH = innerBot - innerTop;

    if (title) {
      const titleChars = Array.from(title);
      const maxFitSize = Math.floor(
        (innerH - 16 * scale) / Math.max(4, titleChars.length) / 1.12,
      );
      const titleTypo = buildFieldCanvasFont(
        'cover.title',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: maxFitSize },
      );
      const stepY =
        titleTypo.fontSize + Math.max(2 * scale, titleTypo.letterSpacing);
      const totalH = titleChars.length * stepY;
      ctx.fillStyle = palette.slipText;
      ctx.font = titleTypo.fontCss;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      drawVerticalColumn(
        ctx,
        title,
        slipX + slipW / 2,
        innerTop + (innerH - totalH) / 2 + titleTypo.fontSize * 0.88,
        stepY,
        innerBot,
      );
    }

    const rightColX = slipX + slipW - padInner - Math.round(16 * scale);
    const eyebrowText = sceneEyebrowText || fallbackEyebrow;
    if (eyebrowText) {
      const eyebrowTypo = buildFieldCanvasFont(
        junwang ? 'cover.junwang' : 'cover.hall',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.14) },
      );
      ctx.fillStyle = palette.slipText;
      ctx.font = eyebrowTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        eyebrowText,
        rightColX,
        innerTop + eyebrowTypo.fontSize,
        eyebrowTypo.fontSize +
          Math.max(1.5 * scale, eyebrowTypo.letterSpacing),
        innerTop + innerH * 0.65,
      );
    }
    if (volumeNo) {
      const volTypo = buildFieldCanvasFont(
        'cover.volume',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.14) },
      );
      const volStep =
        volTypo.fontSize + Math.max(1.5 * scale, volTypo.letterSpacing);
      const volH = Array.from(volumeNo).length * volStep;
      ctx.fillStyle = palette.slipText;
      ctx.font = volTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        volumeNo,
        rightColX,
        innerBot - volH + volTypo.fontSize * 0.88,
        volStep,
        innerBot + 4,
      );
    }

    const leftColX = slipX + padInner + Math.round(16 * scale);
    const sealSize = Math.round(Math.min(slipW * 0.16, 24 * scale));
    if (subtitle) {
      const subTypo = buildFieldCanvasFont(
        'cover.subtitle',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.13) },
      );
      const subStep =
        subTypo.fontSize + Math.max(1.5 * scale, subTypo.letterSpacing);
      const subMaxY = innerBot - sealSize - 16 * scale;
      const subTotalH = Array.from(subtitle).length * subStep;
      ctx.fillStyle = palette.slipText;
      ctx.font = subTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        subtitle,
        leftColX,
        Math.max(
          innerTop + subTypo.fontSize,
          subMaxY - subTotalH + subTypo.fontSize * 0.88,
        ),
        subStep,
        subMaxY,
      );
    }

    const sealX = leftColX - sealSize / 2;
    const sealY = innerBot - sealSize;
    ctx.fillStyle = palette.sealBg;
    ctx.fillRect(sealX, sealY, sealSize, sealSize);
    ctx.fillStyle = '#fff8f0';
    const sealCharFont = Math.round(sealSize * 0.4);
    ctx.font = `700 ${sealCharFont}px ${sealFont}`;
    ctx.textAlign = 'center';
    const sChars = Array.from(sealText).slice(0, 4);
    if (sChars.length >= 2) {
      ctx.fillText(
        sChars[0],
        sealX + sealSize * 0.72,
        sealY + sealSize * 0.44,
      );
      ctx.fillText(
        sChars[1],
        sealX + sealSize * 0.72,
        sealY + sealSize * 0.84,
      );
      if (sChars[2]) {
        ctx.fillText(
          sChars[2],
          sealX + sealSize * 0.28,
          sealY + sealSize * 0.44,
        );
      }
      if (sChars[3]) {
        ctx.fillText(
          sChars[3],
          sealX + sealSize * 0.28,
          sealY + sealSize * 0.84,
        );
      }
    }

    return;
  }

  await drawFrontMatterBackground(ctx, w, h, background, scale, imageLoader);
  ctx.strokeStyle = modernPalette.border;
  ctx.lineWidth = Math.max(2, 1.5 * scale);
  ctx.strokeRect(w * 0.08, h * 0.06, w * 0.84, h * 0.88);
  ctx.lineWidth = Math.max(1, 0.8 * scale);
  ctx.strokeRect(w * 0.092, h * 0.072, w * 0.816, h * 0.856);

  ctx.textAlign = 'center';
  const eyebrowText = sceneEyebrowText;
  if (eyebrowText) {
    const ebTypo = buildFieldCanvasFont(
      'cover.hall',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = modernPalette.subInk;
    ctx.font = ebTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      eyebrowText,
      w / 2,
      h * 0.22,
      ebTypo.letterSpacing,
    );
  }

  if (title) {
    const titleTypo = buildFieldCanvasFont(
      'cover.title',
      'modern',
      fieldStyles,
      scale,
      { boldIfNonCalligraphy: true },
    );
    ctx.fillStyle = modernPalette.ink;
    ctx.font = titleTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      title,
      w / 2,
      h * 0.46,
      titleTypo.letterSpacing,
    );
  }

  if (subtitle) {
    const subTypo = buildFieldCanvasFont(
      'cover.subtitle',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = modernPalette.subInk;
    ctx.font = subTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      subtitle,
      w / 2,
      h * 0.54,
      subTypo.letterSpacing,
    );
  }
  if (volumeNo) {
    const volTypo = buildFieldCanvasFont(
      'cover.volume',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = modernPalette.ink;
    ctx.font = volTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      volumeNo,
      w / 2,
      h * 0.64,
      volTypo.letterSpacing,
    );
  }

}
