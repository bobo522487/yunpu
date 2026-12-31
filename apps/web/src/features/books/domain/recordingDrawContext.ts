import {
  BOOK_DISPLAY_LIST_VERSION,
  type BookDisplayList,
  type BookDrawContext,
  type BookDrawGradient,
  type DisplayListOp,
  type DisplayListPathCmd,
  type DisplayListTextAlign,
  type DisplayListTextBaseline,
  parseCssCanvasFont,
  roundPt,
} from '@yunpu/book-engine';

/**
 * Web-side specialization of `@yunpu/book-engine`'s DOM-free `BookDrawContext`.
 * Both browser `CanvasRenderingContext2D` and `RecordingDrawContext` satisfy this
 * interface without `as unknown as` casts.
 */
export type WebBookDrawContext = BookDrawContext<
  CanvasImageSource,
  BookDrawGradient,
  CanvasPattern
>;

interface RecordedGradient {
  readonly __recordedGradient: true;
  stops: Array<{ offset: number; color: string }>;
  addColorStop(offset: number, color: string): void;
}

function isRecordedGradient(value: unknown): value is RecordedGradient {
  return (
    typeof value === 'object' &&
    value !== null &&
    '__recordedGradient' in value
  );
}

interface DrawState {
  fillStyle: string | RecordedGradient;
  strokeStyle: string | RecordedGradient;
  font: string;
  lineWidth: number;
  lineDash: number[];
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  globalAlpha: number;
  shadowBlur: number;
  shadowColor: string;
  shadowOffsetY: number;
  tx: number;
  ty: number;
  scaleX: number;
  scaleY: number;
  rotationRad: number;
}

function resolveColorString(
  style: string | RecordedGradient | CanvasGradient | CanvasPattern,
): string | null {
  if (typeof style === 'string') {
    const trimmed = style.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (isRecordedGradient(style)) {
    // Pick the most opaque non-transparent stop for clean flat CMYK print output
    const nonTransparent = style.stops.find(
      (s) => !/transparent|rgba\([^)]*,\s*0(?:\.0+)?\s*\)/i.test(s.color),
    );
    return nonTransparent?.color ?? null;
  }
  return null;
}

function normalizeTextAlign(align: CanvasTextAlign): DisplayListTextAlign {
  if (align === 'center') return 'center';
  if (align === 'right' || align === 'end') return 'right';
  return 'left';
}

function normalizeTextBaseline(
  baseline: CanvasTextBaseline,
): DisplayListTextBaseline {
  if (
    baseline === 'top' ||
    baseline === 'hanging' ||
    baseline === 'middle' ||
    baseline === 'alphabetic' ||
    baseline === 'ideographic' ||
    baseline === 'bottom'
  ) {
    return baseline;
  }
  return 'alphabetic';
}

