import { describe, expect, it } from 'vitest';
import {
  clampViewportZoomPercent,
  computeViewportFitZoomPercent,
  DEFAULT_MAX_ZOOM_PERCENT,
  DEFAULT_MIN_ZOOM_PERCENT,
  stepViewportZoomPercent,
} from './viewportZoom';

describe('viewportZoom', () => {
  it('clamps zoom percentages to default and custom bounds', () => {
    expect(clampViewportZoomPercent(10)).toBe(DEFAULT_MIN_ZOOM_PERCENT);
    expect(clampViewportZoomPercent(300)).toBe(DEFAULT_MAX_ZOOM_PERCENT);
    expect(clampViewportZoomPercent(Number.NaN)).toBe(100);
    expect(clampViewportZoomPercent(124.6)).toBe(125);
    expect(clampViewportZoomPercent(40, { min: 50, max: 160 })).toBe(50);
  });

  it('steps zoom percentages cleanly within bounds', () => {
    expect(stepViewportZoomPercent(100, 1)).toBe(110);
    expect(stepViewportZoomPercent(100, -1)).toBe(90);
    expect(stepViewportZoomPercent(195, 1)).toBe(DEFAULT_MAX_ZOOM_PERCENT);
    expect(stepViewportZoomPercent(30, -1)).toBe(DEFAULT_MIN_ZOOM_PERCENT);
  });

  it('computes width-fit and whole-page fit zoom percentages', () => {
    expect(
      computeViewportFitZoomPercent({
        mode: 'width',
        viewportWidth: 1064,
        viewportHeight: 800,
        contentWidth: 500,
        contentHeight: 1000,
        paddingX: 64,
        paddingY: 56,
      }),
    ).toBe(200);

    expect(
      computeViewportFitZoomPercent({
        mode: 'page',
        viewportWidth: 1064,
        viewportHeight: 856,
        contentWidth: 500,
        contentHeight: 1000,
        paddingX: 64,
        paddingY: 56,
      }),
    ).toBe(80);
  });

  it('supports floor-even 2% rounding for the unified book reader', () => {
    // usableW = 1000 - 136 = 864; ratio = 864 / 1120 = 0.7714... -> floor(77.14 / 2) * 2 = 76
    expect(
      computeViewportFitZoomPercent({
        mode: 'width',
        viewportWidth: 1000,
        viewportHeight: 900,
        contentWidth: 1120,
        contentHeight: 800,
        paddingX: 136,
        paddingY: 40,
        minUsableWidth: 320,
        minUsableHeight: 320,
        rounding: 'floor-even',
      }),
    ).toBe(76);
  });
});
