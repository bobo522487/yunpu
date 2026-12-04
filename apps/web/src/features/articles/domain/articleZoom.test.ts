import { describe, expect, test } from 'vitest';
import {
  clampZoomPercent,
  computeCurrentPageFromScroll,
  computeFitZoomPercent,
} from './articleZoom';

const SPEC = {
  pageWidth: 720,
  pageHeight: 1020,
  pageGap: 28,
  marginLeft: 96,
  marginRight: 44,
};

describe('articleZoom', () => {
  test('clampZoomPercent bounds values cleanly between 25 and 200', () => {
    expect(clampZoomPercent(10)).toBe(25);
    expect(clampZoomPercent(260)).toBe(200);
    expect(clampZoomPercent(74.6)).toBe(75);
    expect(clampZoomPercent(Number.NaN)).toBe(100);
  });

  test('computeFitZoomPercent computes page-width, text-width, and whole-page ratios', () => {
    const viewport = { width: 1000, height: 800 };
    // usableWidth = 936, usableHeight = 744
    expect(computeFitZoomPercent('page-width', viewport, SPEC)).toBe(
      Math.round((936 / 720) * 100),
    );
    expect(computeFitZoomPercent('text-width', viewport, SPEC)).toBe(
      Math.round((936 / 580) * 100),
    );
    expect(computeFitZoomPercent('whole-page', viewport, SPEC)).toBe(
      Math.round((744 / 1020) * 100),
    );
  });

  test('computeCurrentPageFromScroll tracks active page across scroll positions', () => {
    expect(computeCurrentPageFromScroll(0, 100, 3, SPEC)).toBe(1);
    expect(computeCurrentPageFromScroll(900, 100, 3, SPEC)).toBe(2);
    expect(computeCurrentPageFromScroll(2200, 100, 3, SPEC)).toBe(3);
    expect(computeCurrentPageFromScroll(9999, 100, 3, SPEC)).toBe(3);
  });
});