function rasterizeImageToPngDataUrl(
  image: CanvasImageSource,
  width: number,
  height: number,
): string | null {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) {
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function extractImageRef(image: CanvasImageSource): {
  imageRef: string | null;
  naturalWidth: number;
  naturalHeight: number;
} {
  const candidate = image as {
    currentSrc?: string;
    src?: string;
    naturalWidth?: number;
    naturalHeight?: number;
    width?: number;
    height?: number;
    toDataURL?: (type?: string) => string;
  };

  const naturalWidth = candidate.naturalWidth || candidate.width || 0;
  const naturalHeight = candidate.naturalHeight || candidate.height || 0;
  const rawSrc =
    (typeof candidate.currentSrc === 'string' && candidate.currentSrc) ||
    (typeof candidate.src === 'string' && candidate.src) ||
    '';
  if (rawSrc) {
    if (rawSrc.startsWith('blob:')) {
      const dataUrl = rasterizeImageToPngDataUrl(
        image,
        naturalWidth,
        naturalHeight,
      );
      if (dataUrl) {
        return { imageRef: dataUrl, naturalWidth, naturalHeight };
      }
    }
    return {
      imageRef: rawSrc,
      naturalWidth,
      naturalHeight,
    };
  }
  if (typeof candidate.toDataURL === 'function') {
    try {
      return {
        imageRef: candidate.toDataURL('image/png'),
        naturalWidth: candidate.width || 0,
        naturalHeight: candidate.height || 0,
      };
    } catch {
      return { imageRef: null, naturalWidth: 0, naturalHeight: 0 };
    }
  }
  return { imageRef: null, naturalWidth: 0, naturalHeight: 0 };
}

/**
 * Canvas 2D-compatible recording context (ADR-0152 Slice B).
 *
 * Delegates `measureText` to a real browser 2D context so line breaks, CJK
 * punctuation hanging, diaoxian node widths, and lineage table row heights are
 * 100% identical to online preview and Proof PDF, while recording every drawing
 * call into TrimBox physical `pt` `DisplayListOp` commands.
 */
export class RecordingDrawContext implements WebBookDrawContext {
  private readonly ops: DisplayListOp[] = [];
  private readonly stateStack: DrawState[] = [];
  private currentPath: DisplayListPathCmd[] = [];
  private readonly pxToPt: number;

  private state: DrawState = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '12px "Source Han Serif SC", serif',
    lineWidth: 1,
    lineDash: [],
    textAlign: 'start',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    shadowBlur: 0,
    shadowColor: 'transparent',
    shadowOffsetY: 0,
    tx: 0,
    ty: 0,
    scaleX: 1,
    scaleY: 1,
    rotationRad: 0,
  };

  constructor(
    private readonly measureCtx: Pick<
      CanvasRenderingContext2D,
      'font' | 'measureText'
    >,
    private readonly pixelWidth: number,
    private readonly pixelHeight: number,
    trimWidthPt: number,
    private readonly allowFullBleed = false,
  ) {
    this.pxToPt = pixelWidth > 0 ? trimWidthPt / pixelWidth : 1;
  }

  getOps(): DisplayListOp[] {
    return this.ops;
  }

  private pt(px: number): number {
    return roundPt(px * this.pxToPt);
  }

  private coversFullPage(x: number, y: number, w: number, h: number): boolean {
    return (
      this.allowFullBleed &&
      x <= 1.5 &&
      y <= 1.5 &&
      x + w >= this.pixelWidth - 1.5 &&
      y + h >= this.pixelHeight - 1.5
    );
  }

  get fillStyle(): string | RecordedGradient {
    return this.state.fillStyle;
  }
  set fillStyle(value: string | RecordedGradient | CanvasGradient | CanvasPattern) {
    if (typeof value === 'string' || isRecordedGradient(value)) {
      this.state.fillStyle = value;
    }
  }

  get strokeStyle(): string | RecordedGradient {
    return this.state.strokeStyle;
  }
  set strokeStyle(value: string | RecordedGradient | CanvasGradient | CanvasPattern) {
    if (typeof value === 'string' || isRecordedGradient(value)) {
      this.state.strokeStyle = value;
    }
  }

  get font(): string {
    return this.state.font;
  }
  set font(value: string) {
    this.state.font = value;
    this.measureCtx.font = value;
  }

  get lineWidth(): number {
    return this.state.lineWidth;
  }
  set lineWidth(value: number) {
    if (Number.isFinite(value) && value >= 0) {
      this.state.lineWidth = value;
    }
  }

  get textAlign(): CanvasTextAlign {
    return this.state.textAlign;
  }
  set textAlign(value: CanvasTextAlign) {
    this.state.textAlign = value;
  }

  get textBaseline(): CanvasTextBaseline {
    return this.state.textBaseline;
  }
  set textBaseline(value: CanvasTextBaseline) {
    this.state.textBaseline = value;
  }

  get globalAlpha(): number {
    return this.state.globalAlpha;
  }
  set globalAlpha(value: number) {
    if (Number.isFinite(value)) {
      this.state.globalAlpha = Math.max(0, Math.min(1, value));
    }
  }

  get shadowBlur(): number {
    return this.state.shadowBlur;
  }
  set shadowBlur(value: number) {
    this.state.shadowBlur = value;
  }

  get shadowColor(): string {
    return this.state.shadowColor;
  }
  set shadowColor(value: string) {
    this.state.shadowColor = value;
  }

  get shadowOffsetY(): number {
    return this.state.shadowOffsetY;
  }
  set shadowOffsetY(value: number) {
    this.state.shadowOffsetY = value;
  }

  save(): void {
    this.stateStack.push({
      ...this.state,
      lineDash: [...this.state.lineDash],
    });
    this.ops.push({ op: 'save' });
  }

  restore(): void {
    const prev = this.stateStack.pop();
    if (prev) {
      this.state = prev;
      this.measureCtx.font = prev.font;
    }
    this.ops.push({ op: 'restore' });
  }

  private mapPoint(x: number, y: number): { x: number; y: number } {
    const cos = Math.cos(this.state.rotationRad);
    const sin = Math.sin(this.state.rotationRad);
    const sx = x * this.state.scaleX;
    const sy = y * this.state.scaleY;
    return {
      x: this.state.tx + (sx * cos - sy * sin),
      y: this.state.ty + (sx * sin + sy * cos),
    };
  }

  private uniformScale(): number {
    return (Math.abs(this.state.scaleX) + Math.abs(this.state.scaleY)) / 2;
  }

  translate(dx: number, dy: number): void {
    const cos = Math.cos(this.state.rotationRad);
    const sin = Math.sin(this.state.rotationRad);
    const sdx = dx * this.state.scaleX;
    const sdy = dy * this.state.scaleY;
    this.state.tx += sdx * cos - sdy * sin;
    this.state.ty += sdx * sin + sdy * cos;
  }

  rotate(angleRad: number): void {
    if (!Number.isFinite(angleRad)) return;
    this.state.rotationRad += angleRad;
  }

  scale(sx: number, sy: number): void {
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
    this.state.scaleX *= sx;
    this.state.scaleY *= sy;
  }

  setLineDash(segments: number[]): void {
    this.state.lineDash = Array.isArray(segments)
      ? segments.filter((n) => Number.isFinite(n) && n >= 0)
      : [];
  }

  getLineDash(): number[] {
    return [...this.state.lineDash];
  }

  measureText(text: string): TextMetrics {
    this.measureCtx.font = this.state.font;
    return this.measureCtx.measureText(text);
  }

  createRadialGradient(): RecordedGradient {
    const grad: RecordedGradient = {
      __recordedGradient: true,
      stops: [],
      addColorStop(offset: number, color: string) {
        grad.stops.push({ offset, color });
      },
    };
    return grad;
  }

  beginPath(): void {
    this.currentPath = [];
  }

  closePath(): void {
    this.currentPath.push({ t: 'Z' });
  }

  moveTo(x: number, y: number): void {
    const p = this.mapPoint(x, y);
    this.currentPath.push({ t: 'M', x: this.pt(p.x), y: this.pt(p.y) });
  }

  lineTo(x: number, y: number): void {
    const p = this.mapPoint(x, y);
    this.currentPath.push({ t: 'L', x: this.pt(p.x), y: this.pt(p.y) });
  }

  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void {
    const cp = this.mapPoint(cpx, cpy);
    const p = this.mapPoint(x, y);
    this.currentPath.push({
      t: 'Q',
      cpx: this.pt(cp.x),
      cpy: this.pt(cp.y),
      x: this.pt(p.x),
      y: this.pt(p.y),
    });
  }

  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void {
    const cp1 = this.mapPoint(cp1x, cp1y);
    const cp2 = this.mapPoint(cp2x, cp2y);
    const p = this.mapPoint(x, y);
    this.currentPath.push({
      t: 'C',
      cp1x: this.pt(cp1.x),
      cp1y: this.pt(cp1.y),
      cp2x: this.pt(cp2.x),
      cp2y: this.pt(cp2.y),
      x: this.pt(p.x),
      y: this.pt(p.y),
    });
  }

  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise = false,
  ): void {
    const p = this.mapPoint(x, y);
    this.currentPath.push({
      t: 'A',
      x: this.pt(p.x),
      y: this.pt(p.y),
      r: this.pt(radius * this.uniformScale()),
      startAngle: roundPt(startAngle),
      endAngle: roundPt(endAngle),
      ...(counterclockwise ? { ccw: true } : {}),
    });
  }

  rect(x: number, y: number, w: number, h: number): void {
    const p = this.mapPoint(x, y);
    this.currentPath.push({
      t: 'R',
      x: this.pt(p.x),
      y: this.pt(p.y),
      w: this.pt(w * this.state.scaleX),
      h: this.pt(h * this.state.scaleY),
    });
  }

  roundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    radii?: number | DOMPointInit | Iterable<number | DOMPointInit>,
  ): void {
    let r = 0;
    if (typeof radii === 'number') {
      r = radii;
    } else if (Array.isArray(radii) && typeof radii[0] === 'number') {
      r = radii[0];
    }
    const p = this.mapPoint(x, y);
    this.currentPath.push({
      t: 'RR',
      x: this.pt(p.x),
      y: this.pt(p.y),
      w: this.pt(w * this.state.scaleX),
      h: this.pt(h * this.state.scaleY),
      r: this.pt(r * this.uniformScale()),
    });
  }

  clip(): void {
    if (this.currentPath.length === 0) return;
    this.ops.push({
      op: 'path',
      cmds: [...this.currentPath],
      clip: true,
    });
  }

  fill(): void {
    if (this.currentPath.length === 0) return;
    const fill = resolveColorString(this.state.fillStyle);
    if (!fill) return;
    this.ops.push({
      op: 'path',
      cmds: [...this.currentPath],
      fill,
      ...(this.state.globalAlpha < 1
        ? { alpha: roundPt(this.state.globalAlpha) }
        : {}),
    });
  }

  stroke(): void {
    if (this.currentPath.length === 0) return;
    const stroke = resolveColorString(this.state.strokeStyle);
    if (!stroke) return;
    const s = this.uniformScale();
    const dash =
      this.state.lineDash.length >= 2
        ? this.state.lineDash.map((d) => this.pt(d * s))
        : undefined;
    this.ops.push({
      op: 'path',
      cmds: [...this.currentPath],
      stroke,
      lineWidth: Math.max(0.15, this.pt(this.state.lineWidth * s)),
      ...(dash ? { dash } : {}),
      ...(this.state.globalAlpha < 1
        ? { alpha: roundPt(this.state.globalAlpha) }
        : {}),
    });
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    const fill = resolveColorString(this.state.fillStyle);
    if (!fill) return;
    const p = this.mapPoint(x, y);
    const sw = w * this.state.scaleX;
    const sh = h * this.state.scaleY;
    const extendToBleed = this.coversFullPage(p.x, p.y, sw, sh);
    this.ops.push({
      op: 'rect',
      x: this.pt(p.x),
      y: this.pt(p.y),
      w: this.pt(sw),
      h: this.pt(sh),
      fill,
      ...(this.state.globalAlpha < 1
        ? { alpha: roundPt(this.state.globalAlpha) }
        : {}),
      ...(extendToBleed ? { extendToBleed: true } : {}),
    });
  }

  strokeRect(x: number, y: number, w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    const stroke = resolveColorString(this.state.strokeStyle);
    if (!stroke) return;
    const p = this.mapPoint(x, y);
    const sw = w * this.state.scaleX;
    const sh = h * this.state.scaleY;
    const s = this.uniformScale();
    const dash =
      this.state.lineDash.length >= 2
        ? this.state.lineDash.map((d) => this.pt(d * s))
        : undefined;
    this.ops.push({
      op: 'rect',
      x: this.pt(p.x),
      y: this.pt(p.y),
      w: this.pt(sw),
      h: this.pt(sh),
      stroke,
      lineWidth: Math.max(0.15, this.pt(this.state.lineWidth * s)),
      ...(dash ? { dash } : {}),
      ...(this.state.globalAlpha < 1
        ? { alpha: roundPt(this.state.globalAlpha) }
        : {}),
    });
  }

  fillText(text: string, x: number, y: number, maxWidth?: number): void {
    if (!text) return;
    const fill = resolveColorString(this.state.fillStyle);
    if (!fill) return;
    const parsedFont = parseCssCanvasFont(this.state.font);
    const align = normalizeTextAlign(this.state.textAlign);
    const baseline = normalizeTextBaseline(this.state.textBaseline);

    const p = this.mapPoint(x, y);
    const s = this.uniformScale();
    const rotateDeg = roundPt((this.state.rotationRad * 180) / Math.PI);

    this.ops.push({
      op: 'text',
      text,
      x: this.pt(p.x),
      y: this.pt(p.y),
      fontRole: parsedFont.fontRole,
      fontSizePt: Math.max(2, this.pt(parsedFont.fontSizePx * s)),
      ...(parsedFont.bold ? { bold: true } : {}),
      ...(parsedFont.italic ? { italic: true } : {}),
      fill,
      ...(align !== 'left' ? { align } : {}),
      ...(baseline !== 'alphabetic' ? { baseline } : {}),
      ...(maxWidth !== undefined && Number.isFinite(maxWidth)
        ? { maxWidthPt: this.pt(maxWidth * s) }
        : {}),
      ...(this.state.globalAlpha < 1
        ? { alpha: roundPt(this.state.globalAlpha) }
        : {}),
      ...(Math.abs(rotateDeg) > 0.01 ? { rotateDeg } : {}),
    });
  }

  drawImage(image: CanvasImageSource, ...args: number[]): void {
    const { imageRef, naturalWidth, naturalHeight } = extractImageRef(image);
    if (!imageRef) return;

    let sx: number | undefined;
    let sy: number | undefined;
    let sw: number | undefined;
    let sh: number | undefined;
    let dx: number;
    let dy: number;
    let dw = naturalWidth;
    let dh = naturalHeight;

    if (args.length === 2) {
      [dx, dy] = args as [number, number];
    } else if (args.length === 4) {
      [dx, dy, dw, dh] = args as [number, number, number, number];
    } else if (args.length >= 8) {
      [sx, sy, sw, sh, dx, dy, dw, dh] = args as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
    } else {
      return;
    }

    if (dw <= 0 || dh <= 0) return;
    const p = this.mapPoint(dx, dy);
    const swScaled = dw * this.state.scaleX;
    const shScaled = dh * this.state.scaleY;
    const extendToBleed = this.coversFullPage(p.x, p.y, swScaled, shScaled);
    this.ops.push({
      op: 'image',
      imageRef,
      x: this.pt(p.x),
      y: this.pt(p.y),
      w: this.pt(swScaled),
      h: this.pt(shScaled),
      ...(sx !== undefined &&
      sy !== undefined &&
      sw !== undefined &&
      sh !== undefined
        ? {
            sx: roundPt(sx),
            sy: roundPt(sy),
            sw: roundPt(sw),
            sh: roundPt(sh),
          }
        : {}),
      ...(this.state.globalAlpha < 1
        ? { alpha: roundPt(this.state.globalAlpha) }
        : {}),
      ...(extendToBleed ? { extendToBleed: true } : {}),
    });
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

/**
 * Compresses a `BookDisplayList` to gzip + base64 in the browser using the
 * native `CompressionStream('gzip')` API (falls back to plain UTF-8 base64
 * when `CompressionStream` is unavailable; server accepts both).
 */
export async function compressDisplayListToBase64(
  displayList: BookDisplayList,
): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(displayList));
  if (typeof CompressionStream === 'function') {
    try {
      const stream = new CompressionStream('gzip');
      const writer = stream.writable.getWriter();
      const writePromise = writer.write(jsonBytes).then(() => writer.close());
      const reader = stream.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          total += value.byteLength;
        }
      }
      await writePromise;
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return uint8ArrayToBase64(merged);
    } catch {
      // Fall back to plain UTF-8 base64 if CompressionStream fails
    }
  }
  return uint8ArrayToBase64(jsonBytes);
}

export function createEmptyDisplayList(
  trimWidthMm: number,
  trimHeightMm: number,
): BookDisplayList {
  return {
    version: BOOK_DISPLAY_LIST_VERSION,
    trimWidthMm,
    trimHeightMm,
    pages: [],
  };
}
