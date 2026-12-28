/**
 * 谱书画布组件直接拖拽、八向缩放与磁性吸附纯几何引擎（ADR-0211 PR 2）。
 *
 * 坐标系约定：
 * - 所有几何数值统一采用毫米（mm），保留 1 位小数，与右侧属性检查器 `X / Y / W / H` 严格一致；
 * - 屏幕像素与 CSS 毫米换算系数：`CSS_PX_PER_MM * scale`，其中 `CSS_PX_PER_MM = 96 / 25.4`。
 */

export const CSS_PX_PER_MM = 96 / 25.4;
export const MIN_BOX_SIZE_MM = 4;
export const MAX_BOX_MM = 500;
export const DEFAULT_SNAP_THRESHOLD_MM = 2;
export const DEFAULT_PAGE_MARGIN_MM = 12;

export interface CanvasBoxMm {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CanvasBoxPatch = Partial<CanvasBoxMm>;

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const RESIZE_HANDLES: readonly ResizeHandle[] = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
] as const;

export interface SnapGuideLine {
  /** 'x' 为垂直参考线（位于 x = positionMm）；'y' 为水平参考线（位于 y = positionMm） */
  axis: 'x' | 'y';
  positionMm: number;
  kind: 'center' | 'margin' | 'edge';
}

export interface SnapTargets {
  pageWidthMm: number;
  pageHeightMm: number;
  marginMm?: number;
}

export interface SnapComputeOptions {
  snapEnabled?: boolean;
  thresholdMm?: number;
  lockAspect?: boolean;
}

export interface SnapComputeResult {
  box: CanvasBoxMm;
  guides: SnapGuideLine[];
}

