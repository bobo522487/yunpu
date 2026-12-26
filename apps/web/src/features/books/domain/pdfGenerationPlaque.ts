import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookGenerationTitleBorderStyle } from '@yunpu/shared';
import {
  getGenerationPlaqueImageSpec,
  type GenerationPlaqueImageSpec,
} from './generationPlaqueAssets';
import { loadImage } from './pdfCanvasPrimitives';

const plaqueImagePromiseCache = new Map<
  string,
  Promise<HTMLImageElement | null>
>();

/** 按资源 URL 缓存世数边框贴图加载 Promise（含失败结果），避免多页导出逐页阻塞等待超时。 */
export function loadCachedGenerationPlaqueImage(
  styleId: BookGenerationTitleBorderStyle | undefined,
): Promise<HTMLImageElement | null> {
  if (!styleId) return Promise.resolve(null);
  const spec = getGenerationPlaqueImageSpec(styleId);
  if (!spec) return Promise.resolve(null);
  const cached = plaqueImagePromiseCache.get(spec.src);
  if (cached) return cached;
  const pending = loadImage(spec.src).catch(() => null);
  plaqueImagePromiseCache.set(spec.src, pending);
  return pending;
}

function drawVerticalChars(
  ctx: WebBookDrawContext,
  text: string,
  cx: number,
  cy: number,
  fontSize: number,
) {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const step = fontSize * 1.12;
  const totalH = (chars.length - 1) * step;
  const startY = cy - totalH / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  chars.forEach((ch, idx) => {
    ctx.fillText(ch, cx, startY + idx * step);
  });
}

