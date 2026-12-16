import { describe, expect, it } from "vitest";

const viewport = require("../../apps/miniprogram/lib/lineage-viewport.js") as {
  HORIZONTAL_LEFT_ANCHOR_PX: number;
  VERTICAL_FOCUS_Y_RATIO: number;
  DEFAULT_RESET_Y: number;
  computeCenteredViewport: (opts?: {
    point?: { x: number; y: number } | null;
    mode?: "vertical" | "horizontal";
    viewportWidth?: number;
    viewportHeight?: number;
    hCardWidth?: number;
  }) => { viewX: number; viewY: number; scaleValue: number };
  computeResetViewport: (opts?: {
    focusPoint?: { x: number; y: number } | null;
    canvasWidth?: number;
    mode?: "vertical" | "horizontal";
    viewportWidth?: number;
    viewportHeight?: number;
    hCardWidth?: number;
  }) => { viewX: number; viewY: number; scaleValue: number };
};

describe("lineage-viewport pure viewport math", () => {
  it("centers a node in vertical mode and clamps coordinates to <= 0", () => {
    const res = viewport.computeCenteredViewport({
      point: { x: 600, y: 500 },
      mode: "vertical",
      viewportWidth: 400,
      viewportHeight: 600,
    });
    expect(res).toEqual({
      viewX: -400,
      viewY: Math.round(600 * viewport.VERTICAL_FOCUS_Y_RATIO - 500),
      scaleValue: 1,
    });

    const nearOrigin = viewport.computeCenteredViewport({
      point: { x: 40, y: 50 },
      mode: "vertical",
      viewportWidth: 400,
      viewportHeight: 600,
    });
    expect(nearOrigin).toEqual({ viewX: 0, viewY: 0, scaleValue: 1 });
  });

  it("anchors horizontal mode to the left anchor offset using hCardWidth", () => {
    const res = viewport.computeCenteredViewport({
      point: { x: 500, y: 400 },
      mode: "horizontal",
      viewportWidth: 375,
      viewportHeight: 520,
      hCardWidth: 120,
    });
    expect(res).toEqual({
      viewX: Math.min(
        0,
        Math.round(viewport.HORIZONTAL_LEFT_ANCHOR_PX - 500 + 60),
      ),
      viewY: Math.min(
        0,
        Math.round(520 * viewport.VERTICAL_FOCUS_Y_RATIO - 400),
      ),
      scaleValue: 1,
    });
  });

  it("resets viewport to focusPoint when present, or falls back to canvas center / origin", () => {
    const withFocus = viewport.computeResetViewport({
      focusPoint: { x: 420, y: 360 },
      canvasWidth: 1200,
      mode: "vertical",
      viewportWidth: 380,
      viewportHeight: 500,
    });
    expect(withFocus).toEqual(
      viewport.computeCenteredViewport({
        point: { x: 420, y: 360 },
        mode: "vertical",
        viewportWidth: 380,
        viewportHeight: 500,
      }),
    );

    const verticalFallback = viewport.computeResetViewport({
      focusPoint: null,
      canvasWidth: 1200,
      mode: "vertical",
      viewportWidth: 400,
      viewportHeight: 400,
    });
    expect(verticalFallback).toEqual({
      viewX: -400,
      viewY: Math.min(
        0,
        Math.round(
          400 * viewport.VERTICAL_FOCUS_Y_RATIO - viewport.DEFAULT_RESET_Y,
        ),
      ),
      scaleValue: 1,
    });

    const horizontalFallback = viewport.computeResetViewport({
      focusPoint: null,
      canvasWidth: 1200,
      mode: "horizontal",
      viewportWidth: 400,
      viewportHeight: 400,
    });
    expect(horizontalFallback.viewX).toBe(0);
    expect(horizontalFallback.scaleValue).toBe(1);
  });

  it("guards NaN / Infinity / null inputs so movable-view never receives NaN", () => {
    const centered = viewport.computeCenteredViewport({
      point: { x: Number.NaN, y: Number.POSITIVE_INFINITY },
      viewportWidth: Number.NaN,
      viewportHeight: Number.NaN,
      hCardWidth: Number.NaN,
    });
    expect(Number.isFinite(centered.viewX)).toBe(true);
    expect(Number.isFinite(centered.viewY)).toBe(true);
    expect(centered.scaleValue).toBe(1);

    const reset = viewport.computeResetViewport({
      focusPoint: { x: Number.NaN, y: 200 },
      canvasWidth: Number.NaN,
      viewportWidth: Number.NaN,
      viewportHeight: Number.NaN,
    });
    expect(Number.isFinite(reset.viewX)).toBe(true);
    expect(Number.isFinite(reset.viewY)).toBe(true);
    expect(reset.scaleValue).toBe(1);
  });
});
