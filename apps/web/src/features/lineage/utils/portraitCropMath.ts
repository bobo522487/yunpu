/**
 * Pure geometry helpers for the one-inch (25×35mm / 5:7) dual-mask portrait cropper.
 *
 * Contract (ADR-0237):
 * - Exported portrait is a single 5:7 vertical rectangle (590×826 px, 2× of 295×413 @ 300 DPI)
 *   used directly by printed genealogy books (`aspect-[5/7]`).
 * - Web circular avatars render the same image via `PORTRAIT_AVATAR_IMG_CLASS`
 *   (`object-cover object-[50%_25%]`), which extracts the exact inscribed circle whose top edge
 *   sits at `PORTRAIT_CIRCLE_VERTICAL_POSITION * (rect.height - rect.width)` inside the 5:7 box.
 */

export const PORTRAIT_ASPECT_WIDTH = 25;
export const PORTRAIT_ASPECT_HEIGHT = 35;
export const PORTRAIT_ASPECT_RATIO =
  PORTRAIT_ASPECT_WIDTH / PORTRAIT_ASPECT_HEIGHT; // 5 / 7

/** 300 DPI reference pixel size for a 25×35mm one-inch ID photo. */
export const PORTRAIT_PRINT_PX_WIDTH = 295;
export const PORTRAIT_PRINT_PX_HEIGHT = 413;

/** 2× high-DPI export pixel size (exact 5:7 / 25×35mm ratio). */
export const PORTRAIT_EXPORT_WIDTH = PORTRAIT_PRINT_PX_WIDTH * 2; // 590
export const PORTRAIT_EXPORT_HEIGHT = PORTRAIT_PRINT_PX_HEIGHT * 2; // 826

/**
 * Vertical position ratio of the inscribed circular web avatar inside the 5:7 rectangle.
 * Matches CSS `object-position: 50% 25%` (`object-[50%_25%]`) to the sub-pixel:
 * top margin = 0.25 * (h - w) ≈ 7.14% of rect height, bottom margin ≈ 21.43%.
 */
export const PORTRAIT_CIRCLE_VERTICAL_POSITION = 0.25;

/** Shared Tailwind class for every circular web avatar `<img>` to stay 1:1 with the cropper mask. */
export const PORTRAIT_AVATAR_IMG_CLASS =
  'w-full h-full object-cover object-[50%_25%]';

/** Default stage bounding box for fitting the full source image. */
export const PORTRAIT_STAGE_MAX_WIDTH = 520;
export const PORTRAIT_STAGE_MAX_HEIGHT = 360;

/** Minimum crop box width in stage display pixels. */
export const PORTRAIT_MIN_CROP_WIDTH = 48;

export const PORTRAIT_WHITE_FILL_COLOR = '#FFFFFF';

export interface PortraitSize {
  width: number;
  height: number;
}

export interface PortraitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PortraitCircleMask {
  cx: number;
  cy: number;
  radius: number;
}

export interface PortraitExportSourceRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export type PortraitCropHandle = 'nw' | 'ne' | 'sw' | 'se';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isValidSize(size: PortraitSize | null | undefined): size is PortraitSize {
  return Boolean(
    size &&
      Number.isFinite(size.width) &&
      Number.isFinite(size.height) &&
      size.width > 0 &&
      size.height > 0,
  );
}

/**
 * Fit the full source image inside `[maxWidth, maxHeight]` while preserving its aspect ratio.
 */
export function computeStageImageSize(
  naturalSize: PortraitSize | null,
  maxWidth: number = PORTRAIT_STAGE_MAX_WIDTH,
  maxHeight: number = PORTRAIT_STAGE_MAX_HEIGHT,
): PortraitSize {
  if (!isValidSize(naturalSize) || maxWidth <= 0 || maxHeight <= 0) {
    return { width: 0, height: 0 };
  }
  const scale = Math.min(
    maxWidth / naturalSize.width,
    maxHeight / naturalSize.height,
  );
  return {
    width: Math.max(1, Math.round(naturalSize.width * scale)),
    height: Math.max(1, Math.round(naturalSize.height * scale)),
  };
}

