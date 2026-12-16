export interface ImageDimensions {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface ExportDrawRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export type PortraitFillMode = 'auto' | 'white' | 'paper';
export type PortraitFitMode = 'contain' | 'cover';

export const PORTRAIT_STAGE_SIZE = 320;
export const PORTRAIT_CROP_DIAMETER = 240;
export const PORTRAIT_EXPORT_SIZE = 512;
export const PORTRAIT_MIN_ZOOM = 0.5;
export const PORTRAIT_MAX_ZOOM = 3;
export const PORTRAIT_DEFAULT_FILL_COLOR = '#F5F3EE';
export const PORTRAIT_WHITE_FILL_COLOR = '#FFFFFF';

const EDGE_SAMPLE_CANVAS_SIZE = 48;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isValidDimensions(
  size: ImageDimensions | null | undefined,
): size is ImageDimensions {
  return Boolean(
    size &&
      Number.isFinite(size.width) &&
      Number.isFinite(size.height) &&
      size.width > 0 &&
      size.height > 0,
  );
}

/**
 * Base scale that fits the entire image inside the crop circle while preserving aspect ratio.
 */
export function computeContainScale(
  size: ImageDimensions | null,
  cropDiameter = PORTRAIT_CROP_DIAMETER,
): number {
  if (!isValidDimensions(size) || cropDiameter <= 0) return 1;
  return Math.min(cropDiameter / size.width, cropDiameter / size.height);
}

/**
 * Scale that fills the entire crop circle without leaving empty margins.
 */
export function computeCoverScale(
  size: ImageDimensions | null,
  cropDiameter = PORTRAIT_CROP_DIAMETER,
): number {
  if (!isValidDimensions(size) || cropDiameter <= 0) return 1;
  return Math.max(cropDiameter / size.width, cropDiameter / size.height);
}

/**
 * Zoom multiplier (relative to `contain` baseline = 1.0) required to fill the crop circle (`cover`).
 */
export function computeCoverZoom(
  size: ImageDimensions | null,
  cropDiameter = PORTRAIT_CROP_DIAMETER,
): number {
  if (!isValidDimensions(size)) return 1;
  const contain = computeContainScale(size, cropDiameter);
  const cover = computeCoverScale(size, cropDiameter);
  if (contain <= 0) return 1;
  return clampPortraitZoom(cover / contain);
}

export function clampPortraitZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Number(clamp(zoom, PORTRAIT_MIN_ZOOM, PORTRAIT_MAX_ZOOM).toFixed(2));
}

/**
 * Allows free 4-way panning even when the photo is smaller than the crop circle,
 * while keeping the image center inside the crop circle (and allowing any edge/corner
 * of a zoomed-in photo to be dragged to the center without losing the photo off-stage).
 */
export function clampPortraitOffset(
  offset: Point,
  zoom: number,
  size: ImageDimensions | null,
  cropDiameter = PORTRAIT_CROP_DIAMETER,
): Point {
  if (!isValidDimensions(size) || cropDiameter <= 0) {
    return { x: 0, y: 0 };
  }
  const effectiveScale = computeContainScale(size, cropDiameter) * zoom;
  const dispW = size.width * effectiveScale;
  const dispH = size.height * effectiveScale;
  const radius = cropDiameter / 2;
  const maxOffsetX = Math.max(radius, dispW / 2);
  const maxOffsetY = Math.max(radius, dispH / 2);
  return {
    x: clamp(offset.x, -maxOffsetX, maxOffsetX),
    y: clamp(offset.y, -maxOffsetY, maxOffsetY),
  };
}

/**
 * Computes the destination rectangle on the square export canvas so zoomed-out margins
 * are rendered with the background fill without relying on negative source coordinates.
 */
export function computeExportDrawRect(
  size: ImageDimensions,
  zoom: number,
  offset: Point,
  cropDiameter = PORTRAIT_CROP_DIAMETER,
  exportSize = PORTRAIT_EXPORT_SIZE,
): ExportDrawRect {
  const effectiveScale = computeContainScale(size, cropDiameter) * zoom;
  const dispW = size.width * effectiveScale;
  const dispH = size.height * effectiveScale;
  const clamped = clampPortraitOffset(offset, zoom, size, cropDiameter);

  const relX = (cropDiameter - dispW) / 2 + clamped.x;
  const relY = (cropDiameter - dispH) / 2 + clamped.y;
  const ratio = exportSize / cropDiameter;

  return {
    dx: relX * ratio,
    dy: relY * ratio,
    dw: dispW * ratio,
    dh: dispH * ratio,
  };
}

function toHexByte(value: number): string {
  return clamp(Math.round(value), 0, 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

/**
 * Samples the top edge and upper left/right border pixels (where ID photo backdrops sit)
 * using 16-level RGB quantization to pick the dominant background color.
 */
export function sampleDominantEdgeColorFromPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    return PORTRAIT_DEFAULT_FILL_COLOR;
  }

  const border = Math.max(1, Math.min(3, Math.floor(Math.min(width, height) * 0.08)));
  const upperHeightLimit = Math.max(border, Math.ceil(height * 0.72));

  const buckets = new Map<
    number,
    { count: number; rSum: number; gSum: number; bSum: number }
  >();

  const recordPixel = (x: number, y: number, weight: number) => {
    const idx = (y * width + x) * 4;
    const alpha = data[idx + 3];
    if (alpha < 128) return;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const entry = buckets.get(key);
    if (entry) {
      entry.count += weight;
      entry.rSum += r * weight;
      entry.gSum += g * weight;
      entry.bSum += b * weight;
    } else {
      buckets.set(key, {
        count: weight,
        rSum: r * weight,
        gSum: g * weight,
        bSum: b * weight,
      });
    }
  };

  for (let y = 0; y < upperHeightLimit; y++) {
    const isTopBand = y < border;
    for (let x = 0; x < width; x++) {
      const isSideBand = x < border || x >= width - border;
      if (!isTopBand && !isSideBand) continue;
      // Extra weight for top-left and top-right corners where solid backdrop is most reliable
      const weight = isTopBand && isSideBand ? 3 : isTopBand ? 2 : 1;
      recordPixel(x, y, weight);
    }
  }

  if (buckets.size === 0) {
    return PORTRAIT_DEFAULT_FILL_COLOR;
  }

  let best = { count: -1, rSum: 0, gSum: 0, bSum: 0 };
  for (const entry of buckets.values()) {
    if (entry.count > best.count) {
      best = entry;
    }
  }

  const r = best.rSum / best.count;
  const g = best.gSum / best.count;
  const b = best.bSum / best.count;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/**
 * Browser helper that downsamples an HTMLImageElement to a small offscreen canvas
 * and extracts its dominant edge backdrop color. Falls back safely if canvas is tainted.
 */
export function sampleImageEdgeColor(img: HTMLImageElement): string {
  try {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return PORTRAIT_DEFAULT_FILL_COLOR;

    const scale = Math.min(
      1,
      EDGE_SAMPLE_CANVAS_SIZE / Math.max(natW, natH),
    );
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return PORTRAIT_DEFAULT_FILL_COLOR;

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    return sampleDominantEdgeColorFromPixels(imageData.data, w, h);
  } catch {
    return PORTRAIT_DEFAULT_FILL_COLOR;
  }
}

export function resolvePortraitFillColor(
  mode: PortraitFillMode,
  autoColor: string,
): string {
  if (mode === 'white') return PORTRAIT_WHITE_FILL_COLOR;
  if (mode === 'paper') return PORTRAIT_DEFAULT_FILL_COLOR;
  return autoColor || PORTRAIT_DEFAULT_FILL_COLOR;
}
