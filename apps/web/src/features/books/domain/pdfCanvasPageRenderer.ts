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
  scene: CanvasPageScene,
  baseFontPx: number,
): number {
  switch (widget.type) {
    case 'text': {
      const lineEst = Math.max(1, Math.min(8, Math.ceil((widget.body?.length ?? 16) / 24)));
      return Math.round(baseFontPx * (1.8 + lineEst * 1.65));
    }
    case 'image':
      return Math.round(baseFontPx * 10);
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
    case 'lineage_excerpt': {
      const entries = scene.resolvedWidgets?.[widget.id]?.lineageEntries ?? [];
      if (entries.length === 0) return Math.round(baseFontPx * 4.5);
      const gens = new Set(entries.map((e) => e.generation)).size;
      return Math.round(baseFontPx * (2.6 + Math.min(gens, 5) * 3.2));
    }
    case 'person_roster': {
      const entries = scene.resolvedWidgets?.[widget.id]?.rosterEntries ?? [];
      if (entries.length === 0) return Math.round(baseFontPx * 4.5);
      const cols = widget.columns === 3 ? 3 : 2;
      const rows = Math.min(4, Math.ceil(entries.length / cols));
      return Math.round(baseFontPx * (2.6 + rows * 4.4));
    }
    case 'generation_poem': {
      const words = scene.resolvedWidgets?.[widget.id]?.generationWords ?? [];
      if (words.length === 0) return Math.round(baseFontPx * 4.2);
      if (widget.variant === 'plaque') return Math.round(baseFontPx * 5.2);
      const perLine = widget.charsPerLine ?? 5;
      const rows = Math.min(6, Math.ceil(words.length / perLine));
      return Math.round(baseFontPx * (2.6 + rows * 2.9));
    }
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
  if (widget.backgroundColor) {
    ctx.fillStyle = widget.backgroundColor;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }
  switch (widget.type) {
    case 'text': {
      const fontPx = widget.fontSize
        ? Math.max(8, Math.min(72, widget.fontSize))
        : baseFontPx;
      const weight = widget.fontWeight === 'bold' ? '700' : '400';
      const fStyle = widget.fontStyle === 'italic' ? 'italic ' : '';
      const align = widget.textAlign ?? widget.align ?? 'left';
      ctx.fillStyle = widget.color || ink;
      ctx.font = `${fStyle}${weight} ${fontPx}px ${bodyFont}`;
      ctx.textAlign = align;
      const anchorX =
        align === 'center'
          ? rect.x + rect.w / 2
          : align === 'right'
            ? rect.x + rect.w - pad
            : rect.x + pad;
      const lines = wrapLines(ctx, widget.body || '', Math.max(20, rect.w - pad * 2), 12);
      let cursorY = rect.y + pad + fontPx;
      for (const line of lines) {
        ctx.fillText(line, anchorX, cursorY);
        cursorY += Math.round(fontPx * 1.6);
      }
      break;
    }

    case 'image': {
      if (!widget.backgroundColor) {
        ctx.fillStyle = '#faf8f4';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      ctx.fillStyle = muted;
      ctx.font = `400 ${Math.round(baseFontPx * 0.9)}px ${bodyFont}`;
      ctx.textAlign = 'center';
      const label = widget.imageUrl
        ? `图片（${widget.imageFit ?? 'cover'}）`
        : '图片占位';
      ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + baseFontPx * 0.35);
      break;
    }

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

    case 'lineage_excerpt': {
      const resolved = scene.resolvedWidgets?.[widget.id];
      const entries = resolved?.lineageEntries ?? [];
      ctx.fillStyle = '#faf8f4';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      ctx.textAlign = 'left';
      ctx.fillStyle = ink;
      ctx.font = `600 ${Math.round(baseFontPx * 1.02)}px ${PDF_HEADING_FONT_STACK}`;
      ctx.fillText(
        `${widget.title || '支系源流切片'}${resolved?.chartName ? `（${resolved.chartName}）` : ''}`,
        rect.x + pad,
        rect.y + pad + baseFontPx,
      );
      if (entries.length === 0) {
        ctx.fillStyle = muted;
        ctx.font = `400 ${Math.round(baseFontPx * 0.9)}px ${bodyFont}`;
        ctx.fillText(
          resolved?.emptyReason || '未绑定支系与起始先祖',
          rect.x + pad,
          rect.y + pad + baseFontPx * 2.8,
        );
        break;
      }
      const grouped = new Map<number, typeof entries>();
      for (const e of entries) {
        const list = grouped.get(e.generation) ?? [];
        list.push(e);
        grouped.set(e.generation, list);
      }
      const gens = Array.from(grouped.keys()).sort((a, b) => a - b).slice(0, 5);
      let rowY = rect.y + pad + baseFontPx * 2.5;
      for (const gen of gens) {
        const list = grouped.get(gen) ?? [];
        ctx.fillStyle = accent;
        ctx.font = `600 ${Math.round(baseFontPx * 0.85)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.fillText(`第${gen}世`, rect.x + pad, rowY);
        const summary = list
          .slice(0, 6)
          .map((item) =>
            item.ziHao ? `${item.name}(${item.ziHao})` : item.name,
          )
          .join('、');
        ctx.fillStyle = ink;
        ctx.font = `400 ${Math.round(baseFontPx * 0.9)}px ${bodyFont}`;
        const lines = wrapLines(
          ctx,
          summary,
          Math.max(60, rect.w - pad * 2 - baseFontPx * 4),
          2,
        );
        lines.forEach((line, idx) => {
          ctx.fillText(
            line,
            rect.x + pad + baseFontPx * 3.8,
            rowY + idx * baseFontPx * 1.35,
          );
        });
        rowY += Math.max(1, lines.length) * baseFontPx * 1.45 + baseFontPx * 0.8;
      }
      break;
    }

    case 'person_roster': {
      const resolved = scene.resolvedWidgets?.[widget.id];
      const entries = resolved?.rosterEntries ?? [];
      ctx.fillStyle = '#faf8f4';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      ctx.textAlign = 'left';
      ctx.fillStyle = ink;
      ctx.font = `600 ${Math.round(baseFontPx * 1.02)}px ${PDF_HEADING_FONT_STACK}`;
      ctx.fillText(
        widget.title || '先贤人物志',
        rect.x + pad,
        rect.y + pad + baseFontPx,
      );
      if (entries.length === 0) {
        ctx.fillStyle = muted;
        ctx.font = `400 ${Math.round(baseFontPx * 0.9)}px ${bodyFont}`;
        ctx.fillText(
          resolved?.emptyReason || '暂无匹配族人数据',
          rect.x + pad,
          rect.y + pad + baseFontPx * 2.8,
        );
        break;
      }
      const cols = widget.columns === 3 ? 3 : 2;
      const cellGap = Math.round(baseFontPx * 0.6);
      const cellW = (rect.w - pad * 2 - cellGap * (cols - 1)) / cols;
      const cellH = Math.round(baseFontPx * 3.6);
      const startY = rect.y + pad + baseFontPx * 1.7;
      entries.slice(0, cols * 4).forEach((person, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = rect.x + pad + col * (cellW + cellGap);
        const cy = startY + row * (cellH + cellGap);
        if (cy + cellH > rect.y + rect.h - pad * 0.4) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx, cy, cellW, cellH);
        ctx.strokeStyle = border;
        ctx.strokeRect(cx, cy, cellW, cellH);
        ctx.fillStyle = ink;
        ctx.font = `600 ${Math.round(baseFontPx * 0.95)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.fillText(
          `${person.name}${person.generation != null ? ` · ${person.generation}世` : ''}`,
          cx + pad * 0.6,
          cy + baseFontPx * 1.3,
        );
        const meta = [person.ziHao, person.lifespan].filter(Boolean).join(' ');
        if (meta) {
          ctx.fillStyle = muted;
          ctx.font = `400 ${Math.round(baseFontPx * 0.8)}px ${bodyFont}`;
          ctx.fillText(meta.slice(0, 22), cx + pad * 0.6, cy + baseFontPx * 2.55);
        }
      });
      break;
    }

    case 'generation_poem': {
      const resolved = scene.resolvedWidgets?.[widget.id];
      const words = resolved?.generationWords ?? [];
      ctx.fillStyle = '#faf8f4';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      ctx.textAlign = 'left';
      ctx.fillStyle = ink;
      ctx.font = `600 ${Math.round(baseFontPx * 1.02)}px ${PDF_HEADING_FONT_STACK}`;
      ctx.fillText(
        widget.title || '家族字辈派语',
        rect.x + pad,
        rect.y + pad + baseFontPx,
      );
      if (words.length === 0) {
        ctx.fillStyle = muted;
        ctx.font = `400 ${Math.round(baseFontPx * 0.9)}px ${bodyFont}`;
        ctx.fillText(
          resolved?.emptyReason || '当前家族尚未设置字辈派语',
          rect.x + pad,
          rect.y + pad + baseFontPx * 2.8,
        );
        break;
      }
      if (widget.variant === 'plaque') {
        ctx.textAlign = 'center';
        ctx.fillStyle = ink;
        ctx.font = `600 ${Math.round(baseFontPx * 1.25)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.fillText(
          words.join(' '),
          rect.x + rect.w / 2,
          rect.y + pad + baseFontPx * 3.1,
        );
        break;
      }
      const perLine = widget.charsPerLine ?? 5;
      const cellGap = Math.round(baseFontPx * 0.4);
      const cellW = (rect.w - pad * 2 - cellGap * (perLine - 1)) / perLine;
      const cellH = Math.round(baseFontPx * 2.3);
      const startY = rect.y + pad + baseFontPx * 1.6;
      words.slice(0, perLine * 6).forEach((word, i) => {
        const col = i % perLine;
        const row = Math.floor(i / perLine);
        const cx = rect.x + pad + col * (cellW + cellGap);
        const cy = startY + row * (cellH + cellGap);
        if (cy + cellH > rect.y + rect.h - pad * 0.4) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx, cy, cellW, cellH);
        ctx.strokeStyle = border;
        ctx.strokeRect(cx, cy, cellW, cellH);
        ctx.textAlign = 'center';
        ctx.fillStyle = ink;
        ctx.font = `600 ${Math.round(baseFontPx * 1.05)}px ${PDF_HEADING_FONT_STACK}`;
        ctx.fillText(word, cx + cellW / 2, cy + baseFontPx * 1.25);
        ctx.fillStyle = muted;
        ctx.font = `400 ${Math.round(baseFontPx * 0.72)}px ${bodyFont}`;
        ctx.fillText(`${i + 1}世`, cx + cellW / 2, cy + baseFontPx * 2.05);
      });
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
  if (scene.backgroundColor) {
    ctx.save();
    ctx.fillStyle = scene.backgroundColor;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.restore();
  }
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
    const customW =
      widget.width !== undefined ? widget.width * pxPerMm : undefined;
    const customH =
      widget.height !== undefined ? widget.height * pxPerMm : undefined;
    if (widget.x !== undefined || widget.y !== undefined) {
      const absX = widget.x !== undefined ? widget.x * pxPerMm : box.x;
      const absY = widget.y !== undefined ? widget.y * pxPerMm : box.y;
      const absW = customW ?? box.w;
      const absH = customH ?? estimateWidgetHeight(widget, scene, baseFontPx);
      drawWidget(
        ctx,
        widget,
        scene,
        { x: absX, y: absY, w: absW, h: absH },
        bodyFont,
        baseFontPx,
      );
      return;
    }

    const forceHero = scene.gridLayout === 'hero_two_col' && idx === 0;
    const isFullWidth = !isTwoCol || forceHero || widget.span === 2;
    const wHeight = customH ?? estimateWidgetHeight(widget, scene, baseFontPx);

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
