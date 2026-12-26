import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BOOK_LEFT_RATIO,
  DEFAULT_BOOK_RIGHT_RATIO,
  MIN_BOOK_CENTER_PX,
  MIN_BOOK_CENTER_RATIO,
  MIN_BOOK_LEFT_PX,
  MIN_BOOK_RIGHT_PX,
  clampBookPaneRatios,
  computeBookLeftPixelBounds,
  computeBookRightPixelBounds,
} from './useBookPaneRatios';

describe('useBookPaneRatios helpers', () => {
  it('defaults to 4:4:2 ratios (40% left, 40% center, 20% right)', () => {
    expect(DEFAULT_BOOK_LEFT_RATIO).toBe(0.4);
    expect(DEFAULT_BOOK_RIGHT_RATIO).toBe(0.2);
    expect(clampBookPaneRatios(null)).toEqual({ left: 0.4, right: 0.2 });
    expect(clampBookPaneRatios({ left: Number.NaN, right: 0.2 })).toEqual({
      left: 0.4,
      right: 0.2,
    });
  });

  it('clamps individual ratios and protects center floor of 25%', () => {
    expect(clampBookPaneRatios({ left: 0.1, right: 0.05 })).toEqual({
      left: 0.2,
      right: 0.15,
    });
    const combined = clampBookPaneRatios({ left: 0.55, right: 0.35 });
    expect(combined.left + combined.right).toBeLessThanOrEqual(
      1 - MIN_BOOK_CENTER_RATIO + 1e-4,
    );
  });

  it('computes dynamic left pixel bounds honoring right and center floors', () => {
    const bounds = computeBookLeftPixelBounds(1440, 0.2);
    expect(bounds.minPx).toBe(Math.max(MIN_BOOK_LEFT_PX, Math.round(1440 * 0.2)));
    // right = 288, center floor = max(320, 360) = 360 => max = min(792, 1440 - 288 - 360) = 792
    expect(bounds.maxPx).toBe(792);

    const tightBounds = computeBookLeftPixelBounds(1000, 0.35);
    // right = 350, center floor = 320 => max = min(550, 1000 - 350 - 320) = 330
    expect(tightBounds.maxPx).toBe(330);
    expect(tightBounds.minPx).toBe(MIN_BOOK_LEFT_PX);
  });

  it('computes dynamic right pixel bounds for expanded and collapsed left rail', () => {
    const expanded = computeBookRightPixelBounds(1440, 0.4, false);
    expect(expanded.minPx).toBe(MIN_BOOK_RIGHT_PX);
    // left = 576, center floor = 360 => max = min(504, 1440 - 576 - 360) = 504
    expect(expanded.maxPx).toBe(504);

    const tight = computeBookRightPixelBounds(1024, 0.5, false);
    // left = 512, center floor = 320 => max = 1024 - 512 - 320 = 192 < minPx(240) => clamped to minPx
    expect(tight.maxPx).toBe(tight.minPx);
    expect(MIN_BOOK_CENTER_PX).toBe(320);

    const collapsed = computeBookRightPixelBounds(1024, 0.5, true);
    // left collapsed = 40, center floor = 320 => max = min(358.4, 664) = 358
    expect(collapsed.maxPx).toBe(358);
  });
});
