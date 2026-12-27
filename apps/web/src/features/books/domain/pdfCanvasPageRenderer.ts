import type { WebBookDrawContext } from './recordingDrawContext';
import type { BookLayoutConfig, BookWidgetInstance } from '../types';
import type { CanvasPageScene } from './bookPageScene';
import {
  getBookFontStack as getCanvasFontFamily,
  ptToPx,
  type ContentBox,
} from './bookTypesettingEngine';
import { PDF_HEADING_FONT_STACK } from './pdfCanvasPrimitives';

const STAT_META: Record<
  'members' | 'generations' | 'charts' | 'articles',
  { label: string; unit: string }
> = {
  members: { label: '入谱族人', unit: '人' },
  generations: { label: '传承世代', unit: '世' },
  charts: { label: '收录支系', unit: '支' },
  articles: { label: '收录谱文', unit: '篇' },
};

function wrapLines(
  ctx: WebBookDrawContext,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) continue;
    let current = '';
    for (const ch of Array.from(para)) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) return lines;
      } else {
        current = next;
      }
    }
    if (current) {
      lines.push(current);
      if (lines.length >= maxLines) return lines;
    }
  }
  return lines;
}

function estimateWidgetHeight(
  widget: BookWidgetInstance,
  baseFontPx: number,
): number {
  switch (widget.type) {
    case 'heading_plaque':
      return Math.round(baseFontPx * 5.2);
    case 'rich_text': {
      const lineEst = Math.max(2, Math.min(6, Math.ceil((widget.body?.length ?? 20) / 26)));
      return Math.round(baseFontPx * (2.6 + lineEst * 1.65));
    }
    case 'family_stats':
      return Math.round(baseFontPx * 6.4);
    case 'timeline': {
      const count = Math.max(1, Math.min(6, widget.items?.length ?? 1));
      return Math.round(baseFontPx * (2.4 + count * 3.1));
    }
    case 'qr_card':
      return Math.round(baseFontPx * 5.8);
    case 'seal_divider':
      return Math.round(baseFontPx * 3.8);
    default:
      return Math.round(baseFontPx * 3.5);
  }
}

