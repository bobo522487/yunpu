import type { LineageViewDirection } from '../components/CanvasToolbar';
import {
  FS_CARD_H,
  FS_GEN_STEP_Y,
  H_GEN_STEP_X,
  H_ORIGIN_X,
} from './canvasLayoutEngine';

export interface GenerationRulerTick {
  generation: number;
  /** 屏幕坐标系下该世次区段的起始边偏移量（横向为左缘 X，竖向为上缘 Y） */
  positionPx: number;
  /** 屏幕坐标系下该世次区段的长度（横向为格宽，竖向为格高） */
  sizePx: number;
  isActive: boolean;
  /** 低缩放时防文字碰撞抽稀标志（当前高亮世次始终显示） */
  showLabel: boolean;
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

/** 横向/竖向通栏格内「第 X 世」标签不碰撞的最小屏幕像素步距 */
export const MIN_RULER_LABEL_SPACING_X = 56;
export const MIN_RULER_LABEL_SPACING_Y = 52;

/**
 * 纯几何投影：计算横向顶部 / 竖向左侧连贯通栏世次标尺的屏幕坐标、格尺寸、视口裁剪与低缩放标签抽稀。
 * - 横向：每格宽 `H_GEN_STEP_X * zoom`，左缘严格对齐每代卡片列左缘 `(H_ORIGIN_X + idx * H_GEN_STEP_X) * zoom + viewportX`
 * - 竖向：每格高 `FS_GEN_STEP_Y * zoom`，以每代卡片垂直中线为格中心，相邻世次首尾无缝衔接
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
  const minLabelSpacingPx = isVertical
    ? MIN_RULER_LABEL_SPACING_Y
    : MIN_RULER_LABEL_SPACING_X;
  const stepScreen = stepWorld * safeZoom;
  const stride = Math.max(1, Math.ceil(minLabelSpacingPx / stepScreen));
  const overscanPx = Math.max(stepScreen, 96);

  // 竖向单格上缘：让卡片垂直中线 (idx * FS_GEN_STEP_Y + FS_CARD_H / 2) 恰好位于格子正中
  const verticalBandHalfLead = (FS_GEN_STEP_Y - FS_CARD_H) / 2;

  const getBandStartPx = (idx: number): number =>
    isVertical
      ? viewportY + (idx * FS_GEN_STEP_Y - verticalBandHalfLead) * safeZoom
      : viewportX + (H_ORIGIN_X + idx * H_GEN_STEP_X) * safeZoom;

  const isInViewport = (startPx: number): boolean => {
    if (viewportExtentPx <= 0) return true;
    const endPx = startPx + stepScreen;
    return endPx >= -overscanPx && startPx <= viewportExtentPx + overscanPx;
  };

  const activeIdx =
    activeGeneration !== null &&
    activeGeneration >= startGen &&
    activeGeneration < startGen + count
      ? activeGeneration - startGen
      : -1;
  const activeCenterPx =
    activeIdx >= 0 ? getBandStartPx(activeIdx) + stepScreen / 2 : null;

  const ticks: GenerationRulerTick[] = [];

  for (let idx = 0; idx < count; idx += 1) {
    const positionPx = getBandStartPx(idx);
    if (!isInViewport(positionPx)) continue;

    const isActive = idx === activeIdx;
    const isStrided = idx % stride === 0;
    const centerPx = positionPx + stepScreen / 2;

    let showLabel = isActive || isStrided;
    if (
      showLabel &&
      !isActive &&
      stride > 1 &&
      activeCenterPx !== null &&
      Math.abs(centerPx - activeCenterPx) < minLabelSpacingPx
    ) {
      showLabel = false;
    }

    ticks.push({
      generation: startGen + idx,
      positionPx,
      sizePx: stepScreen,
      isActive,
      showLabel,
    });
  }

  return ticks;
}