function drawRoundedRectPath(
  ctx: WebBookDrawContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawNineSlicePlaqueBorder(
  ctx: WebBookDrawContext,
  img: HTMLImageElement,
  spec: GenerationPlaqueImageSpec,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  const { top: st, right: sr, bottom: sb, left: sl } = spec.slice;
  if (
    !imgW ||
    !imgH ||
    w <= 0 ||
    h <= 0 ||
    imgW <= sl + sr ||
    imgH <= st + sb
  ) {
    return;
  }

  const sMidW = imgW - sl - sr;
  const sMidH = imgH - st - sb;
  const bw = Math.min(
    Math.max(3.5, Math.min(w, h) * spec.pdfWidthRatio),
    w * 0.42,
    h * 0.42,
  );
  const dMidW = Math.max(0, w - bw * 2);
  const dMidH = Math.max(0, h - bw * 2);

  // 4 corners
  ctx.drawImage(img, 0, 0, sl, st, x, y, bw, bw);
  ctx.drawImage(img, imgW - sr, 0, sr, st, x + w - bw, y, bw, bw);
  ctx.drawImage(img, 0, imgH - sb, sl, sb, x, y + h - bw, bw, bw);
  ctx.drawImage(
    img,
    imgW - sr,
    imgH - sb,
    sr,
    sb,
    x + w - bw,
    y + h - bw,
    bw,
    bw,
  );

  if (dMidW > 0) {
    if (spec.repeat === 'round') {
      const tileW = Math.max(bw * 0.8, (sMidW / Math.max(1, st)) * bw);
      const count = Math.max(1, Math.round(dMidW / tileW));
      const segW = dMidW / count;
      for (let i = 0; i < count; i += 1) {
        const dx = x + bw + i * segW;
        ctx.drawImage(img, sl, 0, sMidW, st, dx, y, segW, bw);
        ctx.drawImage(img, sl, imgH - sb, sMidW, sb, dx, y + h - bw, segW, bw);
      }
    } else {
      ctx.drawImage(img, sl, 0, sMidW, st, x + bw, y, dMidW, bw);
      ctx.drawImage(img, sl, imgH - sb, sMidW, sb, x + bw, y + h - bw, dMidW, bw);
    }
  }

  if (dMidH > 0) {
    if (spec.repeat === 'round') {
      const tileH = Math.max(bw * 0.8, (sMidH / Math.max(1, sl)) * bw);
      const count = Math.max(1, Math.round(dMidH / tileH));
      const segH = dMidH / count;
      for (let i = 0; i < count; i += 1) {
        const dy = y + bw + i * segH;
        ctx.drawImage(img, 0, st, sl, sMidH, x, dy, bw, segH);
        ctx.drawImage(img, imgW - sr, st, sr, sMidH, x + w - bw, dy, bw, segH);
      }
    } else {
      ctx.drawImage(img, 0, st, sl, sMidH, x, y + bw, bw, dMidH);
      ctx.drawImage(img, imgW - sr, st, sr, sMidH, x + w - bw, y + bw, bw, dMidH);
    }
  }
}

/**
 * 在 PDF 导出 Canvas 上绘制 9 套世数标题边框（style_1 ~ style_8 + none），
 * 其中 style_2 ~ style_7 在提供 `borderImage` 时走 9-slice PNG 贴图（与 Web 同源），
 * 缺失时回退矢量绘制以兼容无 DOM 环境的单测（ADR-0125）。
 */
export function drawPdfGenerationTitlePlaque(
  ctx: WebBookDrawContext,
  opts: {
    styleId: BookGenerationTitleBorderStyle;
    label: string;
    x: number;
    y: number;
    w: number;
    h: number;
    orientation: 'horizontal' | 'vertical';
    fontFamily: string;
    fontSize: number;
    borderImage?: HTMLImageElement | null;
  },
): void {
  const {
    styleId,
    label,
    x,
    y,
    w,
    h,
    orientation,
    fontFamily,
    fontSize,
    borderImage,
  } = opts;
  ctx.save();
  ctx.font = `bold ${fontSize}px ${fontFamily}`;

  const cx = x + w / 2;
  const cy = y + h / 2;

  const drawText = (color: string) => {
    ctx.fillStyle = color;
    if (orientation === 'vertical') {
      drawVerticalChars(ctx, label, cx, cy, fontSize);
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, cy);
    }
  };

  if (styleId === 'none') {
    drawText('#3a3530');
    ctx.restore();
    return;
  }

  if (styleId === 'style_1' || styleId === 'style_8') {
    const bg = styleId === 'style_8' ? '#dc1414' : '#111111';
    drawRoundedRectPath(ctx, x, y, w, h, 4);
    ctx.fillStyle = bg;
    ctx.fill();
    drawRoundedRectPath(ctx, x + 2.2, y + 2.2, w - 4.4, h - 4.4, 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 1;
    ctx.stroke();
    drawText('#ffffff');
    ctx.restore();
    return;
  }

  const imageSpec = getGenerationPlaqueImageSpec(styleId);
  if (
    imageSpec &&
    borderImage &&
    w > 0 &&
    h > 0 &&
    (borderImage.naturalWidth || borderImage.width) >
      imageSpec.slice.left + imageSpec.slice.right &&
    (borderImage.naturalHeight || borderImage.height) >
      imageSpec.slice.top + imageSpec.slice.bottom
  ) {
    ctx.fillStyle = imageSpec.bgColor;
    ctx.fillRect(x, y, w, h);
    drawNineSlicePlaqueBorder(ctx, borderImage, imageSpec, x, y, w, h);
    drawText(imageSpec.textColor);
    ctx.restore();
    return;
  }

  // 图片不可用（如无 DOM 的单元测试）时的最小双线回退框
  if (w > 0 && h > 0) {
    const stroke = styleId === 'style_7' ? '#c58879' : '#333333';
    ctx.fillStyle = imageSpec?.bgColor ?? '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
    if (w > 8 && h > 8) {
      ctx.lineWidth = 0.7;
      ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
    }
  }
  drawText(imageSpec?.textColor ?? '#3a3530');
  ctx.restore();
}