export function roundMm(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

export function clampMm(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampBoxMm(box: CanvasBoxMm): CanvasBoxMm {
  return {
    x: roundMm(clampMm(box.x, 0, MAX_BOX_MM)),
    y: roundMm(clampMm(box.y, 0, MAX_BOX_MM)),
    width: roundMm(clampMm(box.width, MIN_BOX_SIZE_MM, MAX_BOX_MM)),
    height: roundMm(clampMm(box.height, MIN_BOX_SIZE_MM, MAX_BOX_MM)),
  };
}

interface AxisTarget {
  positionMm: number;
  kind: 'center' | 'margin' | 'edge';
}

function buildAxisTargets(sizeMm: number, marginMm: number): AxisTarget[] {
  const safeSize = Math.max(10, sizeMm);
  const safeMargin = clampMm(marginMm, 0, safeSize / 3);
  const targets: AxisTarget[] = [
    { positionMm: safeSize / 2, kind: 'center' },
    { positionMm: 0, kind: 'edge' },
    { positionMm: safeSize, kind: 'edge' },
  ];
  if (safeMargin > 0) {
    targets.push(
      { positionMm: safeMargin, kind: 'margin' },
      { positionMm: safeSize - safeMargin, kind: 'margin' },
    );
  }
  return targets;
}

function findBestDragSnap(
  startPos: number,
  size: number,
  axisTargets: readonly AxisTarget[],
  thresholdMm: number,
): { snappedPos: number; guide: AxisTarget | null } {
  // Check component's start edge, center, and end edge against targets
  const anchors = [
    { offset: 0, value: startPos },
    { offset: size / 2, value: startPos + size / 2 },
    { offset: size, value: startPos + size },
  ];

  let bestDist = thresholdMm + 1e-6;
  let bestPos = startPos;
  let bestGuide: AxisTarget | null = null;

  for (const anchor of anchors) {
    for (const target of axisTargets) {
      const dist = Math.abs(anchor.value - target.positionMm);
      if (dist <= bestDist) {
        bestDist = dist;
        bestPos = target.positionMm - anchor.offset;
        bestGuide = target;
      }
    }
  }

  return { snappedPos: bestPos, guide: bestGuide };
}

function findBestEdgeSnap(
  edgePos: number,
  axisTargets: readonly AxisTarget[],
  thresholdMm: number,
): { snappedEdge: number; guide: AxisTarget | null } {
  let bestDist = thresholdMm + 1e-6;
  let bestEdge = edgePos;
  let bestGuide: AxisTarget | null = null;

  for (const target of axisTargets) {
    const dist = Math.abs(edgePos - target.positionMm);
    if (dist <= bestDist) {
      bestDist = dist;
      bestEdge = target.positionMm;
      bestGuide = target;
    }
  }

  return { snappedEdge: bestEdge, guide: bestGuide };
}

/**
 * 计算拖拽移动后的组件盒子与激活的吸附参考线。
 */
export function computeDragBoxWithSnap(
  startBox: CanvasBoxMm,
  deltaXMm: number,
  deltaYMm: number,
  targets: SnapTargets,
  options: SnapComputeOptions = {},
): SnapComputeResult {
  const {
    snapEnabled = true,
    thresholdMm = DEFAULT_SNAP_THRESHOLD_MM,
  } = options;
  const marginMm = targets.marginMm ?? DEFAULT_PAGE_MARGIN_MM;

  let nextX = clampMm(startBox.x + deltaXMm, 0, MAX_BOX_MM);
  let nextY = clampMm(startBox.y + deltaYMm, 0, MAX_BOX_MM);
  const guides: SnapGuideLine[] = [];

  if (snapEnabled) {
    const xTargets = buildAxisTargets(targets.pageWidthMm, marginMm);
    const yTargets = buildAxisTargets(targets.pageHeightMm, marginMm);

    const xSnap = findBestDragSnap(nextX, startBox.width, xTargets, thresholdMm);
    if (xSnap.guide) {
      nextX = clampMm(xSnap.snappedPos, 0, MAX_BOX_MM);
      guides.push({
        axis: 'x',
        positionMm: roundMm(xSnap.guide.positionMm),
        kind: xSnap.guide.kind,
      });
    }

    const ySnap = findBestDragSnap(nextY, startBox.height, yTargets, thresholdMm);
    if (ySnap.guide) {
      nextY = clampMm(ySnap.snappedPos, 0, MAX_BOX_MM);
      guides.push({
        axis: 'y',
        positionMm: roundMm(ySnap.guide.positionMm),
        kind: ySnap.guide.kind,
      });
    }
  }

  return {
    box: clampBoxMm({
      x: nextX,
      y: nextY,
      width: startBox.width,
      height: startBox.height,
    }),
    guides,
  };
}

/**
 * 计算八向拖拽缩放后的组件盒子与激活的吸附参考线。
 * 支持按住 Shift 在四角等比缩放、按住 Alt 临时关闭吸附。
 */
export function computeResizeBoxWithSnap(
  startBox: CanvasBoxMm,
  handle: ResizeHandle,
  deltaXMm: number,
  deltaYMm: number,
  targets: SnapTargets,
  options: SnapComputeOptions = {},
): SnapComputeResult {
  const {
    snapEnabled = true,
    thresholdMm = DEFAULT_SNAP_THRESHOLD_MM,
    lockAspect = false,
  } = options;
  const marginMm = targets.marginMm ?? DEFAULT_PAGE_MARGIN_MM;

  const affectsWest = handle.includes('w');
  const affectsEast = handle.includes('e');
  const affectsNorth = handle.includes('n');
  const affectsSouth = handle.includes('s');
  const isCorner = (affectsWest || affectsEast) && (affectsNorth || affectsSouth);

  const startRight = startBox.x + startBox.width;
  const startBottom = startBox.y + startBox.height;

  let nextLeft = startBox.x;
  let nextRight = startRight;
  let nextTop = startBox.y;
  let nextBottom = startBottom;

  if (affectsWest) {
    nextLeft = clampMm(startBox.x + deltaXMm, 0, startRight - MIN_BOX_SIZE_MM);
  }
  if (affectsEast) {
    nextRight = clampMm(startRight + deltaXMm, startBox.x + MIN_BOX_SIZE_MM, MAX_BOX_MM);
  }
  if (affectsNorth) {
    nextTop = clampMm(startBox.y + deltaYMm, 0, startBottom - MIN_BOX_SIZE_MM);
  }
  if (affectsSouth) {
    nextBottom = clampMm(startBottom + deltaYMm, startBox.y + MIN_BOX_SIZE_MM, MAX_BOX_MM);
  }

  const guides: SnapGuideLine[] = [];

  if (snapEnabled) {
    const xTargets = buildAxisTargets(targets.pageWidthMm, marginMm);
    const yTargets = buildAxisTargets(targets.pageHeightMm, marginMm);

    if (affectsWest) {
      const snap = findBestEdgeSnap(nextLeft, xTargets, thresholdMm);
      if (snap.guide && snap.snappedEdge <= startRight - MIN_BOX_SIZE_MM) {
        nextLeft = clampMm(snap.snappedEdge, 0, startRight - MIN_BOX_SIZE_MM);
        guides.push({
          axis: 'x',
          positionMm: roundMm(snap.guide.positionMm),
          kind: snap.guide.kind,
        });
      }
    } else if (affectsEast) {
      const snap = findBestEdgeSnap(nextRight, xTargets, thresholdMm);
      if (snap.guide && snap.snappedEdge >= startBox.x + MIN_BOX_SIZE_MM) {
        nextRight = clampMm(snap.snappedEdge, startBox.x + MIN_BOX_SIZE_MM, MAX_BOX_MM);
        guides.push({
          axis: 'x',
          positionMm: roundMm(snap.guide.positionMm),
          kind: snap.guide.kind,
        });
      }
    }

    if (affectsNorth) {
      const snap = findBestEdgeSnap(nextTop, yTargets, thresholdMm);
      if (snap.guide && snap.snappedEdge <= startBottom - MIN_BOX_SIZE_MM) {
        nextTop = clampMm(snap.snappedEdge, 0, startBottom - MIN_BOX_SIZE_MM);
        guides.push({
          axis: 'y',
          positionMm: roundMm(snap.guide.positionMm),
          kind: snap.guide.kind,
        });
      }
    } else if (affectsSouth) {
      const snap = findBestEdgeSnap(nextBottom, yTargets, thresholdMm);
      if (snap.guide && snap.snappedEdge >= startBox.y + MIN_BOX_SIZE_MM) {
        nextBottom = clampMm(snap.snappedEdge, startBox.y + MIN_BOX_SIZE_MM, MAX_BOX_MM);
        guides.push({
          axis: 'y',
          positionMm: roundMm(snap.guide.positionMm),
          kind: snap.guide.kind,
        });
      }
    }
  }

  let width = nextRight - nextLeft;
  let height = nextBottom - nextTop;

  if (lockAspect && isCorner && startBox.height > 0 && startBox.width > 0) {
    const aspect = startBox.width / startBox.height;
    const widthDeltaRatio = Math.abs(width - startBox.width) / startBox.width;
    const heightDeltaRatio = Math.abs(height - startBox.height) / startBox.height;
    if (widthDeltaRatio >= heightDeltaRatio) {
      height = Math.max(MIN_BOX_SIZE_MM, width / aspect);
      if (affectsNorth) {
        nextTop = Math.max(0, startBottom - height);
      }
    } else {
      width = Math.max(MIN_BOX_SIZE_MM, height * aspect);
      if (affectsWest) {
        nextLeft = Math.max(0, startRight - width);
      }
    }
  }

  return {
    box: clampBoxMm({
      x: nextLeft,
      y: nextTop,
      width,
      height,
    }),
    guides,
  };
}

/**
 * 格式化画布拖拽/缩放实时毫米尺寸胶囊文案（Figma 蓝色尺寸胶囊，ADR-0211 PR 2）。
 */
export function formatDimensionPill(
  box: CanvasBoxMm,
  mode: 'drag' | 'resize',
): string {
  if (mode === 'resize') {
    return `${roundMm(box.width)} × ${roundMm(box.height)} mm`;
  }
  return `X ${roundMm(box.x)} · Y ${roundMm(box.y)} mm`;
}
