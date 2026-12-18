/**
 * Normalized 2D geometry descriptors for Cover Spread (封面组) and Title Spread
 * (扉页组) shared by both real rendering adapters:
 * - React DOM adapter (`FrontMatterPage.tsx`)
 * - Canvas PDF Export adapter (`bookPdfGenerator.ts`)
 */

export const COVER_STITCH_HOLE_RATIOS = [0.16, 0.39, 0.61, 0.84] as const;

export const COVER_SPINE_LINE_X_RATIO = {
  left: 0.072,
  right: 0.928,
} as const;

export const COVER_TITLE_SLIP_RATIOS = {
  top: 0.075,
  side: 0.095,
  width: 0.295,
  height: 0.585,
} as const;

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ClassicalCoverSceneGeometry {
  spineSide: 'left' | 'right';
  stitchLineX: number;
  stitchHoleYs: number[];
  titleSlipRect: NormalizedRect;
}

export function computeClassicalCoverSceneGeometry(
  width: number,
  height: number,
  spineSide: 'left' | 'right',
): ClassicalCoverSceneGeometry {
  const stitchLineX = Math.round(
    width * (spineSide === 'right' ? COVER_SPINE_LINE_X_RATIO.right : COVER_SPINE_LINE_X_RATIO.left),
  );
  const stitchHoleYs = COVER_STITCH_HOLE_RATIOS.map((ratio) => height * ratio);
  const slipW = Math.round(width * COVER_TITLE_SLIP_RATIOS.width);
  const slipH = Math.round(height * COVER_TITLE_SLIP_RATIOS.height);
  const slipX =
    spineSide === 'right'
      ? Math.round(width * COVER_TITLE_SLIP_RATIOS.side)
      : Math.round(width * (1 - COVER_TITLE_SLIP_RATIOS.side) - slipW);
  const slipY = Math.round(height * COVER_TITLE_SLIP_RATIOS.top);

  return {
    spineSide,
    stitchLineX,
    stitchHoleYs,
    titleSlipRect: { x: slipX, y: slipY, w: slipW, h: slipH },
  };
}
