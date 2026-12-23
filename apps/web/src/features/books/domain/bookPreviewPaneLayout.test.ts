import { describe, expect, it } from 'vitest';
import {
  clampPreviewPaneWidth,
  computeIdealSpreadPreviewWidth,
  MIN_BOOK_PREVIEW_WIDTH,
  resolvePreviewPaneBounds,
} from './bookPreviewPaneLayout';

describe('bookPreviewPaneLayout', () => {
  it('computes exact double-page spread fit width for thread 185x290mm on wide desktop', () => {
    // 1920px wide workspace, 800px tall -> usable stage height = 800 - 44 - 40 = 716
    // spread width = 716 * (370 / 290) + 96 = 913.5 + 96 = 1010px (well below 68% of 1920 = 1305)
    const width = computeIdealSpreadPreviewWidth({
      containerWidth: 1920,
      containerHeight: 800,
      paperWidthMm: 185,
      paperHeightMm: 290,
    });
    expect(width).toBeGreaterThanOrEqual(980);
    expect(width).toBeLessThanOrEqual(1030);
  });

  it('produces wider ideal spread width for hardcover d16 210x285mm than narrow thread 185x290mm', () => {
    const threadWidth = computeIdealSpreadPreviewWidth({
      containerWidth: 1920,
      containerHeight: 760,
      paperWidthMm: 185,
      paperHeightMm: 290,
    });
    const hardcoverWidth = computeIdealSpreadPreviewWidth({
      containerWidth: 1920,
      containerHeight: 760,
      paperWidthMm: 210,
      paperHeightMm: 285,
    });
    expect(hardcoverWidth).toBeGreaterThan(threadWidth);
  });

  it('clamps preview width so checklist always keeps at least 300px and preview does not exceed 68%', () => {
    const bounds = resolvePreviewPaneBounds(1200);
    expect(bounds.minWidth).toBe(MIN_BOOK_PREVIEW_WIDTH);
    expect(bounds.maxWidth).toBe(Math.floor(1200 * 0.68)); // 816 (< 900)

    expect(clampPreviewPaneWidth(2000, 1200)).toBe(816);
    expect(clampPreviewPaneWidth(200, 1200)).toBe(MIN_BOOK_PREVIEW_WIDTH);

    // Narrow desktop 900px: 900 - 300 = 600 < 900 * 0.68 = 612
    const narrowBounds = resolvePreviewPaneBounds(900);
    expect(narrowBounds.maxWidth).toBe(600);
  });
});
