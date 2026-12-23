import type { BookRecord, CompiledPage } from '../types';
import {
  computeClassicalCoverSceneGeometry,
  resolveFrontMatterScene,
} from './frontMatterScene';
import {
  buildFieldCanvasFont,
  drawSpacedHorizontalText,
  drawVerticalColumn,
} from './pdfCanvasPrimitives';

import { type CoverPatternId, normalizeCoverPattern } from './bookCover';

export function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 170;
}

function drawCanvasPlumBlossom(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  rotDeg: number,
): void {
  for (let i = 0; i < 5; i += 1) {
    const a = ((rotDeg + i * 72) * Math.PI) / 180;
    const px = cx + Math.cos(a) * r * 0.62;
    const py = cy + Math.sin(a) * r * 0.62;
    ctx.beginPath();
    ctx.arc(px, py, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
  ctx.stroke();
}

function drawCanvasRoundDragonMedallion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  unit: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(unit, unit);
  // 双环外框
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(0, 0, 23.2, 0, Math.PI * 2);
  ctx.stroke();
  // 盘曲龙身
  ctx.lineWidth = 3.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, -17);
  ctx.bezierCurveTo(8, -19, 19, -11, 18, 1);
  ctx.bezierCurveTo(17, 12, 8, 18, -3, 17);
  ctx.bezierCurveTo(-14, 16, -19, 7, -15, -3);
  ctx.bezierCurveTo(-12, -10, -4, -12, 3, -8);
  ctx.bezierCurveTo(9, -5, 10, 3, 5, 7);
  ctx.bezierCurveTo(1, 10, -5, 8, -6, 3);
  ctx.stroke();
  // 中心火珠与龙角爪饰
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-4, -17);
  ctx.lineTo(-10, -15);
  ctx.lineTo(-13, -11);
  ctx.lineTo(-7, -10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawCoverPatternOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pattern: CoverPatternId | undefined,
  inkHex: string,
  scale: number,
): void {
  const normalized = normalizeCoverPattern(pattern);
  if (normalized === 'none') return;
  ctx.save();
  ctx.strokeStyle = inkHex;
  ctx.fillStyle = inkHex;

  if (normalized === 'pattern_1') {
    ctx.globalAlpha = 0.09;
    ctx.lineWidth = Math.max(0.8, 1.1 * scale);
    const step = Math.round(48 * scale);
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        const p1 = step * 0.08;
        const p2 = step * 0.21;
        const p3 = step * 0.34;
        ctx.strokeRect(x + p1, y + p1, step - p1 * 2, step - p1 * 2);
        ctx.strokeRect(x + p2, y + p2, step - p2 * 2, step - p2 * 2);
        ctx.strokeRect(x + p3, y + p3, step - p3 * 2, step - p3 * 2);
      }
    }
    ctx.restore();
    return;
  }

  if (normalized === 'plum') {
    // 梅花：古籍冰梅暗花织锦（与 SVG 平铺同源布局）
    const tile = Math.round(120 * scale);
    const u = tile / 120;
    const blossoms: Array<[number, number, number, number]> = [
      [22, 24, 11.5, 12],
      [78, 18, 9, 36],
      [104, 52, 12, 22],
      [54, 64, 13, 8],
      [18, 86, 9.5, 48],
      [84, 98, 11.5, 18],
    ];
    for (let y = 0; y < h; y += tile) {
      for (let x = 0; x < w; x += tile) {
        // 冰裂织锦底纹
        ctx.globalAlpha = 0.06;
        ctx.lineWidth = Math.max(0.6, 0.8 * u);
        ctx.beginPath();
        ctx.moveTo(x, y + 32 * u);
        ctx.lineTo(x + 36 * u, y + 12 * u);
        ctx.lineTo(x + 68 * u, y + 38 * u);
        ctx.lineTo(x + 120 * u, y + 20 * u);
        ctx.moveTo(x, y + 88 * u);
        ctx.lineTo(x + 40 * u, y + 62 * u);
        ctx.lineTo(x + 76 * u, y + 86 * u);
        ctx.lineTo(x + 120 * u, y + 72 * u);
        ctx.stroke();

        // 错落五瓣梅花
        ctx.globalAlpha = 0.085;
        ctx.lineWidth = Math.max(0.6, 0.8 * u);
        for (const [bx, by, br, rot] of blossoms) {
          drawCanvasPlumBlossom(ctx, x + bx * u, y + by * u, br * u, rot);
        }
      }
    }
    ctx.restore();
    return;
  }

  // 团龙：细密菱格锦地 + 错位双环团龙圆章
  const meshStep = Math.max(6, Math.round(12 * scale));
  ctx.globalAlpha = 0.065;
  ctx.lineWidth = Math.max(0.5, 0.7 * scale);
  for (let y = 0; y < h; y += meshStep) {
    for (let x = 0; x < w; x += meshStep) {
      ctx.beginPath();
      ctx.moveTo(x + meshStep / 2, y);
      ctx.lineTo(x + meshStep, y + meshStep / 2);
      ctx.lineTo(x + meshStep / 2, y + meshStep);
      ctx.lineTo(x, y + meshStep / 2);
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tile = Math.round(144 * scale);
  const u = tile / 144;
  ctx.globalAlpha = 0.125;
  for (let y = 0; y < h + tile; y += tile) {
    for (let x = 0; x < w + tile; x += tile) {
      drawCanvasRoundDragonMedallion(ctx, x + 36 * u, y + 36 * u, u);
      drawCanvasRoundDragonMedallion(ctx, x + 108 * u, y + 108 * u, u);
    }
  }
  ctx.restore();
}

export function drawSquareSeal(
  ctx: CanvasRenderingContext2D,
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

export function drawCoverPage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  resolvedHall: string,
  mode: 'proof' | 'print' = 'proof',
): void {
  const scene = resolveFrontMatterScene({ page, book, resolvedHall });
  if (scene.kind !== 'cover') return;

  const {
    coverStyle,
    palette,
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
    coverPattern,
    fieldStyles,
  } = scene;
  const scale = w / 560;
  const sealFont = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';

  if (isThreadBound) {
    ctx.fillStyle = palette.clothBg;
    ctx.fillRect(0, 0, w, h);
    drawCoverPatternOverlay(ctx, w, h, coverPattern, isLightHex(palette.clothBg) ? '#1F2933' : '#FFFFFF', scale);

    if (mode !== 'print') {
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

  ctx.fillStyle = palette.clothBg;
  ctx.fillRect(0, 0, w, h);
  const modernLight = isLightHex(palette.clothBg);
  drawCoverPatternOverlay(ctx, w, h, coverPattern, modernLight ? '#1F2933' : '#FFFFFF', scale);
  ctx.strokeStyle = 'rgba(31,41,51,0.75)';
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
    ctx.fillStyle = '#52606D';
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
    ctx.fillStyle = '#1F2933';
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
    ctx.fillStyle = '#52606D';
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
    ctx.fillStyle = '#8b1e1e';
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
