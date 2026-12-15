import { describe, expect, it } from 'vitest';
import {
  FS_CARD_H,
  FS_GEN_STEP_Y,
  H_GEN_STEP_X,
  H_ORIGIN_X,
} from './canvasLayoutEngine';
import {
  MIN_RULER_LABEL_SPACING_X,
  computeGenerationRulerTicks,
} from './generationRulerLayout';

describe('computeGenerationRulerTicks', () => {
  it('竖向视图：相邻世次格首尾无缝衔接，且每格正中对齐该代卡片垂直中线', () => {
    const zoom = 0.75;
    const viewportY = -120;
    const ticks = computeGenerationRulerTicks({
      direction: 'vertical',
      minGeneration: 15,
      maxGeneration: 18,
      activeGeneration: 16,
      viewportX: 40,
      viewportY,
      zoom,
      viewportExtentPx: 1200,
    });

    expect(ticks).toHaveLength(4);
    expect(ticks.map((t) => t.generation)).toEqual([15, 16, 17, 18]);

    for (let i = 0; i < ticks.length; i += 1) {
      const tick = ticks[i]!;
      expect(tick.sizePx).toBeCloseTo(FS_GEN_STEP_Y * zoom, 5);
      // 格中心严格等于该代卡片垂直中线
      const expectedCenter =
        viewportY + (i * FS_GEN_STEP_Y + FS_CARD_H / 2) * zoom;
      expect(tick.positionPx + tick.sizePx / 2).toBeCloseTo(expectedCenter, 5);
      expect(tick.showLabel).toBe(true);
      if (i > 0) {
        const prev = ticks[i - 1]!;
        expect(prev.positionPx + prev.sizePx).toBeCloseTo(tick.positionPx, 5);
      }
    }
    expect(ticks[1]?.isActive).toBe(true);
    expect(ticks[0]?.isActive).toBe(false);
  });

  it('横向视图：精确投影每代列左缘与格宽且首尾相连', () => {
    const zoom = 1.2;
    const ticks = computeGenerationRulerTicks({
      direction: 'horizontal',
      minGeneration: 1,
      maxGeneration: 3,
      activeGeneration: 2,
      viewportX: 24,
      viewportY: 10,
      zoom,
      viewportExtentPx: 1400,
    });

    expect(ticks).toHaveLength(3);
    expect(ticks[0]).toEqual({
      generation: 1,
      positionPx: 24 + (H_ORIGIN_X + 0 * H_GEN_STEP_X) * zoom,
      sizePx: H_GEN_STEP_X * zoom,
      isActive: false,
      showLabel: true,
    });
    expect(ticks[1]).toEqual({
      generation: 2,
      positionPx: 24 + (H_ORIGIN_X + 1 * H_GEN_STEP_X) * zoom,
      sizePx: H_GEN_STEP_X * zoom,
      isActive: true,
      showLabel: true,
    });
    expect(ticks[2]).toEqual({
      generation: 3,
      positionPx: 24 + (H_ORIGIN_X + 2 * H_GEN_STEP_X) * zoom,
      sizePx: H_GEN_STEP_X * zoom,
      isActive: false,
      showLabel: true,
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

  it('低缩放防碰撞抽稀：横向缩小到 0.2x 时保留连贯格框，同时抽稀文字并确保高亮世次可见且不重叠', () => {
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

    expect(ticks).toHaveLength(20);
    const labeled = ticks.filter((t) => t.showLabel);
    expect(labeled.length).toBeLessThan(20);

    const activeTick = labeled.find((t) => t.generation === 6);
    expect(activeTick).toBeDefined();
    expect(activeTick?.isActive).toBe(true);

    // 相邻展示文字的格中心间距不小于最小标签间距
    for (let i = 1; i < labeled.length; i += 1) {
      const gap = labeled[i]!.positionPx - labeled[i - 1]!.positionPx;
      expect(gap).toBeGreaterThanOrEqual(MIN_RULER_LABEL_SPACING_X - 1e-6);
    }
  });
});
