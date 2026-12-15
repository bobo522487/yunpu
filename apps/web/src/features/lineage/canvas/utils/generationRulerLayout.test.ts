import { describe, expect, it } from 'vitest';
import {
  FS_CARD_H,
  FS_GEN_STEP_Y,
  H_GEN_STEP_X,
  H_ORIGIN_X,
} from './canvasLayoutEngine';
import { computeGenerationRulerTicks } from './generationRulerLayout';

describe('computeGenerationRulerTicks', () => {
  it('竖向视图：精确投影每代卡片垂直中线并支持自定义起始世次与缩放', () => {
    const ticks = computeGenerationRulerTicks({
      direction: 'vertical',
      minGeneration: 15,
      maxGeneration: 18,
      activeGeneration: 16,
      viewportX: 40,
      viewportY: -120,
      zoom: 0.75,
      viewportExtentPx: 1200,
    });

    expect(ticks).toHaveLength(4);
    expect(ticks.map((t) => t.generation)).toEqual([15, 16, 17, 18]);
    expect(ticks[0]?.positionPx).toBeCloseTo(
      -120 + (0 * FS_GEN_STEP_Y + FS_CARD_H / 2) * 0.75,
      5,
    );
    expect(ticks[1]?.positionPx).toBeCloseTo(
      -120 + (1 * FS_GEN_STEP_Y + FS_CARD_H / 2) * 0.75,
      5,
    );
    expect(ticks[1]?.isActive).toBe(true);
    expect(ticks[0]?.isActive).toBe(false);
    expect(ticks[3]?.positionPx).toBeCloseTo(
      -120 + (3 * FS_GEN_STEP_Y + FS_CARD_H / 2) * 0.75,
      5,
    );
  });

  it('横向视图：精确投影每代列左缘坐标', () => {
    const ticks = computeGenerationRulerTicks({
      direction: 'horizontal',
      minGeneration: 1,
      maxGeneration: 3,
      activeGeneration: 2,
      viewportX: 24,
      viewportY: 10,
      zoom: 1.2,
      viewportExtentPx: 1400,
    });

    expect(ticks).toHaveLength(3);
    expect(ticks[0]).toEqual({
      generation: 1,
      positionPx: 24 + (H_ORIGIN_X + 0 * H_GEN_STEP_X) * 1.2,
      isActive: false,
    });
    expect(ticks[1]).toEqual({
      generation: 2,
      positionPx: 24 + (H_ORIGIN_X + 1 * H_GEN_STEP_X) * 1.2,
      isActive: true,
    });
    expect(ticks[2]).toEqual({
      generation: 3,
      positionPx: 24 + (H_ORIGIN_X + 2 * H_GEN_STEP_X) * 1.2,
      isActive: false,
    });
  });

  it('视口裁剪：过滤超出可视区与 overscan 范围的世次', () => {
    const ticks = computeGenerationRulerTicks({
      direction: 'vertical',
      minGeneration: 1,
      maxGeneration: 30,
      activeGeneration: null,
      viewportX: 0,
      viewportY: -1000,
      zoom: 1,
      viewportExtentPx: 600,
    });

    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.length).toBeLessThan(10);
    expect(ticks[0]?.generation).toBeGreaterThan(1);
    expect(ticks[ticks.length - 1]?.generation).toBeLessThan(30);
  });

  it('低缩放防碰撞抽稀：横向缩小到 0.2x 时抽稀且保留当前高亮世次且不重叠', () => {
    const ticks = computeGenerationRulerTicks({
      direction: 'horizontal',
      minGeneration: 1,
      maxGeneration: 20,
      activeGeneration: 6,
      viewportX: 0,
      viewportY: 0,
      zoom: 0.2,
      viewportExtentPx: 1600,
    });

    // zoom=0.2 => stepScreen = 180 * 0.2 = 36 < 68 => stride = 2
    expect(ticks.length).toBeLessThan(20);
    const activeTick = ticks.find((t) => t.generation === 6);
    expect(activeTick).toBeDefined();
    expect(activeTick?.isActive).toBe(true);

    // 相邻保留的胶囊间距不小于 68px
    for (let i = 1; i < ticks.length; i += 1) {
      const gap = ticks[i]!.positionPx - ticks[i - 1]!.positionPx;
      expect(gap).toBeGreaterThanOrEqual(68 - 1e-6);
    }
  });
});
