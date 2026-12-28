import type { WebBookDrawContext } from './recordingDrawContext';
import type { BiographyTextSpan } from './bookBiographyHighlight';
import {
  getFrontMatterFontStack,
  resolveFieldTypography,
} from './bookCover';
import {
  mapVerticalRegisterPunctuation,
  PDF_HEADING_FONT_STACK,
  PDF_TYPOGRAPHY_PT,
} from './bookTypesettingEngine';
import {
  tokenizeVerticalRegisterText,
  type VerticalTextToken,
} from './bookTextMeasurer';

export { PDF_HEADING_FONT_STACK, PDF_TYPOGRAPHY_PT };

const CN_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function toChineseGenerationLabel(gen: number): string {
  if (!Number.isFinite(gen) || gen <= 0) return '一世';
  if (gen < 10) return `${CN_DIGITS[gen]}世`;
  if (gen === 10) return '十世';
  if (gen < 20) return `十${CN_DIGITS[gen % 10]}世`;
  if (gen < 100) {
    const tens = Math.floor(gen / 10);
    const ones = gen % 10;
    return `${CN_DIGITS[tens]}十${ones > 0 ? CN_DIGITS[ones] : ''}世`;
  }
  return `${gen}世`;
}

function loadImageFromSrc(
  src: string,
  crossOrigin?: string,
  timeoutMs = 5000,
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    let settled = false;
    const img = new Image();
    const timer = setTimeout(() => finish(null), timeoutMs);
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

export async function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === 'undefined') return null;
  if (src.startsWith('data:') || src.startsWith('blob:')) {
    return loadImageFromSrc(src);
  }
  return loadImageFromSrc(src, 'anonymous');
}

