import { describe, expect, it } from "vitest";
import {
  canAddRelative,
  canEditPerson,
  canLocateSelfInLineage,
  computeGenerationRulerTicks,
  computeZoomControlState,
} from "../src";

describe("canvasControls", () => {
  it("computes ruler ticks with viewport clipping and low-zoom label thinning", () => {
    const ticks = computeGenerationRulerTicks({
      minGeneration: 1,
      maxGeneration: 10,
      activeGeneration: 4,
      viewportOffsetPx: 0,
      zoom: 0.2,
      viewportExtentPx: 250,
      stepWorld: 100,
      originWorld: 0,
      minLabelSpacingPx: 50,
    });

    // Each band is 20px; viewport 0..250 with 96px overscan covers all 10 bands (0..200)
    expect(ticks.length).toBe(10);
    // stride = ceil(50 / 20) = 3 => idx 0, 3, 6, 9 would be strided,
    // but idx 3 is active (gen 4), and idx 0 (center 10) is >= 50px away from active center (70) -> shown!
    const activeTick = ticks.find((t) => t.generation === 4);
    expect(activeTick?.isActive).toBe(true);
    expect(activeTick?.showLabel).toBe(true);
    expect(ticks.find((t) => t.generation === 2)?.showLabel).toBe(false);
    expect(ticks.find((t) => t.generation === 7)?.showLabel).toBe(true);
  });

  it("clips ticks outside viewport when viewportExtentPx > 0", () => {
    const ticks = computeGenerationRulerTicks({
      minGeneration: 1,
      maxGeneration: 20,
      activeGeneration: null,
      viewportOffsetPx: -500,
      zoom: 1,
      viewportExtentPx: 200,
      stepWorld: 100,
      originWorld: 0,
      minLabelSpacingPx: 50,
    });
    expect(ticks.length).toBeLessThan(20);
    expect(ticks[0].generation).toBeGreaterThan(1);
    expect(ticks[ticks.length - 1].generation).toBeLessThan(20);
  });

  it("computes zoom control state with epsilon boundary tolerance and NaN fallback", () => {
    expect(computeZoomControlState(1, 0.45, 1.8)).toEqual({
      zoomPercent: 100,
      canZoomIn: true,
      canZoomOut: true,
    });
    expect(computeZoomControlState(1.8, 0.45, 1.8)).toEqual({
      zoomPercent: 180,
      canZoomIn: false,
      canZoomOut: true,
    });
    expect(computeZoomControlState(0.45, 0.45, 1.8)).toEqual({
      zoomPercent: 45,
      canZoomIn: true,
      canZoomOut: false,
    });
    expect(computeZoomControlState(Number.NaN, 0.45, 1.8)).toEqual({
      zoomPercent: 100,
      canZoomIn: true,
      canZoomOut: true,
    });
  });
});

describe("permissions", () => {
  it("enforces ADR-0077 canLocateSelfInLineage", () => {
    expect(
      canLocateSelfInLineage({ personId: "p1", lineageId: "lin1" }, "lin1"),
    ).toBe(true);
    expect(
      canLocateSelfInLineage({ personId: "p1", lineageId: "lin1" }, "lin2"),
    ).toBe(false);
    expect(canLocateSelfInLineage(null, "lin1")).toBe(false);
    expect(
      canLocateSelfInLineage({ personId: "", lineageId: "lin1" }, "lin1"),
    ).toBe(false);
  });

  it("enforces role-based canEditPerson and canAddRelative", () => {
    expect(canEditPerson("owner", null, "p1")).toBe(true);
    expect(canEditPerson("editor", null, "p1")).toBe(true);
    expect(canEditPerson("viewer", { personId: "p1" }, "p1")).toBe(true);
    expect(canEditPerson("viewer", { personId: "p1" }, "p2")).toBe(false);
    expect(canEditPerson("viewer", null, "p1")).toBe(false);
    expect(canEditPerson("owner", null, "")).toBe(false);

    expect(canAddRelative("owner")).toBe(true);
    expect(canAddRelative("editor")).toBe(true);
    expect(canAddRelative("viewer")).toBe(false);
    expect(canAddRelative(null)).toBe(false);
  });
});
