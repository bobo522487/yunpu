import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookGenerationTitleBorderStyle } from '@yunpu/shared';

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

/**
 * 在 PDF 导出 Canvas 上绘制 9 套世数标题边框（style_1 ~ style_8 + none），
 * 与 Web 端 `GenerationTitlePlaque` 保持同源视觉（ADR-0125）。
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
  },
): void {
  const { styleId, label, x, y, w, h, orientation, fontFamily, fontSize } = opts;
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

  if (styleId === 'style_7') {
    ctx.fillStyle = '#fdfaf7';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#c58879';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 0.6, y + 0.6, w - 1.2, h - 1.2);
    ctx.strokeStyle = '#d49e90';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(x + 3.2, y + 3.2, w - 6.4, h - 6.4);
    // 四角折角
    const c = Math.min(6, w * 0.18, h * 0.25);
    ctx.strokeStyle = '#c58879';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 0.6, y + c);
    ctx.lineTo(x + c, y + c);
    ctx.lineTo(x + c, y + 0.6);
    ctx.moveTo(x + w - 0.6, y + c);
    ctx.lineTo(x + w - c, y + c);
    ctx.lineTo(x + w - c, y + 0.6);
    ctx.moveTo(x + 0.6, y + h - c);
    ctx.lineTo(x + c, y + h - c);
    ctx.lineTo(x + c, y + h - 0.6);
    ctx.moveTo(x + w - 0.6, y + h - c);
    ctx.lineTo(x + w - c, y + h - c);
    ctx.lineTo(x + w - c, y + h - 0.6);
    ctx.stroke();
    drawText('#4a3933');
    ctx.restore();
    return;
  }

  // 样式二 ~ 样式六：外框花纹带 + 白底内框（按窄边约束，避免竖排窄牌挤压文字）
  const band = Math.max(2.5, Math.min(4.2, Math.min(w, h) * 0.13));
  ctx.fillStyle = styleId === 'style_3' ? '#242424' : '#f4f4f4';
  ctx.fillRect(x, y, w, h);

  // 绘制花纹带纹理
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = styleId === 'style_3' ? '#ffffff' : '#333333';
  ctx.lineWidth = 0.8;
  const step = styleId === 'style_6' ? 8 : 5;
  if (styleId === 'style_5') {
    for (let d = -h; d < w + h; d += step) {
      ctx.beginPath();
      ctx.moveTo(x + d, y);
      ctx.lineTo(x + d - h, y + h);
      ctx.stroke();
    }
  } else if (styleId === 'style_6') {
    for (let px = x; px < x + w + step; px += step) {
      ctx.beginPath();
      ctx.arc(px, y + band, step / 2, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, y + h, step / 2, Math.PI, 0);
      ctx.stroke();
    }
  } else {
    // 样式二/三/四：四边几何点阵/回纹格
    for (let px = x + 2; px < x + w - 2; px += step) {
      ctx.strokeRect(px, y + 1.2, step - 2, band - 2);
      ctx.strokeRect(px, y + h - band + 0.8, step - 2, band - 2);
    }
    for (let py = y + band; py < y + h - band; py += step) {
      ctx.strokeRect(x + 1.2, py, band - 2, step - 2);
      ctx.strokeRect(x + w - band + 0.8, py, band - 2, step - 2);
    }
  }
  ctx.restore();

  // 外框边线 + 内部纯白底框
  ctx.strokeStyle = '#333333';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + band, y + band, w - band * 2, h - band * 2);
  ctx.strokeStyle = '#444444';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x + band, y + band, w - band * 2, h - band * 2);

  drawText('#3a3530');
  ctx.restore();
}
