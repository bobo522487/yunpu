import { describe, expect, it } from 'vitest';
import {
  PORTRAIT_ASPECT_HEIGHT,
  PORTRAIT_ASPECT_RATIO,
  PORTRAIT_ASPECT_WIDTH,
  PORTRAIT_AVATAR_IMG_CLASS,
  PORTRAIT_CIRCLE_VERTICAL_POSITION,
  PORTRAIT_EXPORT_HEIGHT,
  PORTRAIT_EXPORT_WIDTH,
  PORTRAIT_MIN_CROP_WIDTH,
  PORTRAIT_PRINT_PX_HEIGHT,
  PORTRAIT_PRINT_PX_WIDTH,
  clampCropRect,
  computeCircleMaskInRect,
  computeExportSourceRect,
  computeInitialCropRect,
  computeMaxCropWidth,
  computeStageImageSize,
  moveCropRect,
  resizeCropRect,
  scaleCropRectCentered,
} from './portraitCropMath';

describe('portraitCropMath (25×35mm / 5:7 dual-mask contract)', () => {
  describe('constants & export dimensions', () => {
    it('matches standard one-inch 25×35mm (5:7) ratio and 2× 300-DPI export size', () => {
      expect(PORTRAIT_ASPECT_WIDTH).toBe(25);
      expect(PORTRAIT_ASPECT_HEIGHT).toBe(35);
      expect(PORTRAIT_ASPECT_RATIO).toBeCloseTo(5 / 7, 10);
      expect(PORTRAIT_PRINT_PX_WIDTH).toBe(295);
      expect(PORTRAIT_PRINT_PX_HEIGHT).toBe(413);
      expect(PORTRAIT_EXPORT_WIDTH).toBe(590);
      expect(PORTRAIT_EXPORT_HEIGHT).toBe(826);
      expect(PORTRAIT_EXPORT_WIDTH / PORTRAIT_EXPORT_HEIGHT).toBeCloseTo(
        PORTRAIT_ASPECT_RATIO,
        10,
      );
      expect(PORTRAIT_CIRCLE_VERTICAL_POSITION).toBe(0.25);
      expect(PORTRAIT_AVATAR_IMG_CLASS).toContain('object-[50%_25%]');
    });
  });

  describe('computeStageImageSize', () => {
    it('fits wide landscape and tall portrait images inside stage bounds preserving aspect ratio', () => {
      expect(computeStageImageSize({ width: 1200, height: 800 }, 520, 360)).toEqual({
        width: 520,
        height: 347,
      });
      expect(computeStageImageSize({ width: 590, height: 826 }, 520, 360)).toEqual({
        width: 257,
        height: 360,
      });
    });

    it('returns zero size for invalid dimensions', () => {
      expect(computeStageImageSize(null)).toEqual({ width: 0, height: 0 });
      expect(computeStageImageSize({ width: 0, height: 100 })).toEqual({
        width: 0,
        height: 0,
      });
    });
  });

  describe('computeInitialCropRect', () => {
    it('centers a 90% inscribed 5:7 crop box on a landscape image', () => {
      const display = { width: 520, height: 350 };
      const rect = computeInitialCropRect(display);
      const maxW = computeMaxCropWidth(display); // 350 * 5/7 = 250
      expect(maxW).toBeCloseTo(250, 6);
      expect(rect.width).toBeCloseTo(225, 6);
      expect(rect.height).toBeCloseTo(315, 6);
      expect(rect.width / rect.height).toBeCloseTo(5 / 7, 10);
      expect(rect.x + rect.width / 2).toBeCloseTo(display.width / 2, 6);
      expect(rect.y + rect.height / 2).toBeCloseTo(display.height / 2, 6);
    });

    it('frames 100% when the source image is already in 25×35mm (5:7) ratio', () => {
      const display = { width: 250, height: 350 };
      const rect = computeInitialCropRect(display);
      expect(rect.x).toBeCloseTo(0, 6);
      expect(rect.y).toBeCloseTo(0, 6);
      expect(rect.width).toBeCloseTo(250, 6);
      expect(rect.height).toBeCloseTo(350, 6);
    });
  });

  describe('moveCropRect & clampCropRect', () => {
    const display = { width: 500, height: 350 };
    const initial = { x: 150, y: 35, width: 200, height: 280 };

    it('moves freely within bounds and clamps at all 4 edges', () => {
      expect(moveCropRect(initial, 40, -20, display)).toEqual({
        x: 190,
        y: 15,
        width: 200,
        height: 280,
      });
      expect(moveCropRect(initial, -500, -500, display)).toEqual({
        x: 0,
        y: 0,
        width: 200,
        height: 280,
      });
      expect(moveCropRect(initial, 500, 500, display)).toEqual({
        x: 300,
        y: 70,
        width: 200,
        height: 280,
      });
    });

    it('enforces minimum crop width and 5:7 aspect ratio on clamp', () => {
      const clamped = clampCropRect(
        { x: -10, y: 400, width: 10, height: 10 },
        display,
      );
      expect(clamped.width).toBe(PORTRAIT_MIN_CROP_WIDTH);
      expect(clamped.height).toBeCloseTo(
        PORTRAIT_MIN_CROP_WIDTH / PORTRAIT_ASPECT_RATIO,
        6,
      );
      expect(clamped.x).toBe(0);
      expect(clamped.y + clamped.height).toBeCloseTo(display.height, 6);
    });
  });

  describe('resizeCropRect (4 corner handles with locked opposite anchor & 5:7 ratio)', () => {
    const display = { width: 500, height: 350 };
    const start = { x: 150, y: 35, width: 150, height: 210 };

    it('resizes from SE keeping NW corner anchored', () => {
      const next = resizeCropRect(start, 'se', 50, 0, display);
      expect(next.x).toBeCloseTo(start.x, 6);
      expect(next.y).toBeCloseTo(start.y, 6);
      expect(next.width).toBeCloseTo(200, 6);
      expect(next.height).toBeCloseTo(280, 6);
    });

    it('resizes from NW keeping SE corner anchored', () => {
      const next = resizeCropRect(start, 'nw', -25, 0, display);
      expect(next.x + next.width).toBeCloseTo(start.x + start.width, 6);
      expect(next.y + next.height).toBeCloseTo(start.y + start.height, 6);
      expect(next.width).toBeCloseTo(175, 6);
      expect(next.height).toBeCloseTo(245, 6);
    });

    it('resizes from NE keeping SW corner anchored', () => {
      const next = resizeCropRect(start, 'ne', 20, 0, display);
      expect(next.x).toBeCloseTo(start.x, 6);
      expect(next.y + next.height).toBeCloseTo(start.y + start.height, 6);
      expect(next.width).toBeCloseTo(170, 6);
      expect(next.height).toBeCloseTo(238, 6);
    });

    it('resizes from SW keeping NE corner anchored', () => {
      const next = resizeCropRect(start, 'sw', -50, 0, display);
      expect(next.x + next.width).toBeCloseTo(start.x + start.width, 6);
      expect(next.y).toBeCloseTo(start.y, 6);
      expect(next.width).toBeCloseTo(200, 6);
      expect(next.height).toBeCloseTo(280, 6);
    });

    it('never collapses below minimum width or overflows stage bounds', () => {
      const shrunk = resizeCropRect(start, 'se', -500, -500, display);
      expect(shrunk.width).toBe(PORTRAIT_MIN_CROP_WIDTH);
      expect(shrunk.width / shrunk.height).toBeCloseTo(5 / 7, 10);

      const expanded = resizeCropRect(start, 'se', 999, 999, display);
      expect(expanded.x + expanded.width).toBeLessThanOrEqual(display.width + 1e-6);
      expect(expanded.y + expanded.height).toBeLessThanOrEqual(display.height + 1e-6);
      expect(expanded.width / expanded.height).toBeCloseTo(5 / 7, 10);
    });
  });

  describe('scaleCropRectCentered', () => {
    it('scales around center while preserving 5:7 ratio and bounds', () => {
      const display = { width: 500, height: 350 };
      const start = { x: 150, y: 35, width: 150, height: 210 };
      const grown = scaleCropRectCentered(start, 1.2, display);
      expect(grown.width).toBeCloseTo(180, 6);
      expect(grown.height).toBeCloseTo(252, 6);
      expect(grown.x + grown.width / 2).toBeCloseTo(start.x + start.width / 2, 6);
      expect(grown.y + grown.height / 2).toBeCloseTo(start.y + start.height / 2, 6);
    });
  });

  describe('computeCircleMaskInRect (upper-aligned 25% inscribed circle)', () => {
    it('matches CSS object-cover object-[50%_25%] exactly', () => {
      const rect = { x: 100, y: 40, width: 200, height: 280 };
      const circle = computeCircleMaskInRect(rect);
      // extraHeight = 280 - 200 = 80; topOffset = 0.25 * 80 = 20; radius = 100
      expect(circle.radius).toBe(100);
      expect(circle.cx).toBe(200);
      expect(circle.cy).toBe(40 + 20 + 100);
      // Top margin inside rect is 20px (7.14%), bottom margin is 60px (21.43%)
      expect(circle.cy - circle.radius - rect.y).toBeCloseTo(20, 6);
      expect(rect.y + rect.height - (circle.cy + circle.radius)).toBeCloseTo(60, 6);
    });
  });

  describe('computeExportSourceRect', () => {
    it('maps stage display coordinates accurately back to natural image pixels', () => {
      const display = { width: 500, height: 350 };
      const natural = { width: 1000, height: 700 };
      const crop = { x: 125, y: 35, width: 200, height: 280 };
      const source = computeExportSourceRect(crop, display, natural);
      expect(source).toEqual({ sx: 250, sy: 70, sw: 400, sh: 560 });
      expect(source.sw / source.sh).toBeCloseTo(5 / 7, 10);
    });
  });
});
