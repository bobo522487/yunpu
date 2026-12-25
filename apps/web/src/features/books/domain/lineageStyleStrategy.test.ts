import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import {
  getLineageStyleStrategy,
  LINEAGE_STYLE_STRATEGY_REGISTRY,
  LIST_IMPLEMENTED_LINEAGE_STYLES,
} from './lineageStyleStrategy';

describe('lineageStyleStrategy (ADR-0182)', () => {
  it('registers all 5 canonical styles with euler/su/modern implemented and pagoda/dieji reserved', () => {
    expect(LIST_IMPLEMENTED_LINEAGE_STYLES).toEqual([
      'euler',
      'su',
      'modern_double',
    ]);
    expect(LINEAGE_STYLE_STRATEGY_REGISTRY.euler.implemented).toBe(true);
    expect(LINEAGE_STYLE_STRATEGY_REGISTRY.su.implemented).toBe(true);
    expect(LINEAGE_STYLE_STRATEGY_REGISTRY.modern_double.implemented).toBe(true);
    expect(LINEAGE_STYLE_STRATEGY_REGISTRY.pagoda.implemented).toBe(false);
    expect(LINEAGE_STYLE_STRATEGY_REGISTRY.dieji.implemented).toBe(false);
  });

  it('normalizes legacy conflicting layouts without throwing', () => {
    // 老快照若给欧式误配了 horizontal + 8世，无损收敛回 vertical + 6世
    const euler = getLineageStyleStrategy('euler');
    const normEuler = euler.normalizeLayout({
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'euler',
      lineageTreeStyle: 'horizontal',
      lineageTreeGenerations: 8,
      eulerChartMode: 'inline_brief',
    });
    expect(normEuler.chartGeometry).toBe('euler_grid');
    expect(normEuler.chartDirection).toBe('vertical');
    expect(normEuler.generationsPerPage).toBe(6);
    expect(normEuler.eulerChartMode).toBe('inline_brief');

    // 老快照若给现代式误配了 vertical + vertical 正文，收敛为 horizontal
    const modern = getLineageStyleStrategy('modern_double');
    const normModern = modern.normalizeLayout({
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'modern_double',
      lineageTreeStyle: 'vertical',
      registerDirection: 'vertical',
    });
    expect(normModern.chartGeometry).toBe('modern_horizontal');
    expect(normModern.chartDirection).toBe('horizontal');
    expect(normModern.registerDirection).toBe('horizontal');
  });

  it('distinguishes euler_grid vs su_beads vs modern_horizontal geometries and budgets', () => {
    const euler = getLineageStyleStrategy('euler');
    const su = getLineageStyleStrategy('su');
    const modern = getLineageStyleStrategy('modern_double');

    expect(euler.resolveChartPageBudget('thread_185x290', 'split')).toEqual({
      maxUnitsPerPage: 13,
      maxLeavesPerPage: 12,
    });
    expect(
      euler.resolveChartPageBudget('thread_185x290', 'inline_brief'),
    ).toEqual({
      maxUnitsPerPage: 10,
      maxLeavesPerPage: 8,
    });
    expect(su.resolveChartPageBudget('thread_185x290', 'split')).toEqual({
      maxUnitsPerPage: 16,
      maxLeavesPerPage: 10,
    });
    expect(su.resolveChartPageBudget('d16_210x285', 'split')).toEqual({
      maxUnitsPerPage: 18,
      maxLeavesPerPage: 10,
    });
    expect(euler.resolveRegisterLayout('vertical', 'style_1')).toBe(
      'euler_vertical_grid',
    );
    expect(su.resolveRegisterLayout('vertical', 'style_2')).toBe(
      'su_vertical_flow',
    );
    expect(euler.resolveRegisterLayout('horizontal', 'style_1')).toBe(
      'modern_horizontal_flow',
    );
    expect(modern.resolveRegisterLayout('horizontal', 'style_1')).toBe(
      'modern_horizontal_flow',
    );
  });

  it('declares pagoda and dieji contracts accurately', () => {
    const pagoda = getLineageStyleStrategy('pagoda');
    expect(pagoda.hasChart).toBe(true);
    expect(pagoda.chartGeometry).toBe('pagoda_pyramid');
    expect(pagoda.allowedGenerationsPerPage).toEqual([4, 5]);

    const dieji = getLineageStyleStrategy('dieji');
    expect(dieji.hasChart).toBe(false);
    expect(dieji.forceIndexTable).toBe(true);
    expect(dieji.bindingMode).toBe('register_only');
    expect(dieji.chartGeometry).toBe('none');
  });
});