function drawWidget(
  ctx: WebBookDrawContext,
  widget: BookWidgetInstance,
  scene: CanvasPageScene,
  rect: { x: number; y: number; w: number; h: number },
  bodyFont: string,
  baseFontPx: number,
): void {
  const ink = '#1c1815';
  const muted = '#5c544d';
  const accent = '#8c221c';
  const border = '#d7cfc2';
  const pad = Math.round(baseFontPx * 0.9);

  ctx.save();
  switch (widget.type) {
    case 'heading_plaque': {
      const titlePx = Math.round(baseFontPx * 1.75);
      const subPx = Math.round(baseFontPx * 0.95);
      ctx.fillStyle = ink;
      ctx.font = `600 ${titlePx}px ${PDF_HEADING_FONT_STACK}`;
      ctx.textAlign =
        widget.align === 'left'
          ? 'left'
          : widget.align === 'right'
            ? 'right'
            : 'center';
      const anchorX =
        widget.align === 'left'
          ? rect.x + pad
          : widget.align === 'right'
            ? rect.x + rect.w - pad
            : rect.x + rect.w / 2;
      ctx.fillText(widget.title || '标题牌匾', anchorX, rect.y + titlePx + pad * 0.6);
      if (widget.subtitle) {
        ctx.fillStyle = muted;
        ctx.font = `400 ${subPx}px ${bodyFont}`;
        ctx.fillText(
          widget.subtitle,
          anchorX,
          rect.y + titlePx + subPx + pad * 1.3,
        );
      }
      if (widget.variant === 'ornament') {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        const lineY = rect.y + rect.h - pad * 0.4;
        ctx.beginPath();
        ctx.moveTo(rect.x + rect.w * 0.35, lineY);
        ctx.lineTo(rect.x + rect.w * 0.65, lineY);
        ctx.stroke();
      }
      break;
    }

    case 'rich_text': {
      const isQuote = widget.variant === 'quote';
      ctx.fillStyle = isQuote ? '#faf7f2' : '#ffffff';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = isQuote ? accent : border;
      ctx.lineWidth = isQuote ? 2 : 1;
      if (isQuote) {
        ctx.beginPath();
        ctx.moveTo(rect.x + 1, rect.y);
        ctx.lineTo(rect.x + 1, rect.y + rect.h);
        ctx.stroke();
      } else {
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      }
      let cursorY = rect.y + pad + baseFontPx;
      ctx.textAlign = 'left';
      if (widget.title) {
        ctx.fillStyle = ink;
        ctx.font = `600 ${Math.round(baseFontPx * 1.05)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.fillText(widget.title, rect.x + pad, cursorY);
        cursorY += Math.round(baseFontPx * 1.5);
      }
      ctx.fillStyle = '#332e2a';
      ctx.font = `400 ${baseFontPx}px ${bodyFont}`;
      const lines = wrapLines(ctx, widget.body || '', rect.w - pad * 2, 6);
      for (const line of lines) {
        ctx.fillText(line, rect.x + pad, cursorY);
        cursorY += Math.round(baseFontPx * 1.6);
      }
      break;
    }

    case 'family_stats': {
      ctx.fillStyle = '#faf8f4';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

      const metrics =
        widget.metrics && widget.metrics.length > 0
          ? widget.metrics
          : (['members', 'generations', 'charts', 'articles'] as const);
      const stats = scene.stats ?? {
        members: 0,
        generations: 0,
        charts: 0,
        articles: 0,
      };
      ctx.textAlign = 'left';
      ctx.fillStyle = muted;
      ctx.font = `600 ${Math.round(baseFontPx * 0.95)}px ${bodyFont}`;
      ctx.fillText(widget.title || '全族数据一览', rect.x + pad, rect.y + pad + baseFontPx);

      const colW = (rect.w - pad * 2) / metrics.length;
      const cellY = rect.y + pad + baseFontPx * 2;
      metrics.forEach((key, idx) => {
        const meta = STAT_META[key];
        const cx = rect.x + pad + colW * idx + colW / 2;
        ctx.textAlign = 'center';
        ctx.fillStyle = accent;
        ctx.font = `600 ${Math.round(baseFontPx * 1.45)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.fillText(`${stats[key] ?? 0}${meta.unit}`, cx, cellY + baseFontPx * 1.2);
        ctx.fillStyle = muted;
        ctx.font = `400 ${Math.round(baseFontPx * 0.9)}px ${bodyFont}`;
        ctx.fillText(meta.label, cx, cellY + baseFontPx * 2.5);
      });
      break;
    }

    case 'timeline': {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

      let cursorY = rect.y + pad + baseFontPx;
      ctx.textAlign = 'left';
      if (widget.title) {
        ctx.fillStyle = ink;
        ctx.font = `600 ${Math.round(baseFontPx * 1.05)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.fillText(widget.title, rect.x + pad, cursorY);
        cursorY += Math.round(baseFontPx * 1.6);
      }
      const items = (widget.items ?? []).slice(0, 6);
      for (const item of items) {
        ctx.fillStyle = accent;
        ctx.font = `600 ${Math.round(baseFontPx * 0.95)}px ${bodyFont}`;
        ctx.fillText(`${item.year} · ${item.title}`, rect.x + pad, cursorY);
        cursorY += Math.round(baseFontPx * 1.35);
        if (item.description) {
          ctx.fillStyle = muted;
          ctx.font = `400 ${Math.round(baseFontPx * 0.9)}px ${bodyFont}`;
          const descLines = wrapLines(ctx, item.description, rect.w - pad * 2, 1);
          if (descLines[0]) {
            ctx.fillText(descLines[0], rect.x + pad, cursorY);
            cursorY += Math.round(baseFontPx * 1.45);
          }
        }
      }
      break;
    }

    case 'qr_card': {
      ctx.fillStyle = '#faf8f4';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      const qrSize = Math.min(rect.h - pad * 2, Math.round(baseFontPx * 4.2));
      ctx.strokeStyle = '#c8bfb0';
      ctx.strokeRect(rect.x + pad, rect.y + pad, qrSize, qrSize);
      const textX = rect.x + pad * 2 + qrSize;
      ctx.textAlign = 'left';
      ctx.fillStyle = ink;
      ctx.font = `600 ${Math.round(baseFontPx * 1.05)}px ${PDF_HEADING_FONT_STACK}`;
      ctx.fillText(widget.title || '扫码云端阅谱', textX, rect.y + pad + baseFontPx * 1.2);
      ctx.fillStyle = muted;
      ctx.font = `400 ${Math.round(baseFontPx * 0.9)}px ${bodyFont}`;
      const captionLines = wrapLines(
        ctx,
        widget.caption || '微信扫描二维码，随时查阅家族世系',
        Math.max(40, rect.x + rect.w - textX - pad),
        2,
      );
      captionLines.forEach((line, i) => {
        ctx.fillText(line, textX, rect.y + pad + baseFontPx * (2.6 + i * 1.35));
      });
      break;
    }

    case 'seal_divider': {
      if (widget.variant === 'line') {
        ctx.strokeStyle = border;
        ctx.lineWidth = 1;
        const midY = rect.y + rect.h / 2;
        ctx.beginPath();
        ctx.moveTo(rect.x + pad, midY);
        ctx.lineTo(rect.x + rect.w - pad, midY);
        ctx.stroke();
      } else {
        const boxSize = Math.round(baseFontPx * 2.8);
        const sx =
          widget.align === 'left'
            ? rect.x + pad
            : widget.align === 'right'
              ? rect.x + rect.w - pad - boxSize
              : rect.x + (rect.w - boxSize) / 2;
        const sy = rect.y + (rect.h - boxSize) / 2;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx, sy, boxSize, boxSize);
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.font = `600 ${Math.round(baseFontPx * 0.9)}px ${PDF_HEADING_FONT_STACK}`;
        const chars = (widget.sealText || '敬宗睦族').slice(0, 4);
        ctx.fillText(chars.slice(0, 2), sx + boxSize / 2, sy + boxSize * 0.42);
        if (chars.length > 2) {
          ctx.fillText(chars.slice(2, 4), sx + boxSize / 2, sy + boxSize * 0.8);
        }
      }
      break;
    }
  }
  ctx.restore();
}

/**
 * 组件页（Canvas Page）PDF 矢量同源绘制器（ADR-0202）：
 * - 按与 Web `CompiledCanvasPageBody` 一致的约束式栅格几何（single / two_col / hero_two_col）绘制全部 6 类内置组件。
 */
export function drawCanvasPage(
  ctx: WebBookDrawContext,
  box: ContentBox,
  scene: CanvasPageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): void {
  const visible = scene.widgets.filter((w) => !w.hidden);
  if (visible.length === 0) return;

  const bodyFont = getCanvasFontFamily(layout.fontFamily);
  const baseFontPx = ptToPx(10.5, pxPerMm);
  const gap = Math.round(baseFontPx * 0.9);
  const isTwoCol =
    scene.gridLayout === 'two_col' || scene.gridLayout === 'hero_two_col';

  let cursorY = box.y;
  let colIndex = 0;
  let pendingRowHeight = 0;

  visible.forEach((widget, idx) => {
    const forceHero = scene.gridLayout === 'hero_two_col' && idx === 0;
    const isFullWidth = !isTwoCol || forceHero || widget.span === 2;
    const wHeight = estimateWidgetHeight(widget, baseFontPx);

    if (isFullWidth) {
      if (colIndex > 0) {
        cursorY += pendingRowHeight + gap;
        colIndex = 0;
        pendingRowHeight = 0;
      }
      if (cursorY + wHeight <= box.y + box.h + baseFontPx) {
        drawWidget(
          ctx,
          widget,
          scene,
          { x: box.x, y: cursorY, w: box.w, h: wHeight },
          bodyFont,
          baseFontPx,
        );
      }
      cursorY += wHeight + gap;
    } else {
      const colW = (box.w - gap) / 2;
      const x = colIndex === 0 ? box.x : box.x + colW + gap;
      if (cursorY + wHeight <= box.y + box.h + baseFontPx) {
        drawWidget(
          ctx,
          widget,
          scene,
          { x, y: cursorY, w: colW, h: wHeight },
          bodyFont,
          baseFontPx,
        );
      }
      pendingRowHeight = Math.max(pendingRowHeight, wHeight);
      if (colIndex === 1) {
        cursorY += pendingRowHeight + gap;
        colIndex = 0;
        pendingRowHeight = 0;
      } else {
        colIndex = 1;
      }
    }
  });
}
