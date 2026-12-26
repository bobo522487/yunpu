import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  computeDiaoxianFitMetrics,
  computeVerticalNodeAnchorMetrics,
} from './CompiledLineageTreeBody';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';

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

  it('computes exact vertical diaoxian dot center and bottom exit matching caption presence and name length', () => {
    const plain = computeVerticalNodeAnchorMetrics({
      tierTopY: 0,
      tierHeightPx: 96,
      hasTopCaption: false,
      hasBottomCaption: false,
      nameLength: 1,
      isFirstTierLarge: false,
    });
    const withTop = computeVerticalNodeAnchorMetrics({
      tierTopY: 0,
      tierHeightPx: 96,
      hasTopCaption: true,
      hasBottomCaption: false,
      nameLength: 1,
      isFirstTierLarge: false,
    });
    const longWithBottom = computeVerticalNodeAnchorMetrics({
      tierTopY: 96,
      tierHeightPx: 96,
      hasTopCaption: false,
      hasBottomCaption: true,
      nameLength: 3,
      isFirstTierLarge: false,
    });

    expect(plain.dotCenterY).toBe(5);
    expect(withTop.dotCenterY).toBe(17);
    expect(longWithBottom.bottomY).toBeGreaterThan(plain.bottomY + 96);
    expect(longWithBottom.bottomY).toBeLessThanOrEqual(190);
  });

  it('aligns horizontal xs plaque height to 20px, renders 9-slice PNG borders for style_2..style_7, and gives vertical plaques uncrushed spacing', () => {
    const hHtml = renderToStaticMarkup(
      React.createElement(GenerationTitlePlaque, {
        styleId: 'style_1',
        label: '第十一世',
        orientation: 'horizontal',
        size: 'xs',
      }),
    );
    expect(hHtml).toContain('h-[20px]');

    const vStyle7Html = renderToStaticMarkup(
      React.createElement(GenerationTitlePlaque, {
        styleId: 'style_7',
        label: '第十一世',
        orientation: 'vertical',
        size: 'xs',
      }),
    );
    expect(vStyle7Html).toContain(
      'data-gen-plaque-image="/images/generation-plaques/style_7.png"',
    );
    expect(vStyle7Html).toContain('border-image-source:url(/images/generation-plaques/style_7.png)');
    expect(vStyle7Html).toContain('border-image-repeat:stretch');
    expect(vStyle7Html).toContain('min-w-[24px]');
    expect(vStyle7Html).toContain('min-h-[64px]');
    expect(vStyle7Html).toContain('leading-[1.2]');

    const hStyle7SmHtml = renderToStaticMarkup(
      React.createElement(GenerationTitlePlaque, {
        styleId: 'style_7',
        label: '样式七',
        orientation: 'horizontal',
        size: 'sm',
      }),
    );
    expect(hStyle7SmHtml).toContain('padding-top:10px');
    expect(hStyle7SmHtml).toContain('padding-bottom:10px');
    expect(hStyle7SmHtml).toContain('min-height:32px');

    for (const id of [
      'style_2',
      'style_3',
      'style_4',
      'style_5',
      'style_6',
    ] as const) {
      const html = renderToStaticMarkup(
        React.createElement(GenerationTitlePlaque, {
          styleId: id,
          label: '第一世',
          orientation: 'horizontal',
          size: 'sm',
        }),
      );
      expect(html).toContain(
        `data-gen-plaque-image="/images/generation-plaques/${id}.png"`,
      );
      expect(html).toContain(`border-image-source:url(/images/generation-plaques/${id}.png)`);
      expect(html).toContain('border-image-repeat:round');
    }

    const vShortHtml = renderToStaticMarkup(
      React.createElement(GenerationTitlePlaque, {
        styleId: 'style_1',
        label: '一世',
        orientation: 'vertical',
        size: 'xs',
      }),
    );
    expect(vShortHtml).toContain('min-h-[64px]');
    expect(vShortHtml).toContain('justify-center');
  });
});