/**
 * Compute the maximum 5:7 rectangle width that fits inside `displaySize`.
 */
export function computeMaxCropWidth(displaySize: PortraitSize): number {
  if (!isValidSize(displaySize)) return 0;
  return Math.min(
    displaySize.width,
    displaySize.height * PORTRAIT_ASPECT_RATIO,
  );
}

/**
 * Compute the initial centered 5:7 crop box inside the displayed image.
 * If the image is already ~5:7 (e.g. re-opening an existing cropped avatar), frame 100%;
 * otherwise give a subtle 90% framing inset so the 4 corner handles are immediately obvious.
 */
export function computeInitialCropRect(displaySize: PortraitSize): PortraitRect {
  if (!isValidSize(displaySize)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const maxWidth = computeMaxCropWidth(displaySize);
  const imageAspect = displaySize.width / displaySize.height;
  const isAlreadyTargetAspect =
    Math.abs(imageAspect - PORTRAIT_ASPECT_RATIO) < 0.02;
  const fillRatio = isAlreadyTargetAspect ? 1 : 0.9;
  const width = Math.min(
    maxWidth,
    Math.max(Math.min(PORTRAIT_MIN_CROP_WIDTH, maxWidth), maxWidth * fillRatio),
  );
  const height = width / PORTRAIT_ASPECT_RATIO;
  return {
    x: (displaySize.width - width) / 2,
    y: (displaySize.height - height) / 2,
    width,
    height,
  };
}

/**
 * Clamp any candidate crop rectangle to stay strictly within `displaySize` with locked 5:7 ratio.
 */
export function clampCropRect(
  rect: PortraitRect,
  displaySize: PortraitSize,
): PortraitRect {
  if (!isValidSize(displaySize)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const maxWidth = computeMaxCropWidth(displaySize);
  const minWidth = Math.min(PORTRAIT_MIN_CROP_WIDTH, maxWidth);
  const width = clamp(rect.width, minWidth, maxWidth);
  const height = width / PORTRAIT_ASPECT_RATIO;
  const x = clamp(rect.x, 0, Math.max(0, displaySize.width - width));
  const y = clamp(rect.y, 0, Math.max(0, displaySize.height - height));
  return { x, y, width, height };
}

/**
 * Translate the crop box by `(dx, dy)` in stage display pixels, clamped within `displaySize`.
 */
export function moveCropRect(
  startRect: PortraitRect,
  dx: number,
  dy: number,
  displaySize: PortraitSize,
): PortraitRect {
  if (!isValidSize(displaySize)) return startRect;
  const x = clamp(
    startRect.x + dx,
    0,
    Math.max(0, displaySize.width - startRect.width),
  );
  const y = clamp(
    startRect.y + dy,
    0,
    Math.max(0, displaySize.height - startRect.height),
  );
  return {
    x,
    y,
    width: startRect.width,
    height: startRect.height,
  };
}

/**
 * Resize the crop box from one of its 4 corner handles while keeping the opposite corner
 * anchored and strictly preserving the 5:7 (25×35mm) aspect ratio.
 */
export function resizeCropRect(
  startRect: PortraitRect,
  handle: PortraitCropHandle,
  dx: number,
  dy: number,
  displaySize: PortraitSize,
): PortraitRect {
  if (!isValidSize(displaySize)) return startRect;

  const aspect = PORTRAIT_ASPECT_RATIO;
  let anchorX: number;
  let anchorY: number;
  let rawWidthX: number;
  let rawWidthY: number;
  let maxWidth: number;

  switch (handle) {
    case 'se':
      anchorX = startRect.x;
      anchorY = startRect.y;
      rawWidthX = startRect.width + dx;
      rawWidthY = (startRect.height + dy) * aspect;
      maxWidth = Math.min(
        displaySize.width - anchorX,
        (displaySize.height - anchorY) * aspect,
      );
      break;
    case 'nw':
      anchorX = startRect.x + startRect.width;
      anchorY = startRect.y + startRect.height;
      rawWidthX = startRect.width - dx;
      rawWidthY = (startRect.height - dy) * aspect;
      maxWidth = Math.min(anchorX, anchorY * aspect);
      break;
    case 'ne':
      anchorX = startRect.x;
      anchorY = startRect.y + startRect.height;
      rawWidthX = startRect.width + dx;
      rawWidthY = (startRect.height - dy) * aspect;
      maxWidth = Math.min(displaySize.width - anchorX, anchorY * aspect);
      break;
    case 'sw':
      anchorX = startRect.x + startRect.width;
      anchorY = startRect.y;
      rawWidthX = startRect.width - dx;
      rawWidthY = (startRect.height + dy) * aspect;
      maxWidth = Math.min(anchorX, (displaySize.height - anchorY) * aspect);
      break;
  }

  const candidateWidth =
    Math.abs(dx) >= Math.abs(dy * aspect) ? rawWidthX : rawWidthY;
  const minWidth = Math.min(PORTRAIT_MIN_CROP_WIDTH, maxWidth);
  const width = clamp(candidateWidth, minWidth, maxWidth);
  const height = width / aspect;

  switch (handle) {
    case 'se':
      return { x: anchorX, y: anchorY, width, height };
    case 'nw':
      return { x: anchorX - width, y: anchorY - height, width, height };
    case 'ne':
      return { x: anchorX, y: anchorY - height, width, height };
    case 'sw':
      return { x: anchorX - width, y: anchorY, width, height };
  }
}

/**
 * Scale the crop box around its center by `scaleFactor` (for keyboard `+`/`-` adjustments).
 */
export function scaleCropRectCentered(
  rect: PortraitRect,
  scaleFactor: number,
  displaySize: PortraitSize,
): PortraitRect {
  if (!isValidSize(displaySize) || !Number.isFinite(scaleFactor) || scaleFactor <= 0) {
    return rect;
  }
  const maxWidth = computeMaxCropWidth(displaySize);
  const minWidth = Math.min(PORTRAIT_MIN_CROP_WIDTH, maxWidth);
  const nextWidth = clamp(rect.width * scaleFactor, minWidth, maxWidth);
  const nextHeight = nextWidth / PORTRAIT_ASPECT_RATIO;
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  return clampCropRect(
    {
      x: centerX - nextWidth / 2,
      y: centerY - nextHeight / 2,
      width: nextWidth,
      height: nextHeight,
    },
    displaySize,
  );
}

/**
 * Compute the inscribed circular mask inside `rect` matching CSS `object-[50%_25%]`.
 */
export function computeCircleMaskInRect(rect: PortraitRect): PortraitCircleMask {
  const radius = rect.width / 2;
  const extraHeight = Math.max(0, rect.height - rect.width);
  const topOffset = extraHeight * PORTRAIT_CIRCLE_VERTICAL_POSITION;
  return {
    cx: rect.x + radius,
    cy: rect.y + topOffset + radius,
    radius,
  };
}

/**
 * Map a stage-coordinate `cropRect` back to natural source image pixel coordinates
 * for exact WYSIWYG `canvas.drawImage(img, sx, sy, sw, sh, 0, 0, exportW, exportH)`.
 */
export function computeExportSourceRect(
  cropRect: PortraitRect,
  displaySize: PortraitSize,
  naturalSize: PortraitSize,
): PortraitExportSourceRect {
  if (!isValidSize(displaySize) || !isValidSize(naturalSize)) {
    return { sx: 0, sy: 0, sw: 0, sh: 0 };
  }
  const scaleX = naturalSize.width / displaySize.width;
  const scaleY = naturalSize.height / displaySize.height;
  const sx = clamp(cropRect.x * scaleX, 0, naturalSize.width);
  const sy = clamp(cropRect.y * scaleY, 0, naturalSize.height);
  const sw = clamp(cropRect.width * scaleX, 1, naturalSize.width - sx);
  const sh = clamp(cropRect.height * scaleY, 1, naturalSize.height - sy);
  return { sx, sy, sw, sh };
}
