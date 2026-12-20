import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeDiaoxianFitMetrics } from './CompiledLineageTreeBody';

describe('CompiledLineageTreeBody — no-scrollbar auto-fit', () => {
  it('keeps baseStepPx and scale 1 when content fits comfortably', () => {
    const result = computeDiaoxianFitMetrics({
      count: 8,
      baseStepPx: 54,
      minStepPx: 36,
      extraPaddingPx: 42,
      availableHeightPx: 580,
    });

    expect(result.stepPx).toBe(54);
    expect(result.contentHeightPx).toBe(8 * 54 + 42);
    expect(result.scale).toBe(1);
  });

  it('compresses stepPx within [minStepPx, baseStepPx] without shrinking scale when rows exceed default height', () => {
    const result = computeDiaoxianFitMetrics({
      count: 14,
      baseStepPx: 54,
      minStepPx: 36,
      extraPaddingPx: 42,
      availableHeightPx: 580,
    });

    expect(result.stepPx).toBe(38);
    expect(result.contentHeightPx).toBeLessThanOrEqual(580);
    expect(result.scale).toBe(1);
  });

  it('applies uniform scale < 1 when even minStepPx exceeds available page height', () => {
    const result = computeDiaoxianFitMetrics({
      count: 18,
      baseStepPx: 68,
      minStepPx: 48,
      extraPaddingPx: 42,
      availableHeightPx: 560,
    });

    expect(result.stepPx).toBe(48);
    expect(result.scale).toBeLessThan(1);
    expect(result.contentHeightPx * result.scale).toBeCloseTo(560, 1);
  });

  it('falls back to baseStepPx and scale 1 when viewport height is not yet measured', () => {
    const result = computeDiaoxianFitMetrics({
      count: 12,
      baseStepPx: 84,
      minStepPx: 66,
      extraPaddingPx: 0,
      availableHeightPx: null,
    });

    expect(result.stepPx).toBe(84);
    expect(result.contentHeightPx).toBe(12 * 84);
    expect(result.scale).toBe(1);
  });

  it('never renders internal scrollbars (overflow-auto / overflow-y-auto) in CompiledLineageTreeBody', () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, 'CompiledLineageTreeBody.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/\boverflow-(?:y-)?auto\b/);
    expect(source).not.toMatch(/\boverflow-(?:y-)?scroll\b/);
  });
});
