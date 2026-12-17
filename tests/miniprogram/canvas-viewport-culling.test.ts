import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { computeVisibleCanvasItems } =
  require("../../apps/miniprogram/lib/canvas-viewport.js") as {
    computeVisibleCanvasItems: (input: Record<string, unknown>) => {
      units: Array<{
        id: string;
        x: number;
        y: number;
        width: number;
        height: number;
      }>;
      rows: Array<{
        id: string;
        x: number;
        y: number;
        width: number;
        height: number;
      }>;
      connectors: Array<{
        x: number;
        y: number;
        width: number;
        height: number;
      }>;
      culled: boolean;
      signature: string;
    };
  };

function makeUnits(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `u${index}`,
    x: 100 + index * 260,
    y: 100 + (index % 5) * 200,
    width: 180,
    height: 140,
  }));
}

describe("canvas viewport culling (P1 large-tree performance)", () => {
  it("returns all items unchanged for small trees, non-1 scale, or missing viewport", () => {
    const units = makeUnits(20);
    const connectors = [{ x: 0, y: 0, width: 100, height: 20 }];

    const small = computeVisibleCanvasItems({
      units,
      connectors,
      viewX: 0,
      viewY: 0,
      scale: 1,
      viewportWidth: 375,
      viewportHeight: 600,
    });
    expect(small.culled).toBe(false);
    expect(small.units).toHaveLength(20);
    expect(small.connectors).toBe(connectors);

    const big = makeUnits(150);
    const zoomed = computeVisibleCanvasItems({
      units: big,
      viewX: 0,
      viewY: 0,
      scale: 0.8,
      viewportWidth: 375,
      viewportHeight: 600,
    });
    expect(zoomed.culled).toBe(false);
    expect(zoomed.units).toHaveLength(150);

    const noViewport = computeVisibleCanvasItems({
      units: big,
      viewX: 0,
      viewY: 0,
      scale: 1,
      viewportWidth: 0,
      viewportHeight: 0,
    });
    expect(noViewport.culled).toBe(false);
    expect(noViewport.units).toHaveLength(150);
  });

  it("culls units/rows/connectors outside viewport+margin at 100% scale and keeps intersecting ones", () => {
    // 150 个 unit 横向排开：x=100, 360, 620, ... viewport 只看最左侧
    const units = makeUnits(150);
    const rows = units.map((u, i) => ({ ...u, id: `r${i}` }));
    const connectors = [
      { x: 110, y: 110, width: 20, height: 80 }, // 可见
      { x: 5000, y: 110, width: 20, height: 80 }, // 远超出
      { x: 150, y: 180, width: 300, height: 8 }, // 可见
    ];
    const result = computeVisibleCanvasItems({
      units,
      rows: [],
      connectors,
      // viewX=0: 可见世界区间 [-120, 495]；viewX=-1000: [880, 2095]
      viewX: 0,
      viewY: 0,
      scale: 1,
      viewportWidth: 375,
      viewportHeight: 600,
      marginPx: 120,
    });
    expect(result.culled).toBe(true);
    const keptUnitIds = result.units.map((u) => u.id);
    expect(keptUnitIds).toEqual(["u0", "u1"]); // 100 & 360 命中，620 起超出 495
    expect(result.connectors).toHaveLength(2);

    // 平移后视口裁剪结果与签名随之变化
    const panned = computeVisibleCanvasItems({
      units,
      rows: [],
      connectors,
      viewX: -1000,
      viewY: 0,
      scale: 1,
      viewportWidth: 375,
      viewportHeight: 600,
      marginPx: 120,
    });
    expect(panned.units.map((u) => u.id)).not.toEqual(keptUnitIds);
    expect(panned.signature).not.toBe(result.signature);

    // 横向模式：rows 同样按视口裁剪
    const horizontal = computeVisibleCanvasItems({
      units: [],
      rows: units.map((u, i) => ({ ...u, id: `r${i}` })),
      connectors: [],
      viewX: 0,
      viewY: 0,
      scale: 1,
      viewportWidth: 375,
      viewportHeight: 600,
      marginPx: 120,
    });
    expect(horizontal.culled).toBe(true);
    expect(horizontal.rows.map((r) => r.id)).toEqual(["r0", "r1"]);
    expect(horizontal.units).toEqual([]);
  });
});
