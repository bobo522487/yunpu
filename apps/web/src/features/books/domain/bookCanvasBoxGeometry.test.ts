import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MIN_BOX_SIZE_MM,
  RESIZE_HANDLES,
  computeDragBoxWithSnap,
  computeResizeBoxWithSnap,
  formatDimensionPill,
  type CanvasBoxMm,
} from './bookCanvasBoxGeometry';

const __dirname = dirname(fileURLToPath(import.meta.url));
const readRel = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf-8');

const PAGE_TARGETS = {
  pageWidthMm: 210,
  pageHeightMm: 285,
  marginMm: 12,
};

describe('ADR-0211 PR 2 Canvas Box Geometry, 8-Handle Resize & Magnetic Snap', () => {
  it('moves freely with 0.1mm rounding and clamps to non-negative coordinates', () => {
    const start: CanvasBoxMm = { x: 20, y: 30, width: 60, height: 24 };
    const result = computeDragBoxWithSnap(start, 15.34, 8.66, PAGE_TARGETS);
    expect(result.box).toEqual({ x: 35.3, y: 38.7, width: 60, height: 24 });
    expect(result.guides).toEqual([]);

    const clamped = computeDragBoxWithSnap(start, -40, -50, PAGE_TARGETS, {
      snapEnabled: false,
    });
    expect(clamped.box.x).toBe(0);
    expect(clamped.box.y).toBe(0);
  });

  it('snaps component center to page horizontal & vertical centerlines and emits center guides', () => {
    // Page center is (105, 142.5). Box width=60 -> center at x=75; height=25 -> center at y=130.
    const start: CanvasBoxMm = { x: 40, y: 80, width: 60, height: 25 };
    const result = computeDragBoxWithSnap(start, 36.2, 49.1, PAGE_TARGETS);
    // Raw x=76.2 (center 106.2, within 2mm of 105) -> snapped x=75
    // Raw y=129.1 (center 141.6, within 2mm of 142.5) -> snapped y=130
    expect(result.box.x).toBe(75);
    expect(result.box.y).toBe(130);
    expect(result.guides).toEqual([
      { axis: 'x', positionMm: 105, kind: 'center' },
      { axis: 'y', positionMm: 142.5, kind: 'center' },
    ]);
  });

  it('snaps component edges to left/right/top/bottom page margins and bypasses snap when Alt is held', () => {
    const start: CanvasBoxMm = { x: 20, y: 20, width: 50, height: 20 };
    const snapped = computeDragBoxWithSnap(start, -7.2, -8.8, PAGE_TARGETS);
    // Raw x=12.8 -> snaps to margin 12; raw y=11.2 -> snaps to margin 12
    expect(snapped.box.x).toBe(12);
    expect(snapped.box.y).toBe(12);
    expect(snapped.guides).toEqual([
      { axis: 'x', positionMm: 12, kind: 'margin' },
      { axis: 'y', positionMm: 12, kind: 'margin' },
    ]);

    const bypassed = computeDragBoxWithSnap(start, -7.2, -8.8, PAGE_TARGETS, {
      snapEnabled: false,
    });
    expect(bypassed.box.x).toBe(12.8);
    expect(bypassed.box.y).toBe(11.2);
    expect(bypassed.guides).toEqual([]);
  });

  it('supports all 8 resize handles (4 corners + 4 edge midpoints) and enforces minimum box size', () => {
    expect(RESIZE_HANDLES).toEqual(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']);
    const start: CanvasBoxMm = { x: 40, y: 50, width: 80, height: 40 };

    // Southeast corner expands W/H keeping x/y anchored
    const se = computeResizeBoxWithSnap(start, 'se', 15, 10, PAGE_TARGETS, {
      snapEnabled: false,
    });
    expect(se.box).toEqual({ x: 40, y: 50, width: 95, height: 50 });

    // Northwest corner shifts x/y while anchoring right/bottom edges (120, 90)
    const nw = computeResizeBoxWithSnap(start, 'nw', -10, -5, PAGE_TARGETS, {
      snapEnabled: false,
    });
    expect(nw.box).toEqual({ x: 30, y: 45, width: 90, height: 45 });

    // West midpoint shrinking past right edge clamps to MIN_BOX_SIZE_MM
    const collapsed = computeResizeBoxWithSnap(start, 'w', 200, 0, PAGE_TARGETS, {
      snapEnabled: false,
    });
    expect(collapsed.box.width).toBe(MIN_BOX_SIZE_MM);
    expect(collapsed.box.x).toBe(120 - MIN_BOX_SIZE_MM);

    // East edge snaps to right margin (210 - 12 = 198)
    const snappedEast = computeResizeBoxWithSnap(start, 'e', 77.2, 0, PAGE_TARGETS);
    expect(snappedEast.box.x + snappedEast.box.width).toBe(198);
    expect(snappedEast.guides).toEqual([
      { axis: 'x', positionMm: 198, kind: 'margin' },
    ]);

    // Shift-key corner resize preserves aspect ratio (80 / 40 = 2.0)
    const locked = computeResizeBoxWithSnap(start, 'se', 20, 3, PAGE_TARGETS, {
      snapEnabled: false,
      lockAspect: true,
    });
    expect(locked.box.width).toBe(100);
    expect(locked.box.height).toBe(50);
  });

  it('formats Figma-style live mm dimension & coordinate pills', () => {
    const box: CanvasBoxMm = { x: 24.5, y: 30, width: 80, height: 32.4 };
    expect(formatDimensionPill(box, 'drag')).toBe('X 24.5 · Y 30 mm');
    expect(formatDimensionPill(box, 'resize')).toBe('80 × 32.4 mm');
  });

  it('wires direct drag, 8-handle resize, snap guides, and dimension pill cleanly across overlay and actions', () => {
    const overlaySrc = readRel('../components/BookCanvasDesignOverlay.tsx');
    const actionsSrc = readRel('../hooks/useBookCanvasComponentActions.ts');
    const workspaceSrc = readRel('../components/BookWorkspace.tsx');

    expect(overlaySrc).toContain('canvas-resize-handle-');
    expect(overlaySrc).toContain('canvas-live-dimension-pill');
    expect(overlaySrc).toContain('canvas-snap-guide-x-');
    expect(overlaySrc).toContain('canvas-snap-guide-y-');
    expect(overlaySrc).toContain('onUpdateComponentBox');
    expect(actionsSrc).toContain('handleUpdateComponentBox');
    expect(workspaceSrc).toContain(
      'onUpdateComponentBox={canvasActions.handleUpdateComponentBox}',
    );

    for (const src of [overlaySrc, actionsSrc]) {
      expect(src).not.toMatch(/text-\[1[01]px\]/);
      expect(src).not.toContain('谱系');
      expect(src).not.toContain('族员');
    }
  });
});
