import { describe, expect, it } from 'vitest';
import {
  computeClassicalCoverSceneGeometry,
  COVER_STITCH_HOLE_RATIOS,
  COVER_TITLE_SLIP_RATIOS,
} from './frontMatterScene';

describe('frontMatterScene', () => {
  it('computes symmetric stitch and title-slip geometry for right-spine covers', () => {
    const g = computeClassicalCoverSceneGeometry(1000, 1400, 'right');
    expect(g.spineSide).toBe('right');
    expect(g.stitchLineX).toBe(928);
    expect(g.stitchHoleYs).toEqual(COVER_STITCH_HOLE_RATIOS.map((r) => r * 1400));
    expect(g.titleSlipRect).toEqual({
      x: Math.round(1000 * COVER_TITLE_SLIP_RATIOS.side),
      y: Math.round(1400 * COVER_TITLE_SLIP_RATIOS.top),
      w: Math.round(1000 * COVER_TITLE_SLIP_RATIOS.width),
      h: Math.round(1400 * COVER_TITLE_SLIP_RATIOS.height),
    });
  });

  it('mirrors title slip away from left-spine covers', () => {
    const g = computeClassicalCoverSceneGeometry(1000, 1400, 'left');
    expect(g.stitchLineX).toBe(72);
    expect(g.titleSlipRect.x).toBe(1000 - 95 - 295);
  });
});
