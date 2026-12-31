import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  CompiledLineageTreeBody,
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

  it('renders vertical style_1 with left plaques, black lines by default, solid/hollow gender dots, 始祖, P-page continuation, and personPageRef modes', () => {
    const html = renderToStaticMarkup(
      React.createElement(CompiledLineageTreeBody, {
        body: {
          kind: 'lineage_tree',
          title: '',
          direction: 'vertical',
          variant: 'style_1',
          chartGeometry: 'su_beads',
          eulerChartMode: 'split',
          generationsPerPage: 5,
          generations: [1, 2, 3, 4, 5],
          showSpouse: false,
          personPageRefMode: 'beside_chinese',
          persons: [
            { id: 'a1', name: '李渊', generation: 1, fatherId: null, sex: 'male', shixiPageRef: 7 },
            { id: 'a2', name: '平阳', generation: 2, fatherId: 'a1', sex: 'female', shixiPageRef: 9 },
          ],
          typography: {
            body: { fontFamily: 'song', fontSizePt: 11 },
            h1: { fontFamily: 'song', fontSizePt: 16 },
            h2: { fontFamily: 'song', fontSizePt: 14 },
            h3: { fontFamily: 'song', fontSizePt: 12 },
            lineHeight: 1.6,
          },
        },
        pageNumberStyle: 'arabic',
      }),
    );
    expect(html).toContain('data-diaoxian-line-color="black"');
    expect(html).toContain('stroke="#1c1815"');
    expect(html).toContain('bg-[#1c1815]');
    expect(html).toContain('bg-white border-[1.5px] border-[#1c1815]');
    expect(html).toContain('data-testid="diaoxian-ancestor-label"');
    expect(html).toContain('始祖');
    expect(html).toContain('data-testid="diaoxian-beside-page-ref"');
    expect(html).toContain('>七<');
    expect(html).toContain('一世');
    expect(html).toContain('五世');
  });

  it('renders vertical style_1 top continuation band without P prefix, omits 下接, uses uniform font size, and top-aligns spouses with sanitized /n', () => {
    const html = renderToStaticMarkup(
      React.createElement(CompiledLineageTreeBody, {
        body: {
          kind: 'lineage_tree',
          title: '',
          direction: 'vertical',
          variant: 'style_1',
          chartGeometry: 'su_beads',
          eulerChartMode: 'split',
          generationsPerPage: 5,
          generations: [6, 7, 8, 9, 10],
          showSpouse: true,
          personPageRefMode: 'below_arabic',
          persons: [
            {
              id: 'c1',
              name: '李建成',
              generation: 6,
              fatherId: 'prev-f',
              parentContinuationName: '承前页·李渊下',
              parentOnPrevPage: true,
              continuationFromPageRef: 2,
              continuationPageRef: 9,
              sex: 'male',
              spouses: [{ prefix: '/n配\n', name: '郑观音/n' }],
            },
          ],
          typography: {
            body: { fontFamily: 'song', fontSizePt: 11 },
            h1: { fontFamily: 'song', fontSizePt: 16 },
            h2: { fontFamily: 'song', fontSizePt: 14 },
            h3: { fontFamily: 'song', fontSizePt: 12 },
            lineHeight: 1.6,
          },
        },
        pageNumberStyle: 'arabic',
      }),
    );

    expect(html).toContain('data-testid="diaoxian-continuation-back"');
    expect(html).toContain('李渊之子');
    expect(html).not.toContain('P2');
    expect(html).toContain('>2<');
    expect(html).toContain('bottom-full');
    expect(html).not.toContain('下接');
    expect(html).toContain('text-[13px]');
    expect(html).not.toContain('text-[15px]');
    expect(html).toContain('left-full top-0');
    expect(html).toContain('flex items-start');
    expect(html).toContain('郑观音');
    expect(html).not.toContain('/n');
    expect(html).not.toContain('\n配');
  });
});
