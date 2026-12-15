import {
  computeGenerationRulerTicks as computeCoreGenerationRulerTicks,
  type GenerationRulerTick,
} from '@yunpu/genealogy-core';
import type { LineageViewDirection } from '../components/CanvasToolbar';
import {
  FS_CARD_H,
  FS_GEN_STEP_Y,
  H_GEN_STEP_X,
  H_ORIGIN_X,
} from './canvasLayoutEngine';

export type { GenerationRulerTick };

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
 * Web 像素参数适配层：注入 Web 画布步距与起点常量，委托 `@yunpu/genealogy-core`
 * 计算屏幕坐标、格尺寸、视口裁剪与低缩放标签抽稀。
 */
export function computeGenerationRulerTicks(
  params: ComputeGenerationRulerTicksParams,
): GenerationRulerTick[] {
  const isVertical = params.direction === 'vertical';
  // 竖向单格上缘：让卡片垂直中线 (idx * FS_GEN_STEP_Y + FS_CARD_H / 2) 恰好位于格子正中
  const verticalBandHalfLead = (FS_GEN_STEP_Y - FS_CARD_H) / 2;

  return computeCoreGenerationRulerTicks({
    minGeneration: params.minGeneration,
    maxGeneration: params.maxGeneration,
    activeGeneration: params.activeGeneration,
    viewportOffsetPx: isVertical ? params.viewportY : params.viewportX,
    zoom: params.zoom,
    viewportExtentPx: params.viewportExtentPx,
    stepWorld: isVertical ? FS_GEN_STEP_Y : H_GEN_STEP_X,
    originWorld: isVertical ? -verticalBandHalfLead : H_ORIGIN_X,
    minLabelSpacingPx: isVertical
      ? MIN_RULER_LABEL_SPACING_Y
      : MIN_RULER_LABEL_SPACING_X,
  });
}