export function drawImageCover(
  ctx: WebBookDrawContext,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const targetRatio = dw / dh;
  const imgRatio = iw / ih;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (imgRatio > targetRatio) {
    sw = ih * targetRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / targetRatio;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

export function buildFieldCanvasFont(
  fieldKey: string,
  style: Parameters<typeof resolveFieldTypography>[1],
  fieldStyles: Parameters<typeof resolveFieldTypography>[2],
  scale: number,
  options?: { boldIfNonCalligraphy?: boolean; maxFontPx?: number },
): {
  fontCss: string;
  fontSize: number;
  letterSpacing: number;
  fontFamily: string;
  color?: string;
  textAlign?: 'left' | 'center' | 'right';
  backgroundColor?: string;
} {
  const typo = resolveFieldTypography(fieldKey, style, fieldStyles);
  const rawSize = Math.round(typo.fontSize * scale);
  const fontSize = options?.maxFontPx
    ? Math.min(options.maxFontPx, rawSize)
    : rawSize;
  const letterSpacing = typo.letterSpacing * scale;
  const stack = getFrontMatterFontStack(typo.fontFamily);
  const isCalligraphy =
    typo.fontFamily === 'qijic' || typo.fontFamily === 'mashanzheng' || typo.fontFamily === 'zhaohua';
  const weight =
    typo.fontWeight === 'bold'
      ? '700'
      : typo.fontWeight === 'normal'
        ? '400'
        : options?.boldIfNonCalligraphy && !isCalligraphy
          ? '600'
          : '400';
  const fontStylePrefix = typo.fontStyle === 'italic' ? 'italic ' : '';
  return {
    fontCss: `${fontStylePrefix}${weight} ${fontSize}px ${stack}`,
    fontSize,
    letterSpacing,
    fontFamily: stack,
    color: typo.color,
    textAlign: typo.textAlign,
    backgroundColor: typo.backgroundColor,
  };
}

export function drawSpacedHorizontalText(
  ctx: WebBookDrawContext,
  text: string,
  centerX: number,
  y: number,
  letterSpacing: number,
): void {
  if (!text) return;
  if (Math.abs(letterSpacing) < 0.5) {
    ctx.textAlign = 'center';
    ctx.fillText(text, centerX, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW =
    widths.reduce((acc, cw) => acc + cw, 0) +
    Math.max(0, chars.length - 1) * letterSpacing;
  ctx.textAlign = 'left';
  let x = centerX - totalW / 2;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + letterSpacing;
  }
  ctx.textAlign = 'center';
}

export function drawVerticalColumn(
  ctx: WebBookDrawContext,
  text: string,
  centerX: number,
  startY: number,
  stepY: number,
  maxY: number,
): number {
  let y = startY;
  const chars = Array.from(text);
  for (const ch of chars) {
    if (y > maxY) break;
    ctx.fillText(ch, centerX, y);
    y += stepY;
  }
  return y;
}

export function drawSingleVerticalColumnFit(
  ctx: WebBookDrawContext,
  text: string,
  centerX: number,
  topY: number,
  bottomY: number,
  maxFontSize: number,
  fontWeight: string,
  fontFamily: string,
  lineRatio = 1.22,
  align: 'top' | 'center' | 'bottom' = 'center',
): void {
  const chars = Array.from(text.trim());
  const availH = Math.max(12, bottomY - topY);
  if (chars.length === 0) return;
  const minFont = Math.max(9, Math.round(maxFontSize * 0.62));
  const rawFit = Math.floor(availH / (chars.length * lineRatio));
  const fontSize = Math.max(minFont, Math.min(maxFontSize, rawFit));
  const maxChars = Math.max(1, Math.floor(availH / (fontSize * lineRatio)));
  const renderChars =
    chars.length > maxChars
      ? [...chars.slice(0, Math.max(1, maxChars - 1)), '…']
      : chars;
  const stepY = fontSize * lineRatio;
  const totalH = (renderChars.length - 1) * stepY + fontSize;
  let startY = topY + fontSize;
  if (align === 'center') {
    startY = topY + Math.max(0, (availH - totalH) / 2) + fontSize * 0.88;
  } else if (align === 'bottom') {
    startY = bottomY - (renderChars.length - 1) * stepY - fontSize * 0.16;
  }
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  let y = startY;
  for (const ch of renderChars) {
    ctx.fillText(ch, centerX, y);
    y += stepY;
  }
}

export function drawVerticalTextBlock(
  ctx: WebBookDrawContext,
  text: string,
  rect: { x: number; y: number; w: number; h: number },
  fontSize: number,
  colGap: number,
  lineHeightRatio = 1.24,
  startFromRight = true,
  maxCols?: number,
): number {
  const stepY = fontSize * lineHeightRatio;
  const stepX = fontSize + colGap;
  const availableCols = Math.max(
    1,
    Math.min(maxCols ?? 999, Math.floor(rect.w / stepX)),
  );
  let colIdx = 0;
  let y = rect.y + fontSize;
  const maxY = rect.y + rect.h - fontSize * 0.3;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const chars = Array.from(text);
  for (const ch of chars) {
    if (ch === '\n') {
      colIdx += 1;
      y = rect.y + fontSize;
      if (colIdx >= availableCols) break;
      continue;
    }
    if (y > maxY) {
      colIdx += 1;
      y = rect.y + fontSize;
      if (colIdx >= availableCols) break;
    }
    const cx = startFromRight
      ? rect.x + rect.w - fontSize * 0.55 - colIdx * stepX
      : rect.x + fontSize * 0.55 + colIdx * stepX;
    ctx.fillText(ch, cx, y);
    y += stepY;
  }
  return colIdx + 1;
}

export function wrapHorizontalLines(
  ctx: Pick<WebBookDrawContext, 'measureText'>,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let current = '';
  for (const ch of Array.from(text)) {
    if (ch === '\n') {
      lines.push(current);
      current = '';
      continue;
    }
    const candidate = current + ch;
    if (current && ctx.measureText(candidate).width > maxWidth) {
      lines.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function drawWrappedRichHorizontalLines(
  ctx: WebBookDrawContext,
  spans: readonly BiographyTextSpan[],
  startX: number,
  startY: number,
  maxWidth: number,
  lineStep: number,
  maxY: number,
  normalFont: string,
  boldFont: string,
  normalColor: string,
  boldColor: string,
  options?: {
    pageRefFont?: string;
    pageRefColor?: string;
    dryRun?: boolean;
  },
): number {
  const pageRefFont = options?.pageRefFont;
  const pageRefColor = options?.pageRefColor ?? normalColor;
  const dryRun = Boolean(options?.dryRun);
  let y = startY;
  let lineRuns: Array<{ text: string; bold: boolean; isPageRef: boolean }> = [];
  let lineW = 0;

  const fontFor = (bold: boolean, isPageRef: boolean) =>
    isPageRef && pageRefFont ? pageRefFont : bold ? boldFont : normalFont;
  const colorFor = (bold: boolean, isPageRef: boolean) =>
    isPageRef && pageRefFont ? pageRefColor : bold ? boldColor : normalColor;

  const flushLine = () => {
    if (y > maxY) {
      lineRuns = [];
      lineW = 0;
      return;
    }
    if (!dryRun) {
      let cx = startX;
      ctx.textAlign = 'left';
      for (const run of lineRuns) {
        ctx.font = fontFor(run.bold, run.isPageRef);
        ctx.fillStyle = colorFor(run.bold, run.isPageRef);
        ctx.fillText(run.text, cx, y);
        cx += ctx.measureText(run.text).width;
      }
    }
    y += lineStep;
    lineRuns = [];
    lineW = 0;
  };

  for (const span of spans) {
    const isPageRef = Boolean(span.isPageRef);
    ctx.font = fontFor(span.bold, isPageRef);
    for (const ch of Array.from(span.text)) {
      if (ch === '\n') {
        flushLine();
        if (y > maxY) return y;
        continue;
      }
      const cw = ctx.measureText(ch).width;
      if (lineRuns.length > 0 && lineW + cw > maxWidth) {
        flushLine();
        if (y > maxY) return y;
        ctx.font = fontFor(span.bold, isPageRef);
      }
      const prev = lineRuns[lineRuns.length - 1];
      if (prev && prev.bold === span.bold && prev.isPageRef === isPageRef) {
        prev.text += ch;
      } else {
        lineRuns.push({ text: ch, bold: span.bold, isPageRef });
      }
      lineW += cw;
    }
  }
  if (lineRuns.length > 0 && y <= maxY) {
    flushLine();
  }
  return y;
}

/** 计算竖排 token 序列在给定步进下的总纵向占位（GB/T 15835 §13 共享度量）。 */
export function measureVerticalTokensHeight(
  tokens: readonly VerticalTextToken[],
  stepY: number,
): number {
  return tokens.reduce((sum, token) => sum + token.weight * stepY, 0);
}

/**
 * 按 GB/T 15835 第 13 条在单竖列内绘制文本 token：
 * - 汉字与全角标点直立输出；
 * - 连续阿拉伯数字、外文字母与半角 ASCII 符号合并为一个水平 run 并顺时针旋转 90°。
 */
export function drawVerticalTokensColumn(
  ctx: WebBookDrawContext,
  tokens: readonly VerticalTextToken[],
  cx: number,
  startY: number,
  maxY: number,
  fontSize: number,
  stepY: number,
): number {
  let y = startY;
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token.text === '\n') {
      i += 1;
      continue;
    }
    if (token.sideways) {
      let runText = '';
      let runAdvance = 0;
      while (
        i < tokens.length &&
        tokens[i].sideways &&
        tokens[i].text !== '\n'
      ) {
        const nextAdv = tokens[i].weight * stepY;
        if (runAdvance > 0 && y + runAdvance + nextAdv > maxY) break;
        runText += tokens[i].text;
        runAdvance += nextAdv;
        i += 1;
      }
      if (!runText || y + runAdvance * 0.5 > maxY) break;
      const trimmed = runText.trim();
      if (trimmed) {
        ctx.save();
        if (typeof ctx.translate === 'function' && typeof ctx.rotate === 'function') {
          ctx.translate(cx, y + runAdvance / 2);
          ctx.rotate(Math.PI / 2);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(runText, 0, 0);
        } else {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(runText, cx, y + fontSize * 0.85);
        }
        ctx.restore();
      }
      y += runAdvance;
      continue;
    }

    if (y + fontSize * 0.85 > maxY) break;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(token.text, cx, y + fontSize * 0.85);
    y += stepY;
    i += 1;
  }
  return y;
}

export function drawVerticalRichTextBlock(
  ctx: WebBookDrawContext,
  spans: readonly BiographyTextSpan[],
  rect: { x: number; y: number; w: number; h: number },
  fontSize: number,
  colGap: number,
  lineHeightRatio: number,
  startFromRight: boolean,
  maxCols: number | undefined,
  normalFont: string,
  boldFont: string,
  normalColor: string,
  boldColor: string,
): number {
  const stepY = fontSize * lineHeightRatio;
  const stepX = fontSize + colGap;
  const availableCols = Math.max(
    1,
    Math.min(maxCols ?? 999, Math.floor(rect.w / stepX)),
  );
  let colIdx = 0;
  let y = rect.y;
  const maxY = rect.y + rect.h;

  for (const span of spans) {
    ctx.font = span.bold ? boldFont : normalFont;
    ctx.fillStyle = span.bold ? boldColor : normalColor;
    const tokens = tokenizeVerticalRegisterText(
      mapVerticalRegisterPunctuation(span.text),
    );
    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i];
      if (token.text === '\n') {
        colIdx += 1;
        y = rect.y;
        i += 1;
        if (colIdx >= availableCols) return colIdx;
        continue;
      }
      const nextAdv = token.weight * stepY;
      if (y + nextAdv > maxY && y > rect.y) {
        colIdx += 1;
        y = rect.y;
        if (colIdx >= availableCols) return colIdx;
      }
      const cx = startFromRight
        ? rect.x + rect.w - fontSize * 0.55 - colIdx * stepX
        : rect.x + fontSize * 0.55 + colIdx * stepX;

      if (token.sideways) {
        let runText = '';
        let runAdvance = 0;
        while (
          i < tokens.length &&
          tokens[i].sideways &&
          tokens[i].text !== '\n'
        ) {
          const adv = tokens[i].weight * stepY;
          if (runAdvance > 0 && y + runAdvance + adv > maxY) break;
          runText += tokens[i].text;
          runAdvance += adv;
          i += 1;
        }
        if (runText.trim()) {
          ctx.save();
          if (typeof ctx.translate === 'function' && typeof ctx.rotate === 'function') {
            ctx.translate(cx, y + runAdvance / 2);
            ctx.rotate(Math.PI / 2);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(runText, 0, 0);
          } else {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(runText, cx, y + fontSize * 0.85);
          }
          ctx.restore();
        }
        y += runAdvance;
        continue;
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(token.text, cx, y + fontSize * 0.85);
      y += stepY;
      i += 1;
    }
  }
  return colIdx + 1;
}

export function drawHorizontalParagraphs(
  ctx: WebBookDrawContext,
  paragraphs: string[],
  rect: { x: number; y: number; w: number; h: number },
  fontSize: number,
  lineHeight: number,
  indentPx = 0,
  paraGap = 10,
  align: 'left' | 'center' | 'right' = 'left',
): number {
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  const anchorX =
    align === 'center'
      ? rect.x + rect.w / 2
      : align === 'right'
        ? rect.x + rect.w
        : rect.x;
  let y = rect.y + fontSize;
  const maxY = rect.y + rect.h;

  for (const para of paragraphs) {
    const firstIndent = indentPx > 0 && align === 'left' ? '\u3000\u3000' : '';
    const lines = wrapHorizontalLines(ctx, `${firstIndent}${para}`, rect.w);
    for (const line of lines) {
      if (y > maxY) return y;
      ctx.fillText(line, anchorX, y);
      y += lineHeight;
    }
    y += paraGap;
    if (y > maxY) return y;
  }
  return y;
}

export function drawFishtail(
  ctx: WebBookDrawContext,
  x: number,
  y: number,
  w: number,
  h: number,
  direction: 'up' | 'down',
  filled: boolean,
  ink: string,
  paper: string,
): void {
  ctx.save();
  ctx.beginPath();
  if (direction === 'down') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w / 2, y + h * 0.55);
    ctx.lineTo(x, y + h);
  } else {
    ctx.moveTo(x, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w / 2, y + h * 0.45);
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = filled ? ink : paper;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

export function drawChamferedPlaque(
  ctx: WebBookDrawContext,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  fontPx: number,
): void {
  const cut = Math.max(3, Math.round(Math.min(w, h) * 0.24));
  const traceOct = (
    ox: number,
    oy: number,
    ow: number,
    oh: number,
    oc: number,
  ) => {
    ctx.beginPath();
    ctx.moveTo(ox + oc, oy);
    ctx.lineTo(ox + ow - oc, oy);
    ctx.lineTo(ox + ow, oy + oc);
    ctx.lineTo(ox + ow, oy + oh - oc);
    ctx.lineTo(ox + ow - oc, oy + oh);
    ctx.lineTo(ox + oc, oy + oh);
    ctx.lineTo(ox, oy + oh - oc);
    ctx.lineTo(ox, oy + oc);
    ctx.closePath();
  };
  ctx.save();
  ctx.fillStyle = '#1c1815';
  traceOct(x, y, w, h, cut);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1, Math.round(h * 0.05));
  const inset = Math.max(2, Math.round(h * 0.1));
  traceOct(
    x + inset,
    y + inset,
    w - inset * 2,
    h - inset * 2,
    Math.max(2, cut - 1),
  );
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${fontPx}px ${PDF_HEADING_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}
