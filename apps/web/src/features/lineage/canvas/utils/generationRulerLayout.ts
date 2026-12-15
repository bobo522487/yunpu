import type { LineageViewDirection } from '../components/CanvasToolbar';
import {
  FS_CARD_H,
  FS_GEN_STEP_Y,
  H_GEN_STEP_X,
  H_ORIGIN_X,
} from './canvasLayoutEngine';

export interface GenerationRulerTick {
  generation: number;
  /** 屏幕坐标系下主轴偏移量（横向为 X 左缘，竖向为 Y 中线） */
  positionPx: number;
  isActive: boolean;
}

export interface ComputeGenerationRulerTicksParams {
  direction: LineageViewDirection;
  minGeneration: number;
  maxGeneration: number;
  activeGeneration: number | null;
  viewportX: number;
  viewportY: number;
  zoom: number;
  /** 画布主轴视口尺寸（横向为宽、竖向为高）；为 0 时不做裁剪 */
  viewportExtentPx: number;
}

/** 横向/竖向相邻胶囊不碰撞的最小屏幕像素间距 */
const MIN_PILL_SPACING_X = 68;
const MIN_PILL_SPACING_Y = 34;

/**
 * 纯几何投影：计算横向顶部 / 竖向左侧悬浮世次标签的屏幕坐标、视口裁剪与低缩放防重叠抽稀。
 * - 竖向：严格对齐每代卡片垂直中线 `(idx * FS_GEN_STEP_Y + FS_CARD_H / 2) * zoom + viewportY`
 * - 横向：严格对齐每代卡片列左缘 `(H_ORIGIN_X + idx * H_GEN_STEP_X) * zoom + viewportX`
 */
export function computeGenerationRulerTicks(
  params: ComputeGenerationRulerTicksParams,
): GenerationRulerTick[] {
  const {
    direction,
    minGeneration,
    maxGeneration,
    activeGeneration,
    viewportX,
    viewportY,
    zoom,
    viewportExtentPx,
  } = params;

  const startGen = Math.max(1, minGeneration);
  const count = Math.max(maxGeneration - startGen + 1, 1);
  const safeZoom = Math.max(0.05, zoom);

  const isVertical = direction === 'vertical';
  const stepWorld = isVertical ? FS_GEN_STEP_Y : H_GEN_STEP_X;
  const minSpacingPx = isVertical ? MIN_PILL_SPACING_Y : MIN_PILL_SPACING_X;
  const stepScreen = stepWorld * safeZoom;
  const stride = Math.max(1, Math.ceil(minSpacingPx / stepScreen));
  const overscanPx = Math.max(stepScreen, 96);

  const getPositionPx = (idx: number): number =>
    isVertical
      ? viewportY + (idx * FS_GEN_STEP_Y + FS_CARD_H / 2) * safeZoom
      : viewportX + (H_ORIGIN_X + idx * H_GEN_STEP_X) * safeZoom;

  const isInViewport = (pos: number): boolean => {
    if (viewportExtentPx <= 0) return true;
    return pos >= -overscanPx && pos <= viewportExtentPx + overscanPx;
  };

  const activeIdx =
    activeGeneration !== null &&
    activeGeneration >= startGen &&
    activeGeneration < startGen + count
      ? activeGeneration - startGen
      : -1;
  const activePos = activeIdx >= 0 ? getPositionPx(activeIdx) : null;

  const ticks: GenerationRulerTick[] = [];

  for (let idx = 0; idx < count; idx += 1) {
    const isActive = idx === activeIdx;
    const isStrided = idx % stride === 0;
    if (!isActive && !isStrided) continue;

    const positionPx = getPositionPx(idx);
    if (!isInViewport(positionPx)) continue;

    // 当低缩放抽稀时，若当前抽稀刻度会与高亮世代碰撞，让位给高亮世代
    if (
      !isActive &&
      stride > 1 &&
      activePos !== null &&
      Math.abs(positionPx - activePos) < minSpacingPx
    ) {
      continue;
    }

    ticks.push({
      generation: startGen + idx,
      positionPx,
      isActive,
    });
  }

  return ticks;
}
