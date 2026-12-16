import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PORTRAIT_CROP_DIAMETER,
  PORTRAIT_DEFAULT_FILL_COLOR,
  PORTRAIT_EXPORT_SIZE,
  PORTRAIT_MAX_ZOOM,
  PORTRAIT_MIN_ZOOM,
  PORTRAIT_WHITE_FILL_COLOR,
  clampPortraitOffset,
  clampPortraitZoom,
  computeContainScale,
  computeCoverScale,
  computeCoverZoom,
  computeExportDrawRect,
  resolvePortraitFillColor,
  sampleDominantEdgeColorFromPixels,
  sampleImageEdgeColor,
} from './portraitCropMath';

function makeSolidRgba(
  width: number,
  height: number,
  rgba: [number, number, number, number],
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  return data;
}

describe('portraitCropMath', () => {
  describe('scale & zoom calculations', () => {
    it('fits an entire vertical ID photo inside the crop circle at contain baseline', () => {
      const idPhoto = { width: 295, height: 413 };
      const containScale = computeContainScale(idPhoto, 240);
      const coverScale = computeCoverScale(idPhoto, 240);

      expect(containScale).toBeCloseTo(240 / 413, 6);
      expect(idPhoto.height * containScale).toBeCloseTo(240, 6);
      expect(idPhoto.width * containScale).toBeLessThan(240);

      expect(coverScale).toBeCloseTo(240 / 295, 6);
      expect(computeCoverZoom(idPhoto, 240)).toBeCloseTo(413 / 295, 2);
    });

    it('clamps cover zoom for extreme panoramas and handles invalid dimensions', () => {
      expect(computeContainScale({ width: 0, height: 100 })).toBe(1);
      expect(computeCoverScale({ width: -10, height: 100 })).toBe(1);
      expect(computeCoverZoom({ width: 1200, height: 200 })).toBe(
        PORTRAIT_MAX_ZOOM,
      );
      expect(computeCoverZoom({ width: 320, height: 320 })).toBe(1);
    });

    it('clamps zoom to [0.5, 3.0] with 2-decimal precision', () => {
      expect(clampPortraitZoom(0.1)).toBe(PORTRAIT_MIN_ZOOM);
      expect(clampPortraitZoom(5.5)).toBe(PORTRAIT_MAX_ZOOM);
      expect(clampPortraitZoom(0.754)).toBe(0.75);
      expect(clampPortraitZoom(1.336)).toBe(1.34);
    });
  });

  describe('clampPortraitOffset (free 4-way panning with center-in-circle safety)', () => {
    it('allows horizontal and vertical panning on a vertical ID photo at 1.0x contain', () => {
      const idPhoto = { width: 295, height: 413 };
      const panned = clampPortraitOffset(
        { x: 60, y: -45 },
        1,
        idPhoto,
        PORTRAIT_CROP_DIAMETER,
      );
      expect(panned).toEqual({ x: 60, y: -45 });
    });

    it('keeps a zoomed-out photo center inside the crop circle radius so it cannot be lost off-stage', () => {
      const square = { width: 320, height: 320 };
      const radius = PORTRAIT_CROP_DIAMETER / 2;
      const clamped = clampPortraitOffset(
        { x: 500, y: -500 },
        0.5,
        square,
        PORTRAIT_CROP_DIAMETER,
      );
      expect(clamped).toEqual({ x: radius, y: -radius });
    });

    it('allows panning all the way to image edges when zoomed in beyond the crop circle', () => {
      const square = { width: 400, height: 400 };
      // At zoom 2.5, dispW = 240 * 2.5 = 600, so maxOffset = 300
      const clamped = clampPortraitOffset(
        { x: 350, y: -280 },
        2.5,
        square,
        240,
      );
      expect(clamped).toEqual({ x: 300, y: -280 });
    });

    it('returns origin when image dimensions are missing', () => {
      expect(clampPortraitOffset({ x: 40, y: 40 }, 1, null)).toEqual({
        x: 0,
        y: 0,
      });
    });
  });

  describe('computeExportDrawRect (WYSIWYG 512px export geometry)', () => {
    it('fills the entire 512x512 canvas for a centered square image at 1.0x', () => {
      const rect = computeExportDrawRect(
        { width: 512, height: 512 },
        1,
        { x: 0, y: 0 },
        240,
        PORTRAIT_EXPORT_SIZE,
      );
      expect(rect).toEqual({ dx: 0, dy: 0, dw: 512, dh: 512 });
    });

    it('centers a 0.5x zoomed-out square image with symmetric 128px margins', () => {
      const rect = computeExportDrawRect(
        { width: 512, height: 512 },
        0.5,
        { x: 0, y: 0 },
        240,
        512,
      );
      expect(rect).toEqual({ dx: 128, dy: 128, dw: 256, dh: 256 });
    });

    it('preserves aspect ratio and offset for a panned vertical ID photo', () => {
      // 200x400 at contain (240): dispW = 120, dispH = 240
      // offset.x = +30 => relX = (240 - 120)/2 + 30 = 90 => dx = 90 * (512 / 240) = 192
      const rect = computeExportDrawRect(
        { width: 200, height: 400 },
        1,
        { x: 30, y: 0 },
        240,
        512,
      );
      expect(rect.dx).toBeCloseTo(192, 6);
      expect(rect.dy).toBeCloseTo(0, 6);
      expect(rect.dw).toBeCloseTo(256, 6);
      expect(rect.dh).toBeCloseTo(512, 6);
    });
  });

  describe('edge dominant color sampling & fill mode resolution', () => {
    it('samples a blue ID photo backdrop even when the bottom has dark clothing', () => {
      const w = 24;
      const h = 32;
      // Classic blue ID backdrop (#2B6CB0 -> 43, 108, 176)
      const data = makeSolidRgba(w, h, [43, 108, 176, 255]);
      // Paint bottom 25% dark suit (#1A1A1A)
      for (let y = Math.floor(h * 0.75); y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          data[idx] = 26;
          data[idx + 1] = 26;
          data[idx + 2] = 26;
          data[idx + 3] = 255;
        }
      }
      expect(sampleDominantEdgeColorFromPixels(data, w, h)).toBe('#2B6CB0');
    });

    it('falls back to warm paper gray when pixels are fully transparent or empty', () => {
      const transparent = makeSolidRgba(16, 16, [0, 0, 0, 0]);
      expect(sampleDominantEdgeColorFromPixels(transparent, 16, 16)).toBe(
        PORTRAIT_DEFAULT_FILL_COLOR,
      );
      expect(sampleDominantEdgeColorFromPixels(new Uint8ClampedArray(), 0, 0)).toBe(
        PORTRAIT_DEFAULT_FILL_COLOR,
      );
    });

    it('resolves fill mode presets cleanly', () => {
      expect(resolvePortraitFillColor('auto', '#D8E6F3')).toBe('#D8E6F3');
      expect(resolvePortraitFillColor('auto', '')).toBe(
        PORTRAIT_DEFAULT_FILL_COLOR,
      );
      expect(resolvePortraitFillColor('white', '#D8E6F3')).toBe(
        PORTRAIT_WHITE_FILL_COLOR,
      );
      expect(resolvePortraitFillColor('paper', '#D8E6F3')).toBe(
        PORTRAIT_DEFAULT_FILL_COLOR,
      );
    });
  });

  describe('sampleImageEdgeColor (browser wrapper & CORS fallback)', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('falls back to warm paper gray when canvas getImageData throws a SecurityError (tainted CORS)', () => {
      const fakeCtx = {
        drawImage: vi.fn(),
        getImageData: vi.fn(() => {
          throw new Error('The canvas has been tainted by cross-origin data.');
        }),
      };
      vi.stubGlobal('document', {
        createElement: vi.fn(() => ({
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
        })),
      });

      const fakeImg = { naturalWidth: 300, naturalHeight: 400 } as HTMLImageElement;
      expect(sampleImageEdgeColor(fakeImg)).toBe(PORTRAIT_DEFAULT_FILL_COLOR);
      expect(fakeCtx.getImageData).toHaveBeenCalledOnce();
    });

    it('returns the sampled dominant edge hex color when canvas succeeds', () => {
      const w = 36;
      const h = 48;
      const rgba = makeSolidRgba(w, h, [216, 40, 40, 255]); // Red ID photo backdrop #D82828
      const fakeCtx = {
        drawImage: vi.fn(),
        getImageData: vi.fn(() => ({ data: rgba })),
      };
      vi.stubGlobal('document', {
        createElement: vi.fn(() => ({
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
        })),
      });

      const fakeImg = { naturalWidth: 300, naturalHeight: 400 } as HTMLImageElement;
      expect(sampleImageEdgeColor(fakeImg)).toBe('#D82828');
    });

    it('falls back cleanly when image has zero dimensions', () => {
      const fakeImg = { naturalWidth: 0, naturalHeight: 0, width: 0, height: 0 } as HTMLImageElement;
      expect(sampleImageEdgeColor(fakeImg)).toBe(PORTRAIT_DEFAULT_FILL_COLOR);
    });
  });
});
