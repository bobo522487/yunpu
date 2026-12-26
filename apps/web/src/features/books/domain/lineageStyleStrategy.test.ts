import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import {
  getLineageStyleStrategy,
  LINEAGE_STYLE_STRATEGY_REGISTRY,
  LIST_IMPLEMENTED_LINEAGE_STYLES,
  resolveChartGeometryForSelection,
  resolveRegisterLayoutKind,
} from './lineageStyleStrategy';

describe('lineageStyleStrategy (ADR-0182 / ADR-0192)', () => {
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

  it('preserves explicit orthogonal directions and styles across all implemented presets (ADR-0192)', () => {
    const euler = getLineageStyleStrategy('euler');
    expect(euler.allowedChartDirections).toEqual(['vertical', 'horizontal']);
    expect(euler.allowedRegisterDirections).toEqual(['vertical', 'horizontal']);
    expect(euler.allowedRegisterStyles).toEqual(['euler_grid', 'flow', 'modern_table']);

    const normEulerHoriz = euler.normalizeLayout({
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'euler',
      lineageTreeStyle: 'horizontal',
      lineageTreeVariant: 'euler',
      lineageTreeGenerations: 8,
      eulerChartMode: 'inline_brief',
      registerStyle: 'flow',
      registerDirection: 'horizontal',
    });
    expect(normEulerHoriz.chartDirection).toBe('horizontal');
    expect(normEulerHoriz.chartVariant).toBe('style_1');
    expect(normEulerHoriz.chartGeometry).toBe('modern_horizontal');
    expect(normEulerHoriz.generationsPerPage).toBe(8);
    expect(normEulerHoriz.registerStyle).toBe('flow');
    expect(normEulerHoriz.registerDirection).toBe('horizontal');

    const modern = getLineageStyleStrategy('modern_double');
    expect(modern.allowedChartDirections).toEqual(['vertical', 'horizontal']);
    expect(modern.allowedRegisterDirections).toEqual(['vertical', 'horizontal']);
    expect(modern.allowedRegisterStyles).toEqual(['euler_grid', 'flow', 'modern_table']);

    const normModernVert = modern.normalizeLayout({
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'modern_double',
      lineageTreeStyle: 'vertical',
      lineageTreeVariant: 'euler',
      registerStyle: 'euler_grid',
      registerDirection: 'vertical',
    });
    expect(normModernVert.chartDirection).toBe('vertical');
    expect(normModernVert.chartVariant).toBe('euler');
    expect(normModernVert.chartGeometry).toBe('euler_grid');
    expect(normModernVert.registerStyle).toBe('euler_grid');
    expect(normModernVert.registerDirection).toBe('vertical');

    // Legacy defaults still resolve cleanly when optional fields are omitted
    const legacyEuler = euler.normalizeLayout({
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'euler',
    });
    expect(legacyEuler.chartDirection).toBe('vertical');
    expect(legacyEuler.chartVariant).toBe('euler');
    expect(legacyEuler.chartGeometry).toBe('euler_grid');
    expect(legacyEuler.registerStyle).toBe('euler_grid');
    expect(legacyEuler.registerDirection).toBe('vertical');

    // ADR-0195: legacy modern_double with 'flow' or omitted registerStyle upgrades to 'modern_table'
    const upgradedModern = modern.normalizeLayout({
      ...DEFAULT_BOOK_LAYOUT,
      lineageStyle: 'modern_double',
      registerStyle: 'flow',
      registerDirection: 'horizontal',
    });
    expect(upgradedModern.registerStyle).toBe('modern_table');
  });

  it('resolves the 2x2 register matrix independently from headerStyle (no header hijacking)', () => {
    expect(resolveRegisterLayoutKind('euler_grid', 'vertical')).toBe(
      'euler_vertical_grid',
    );
    expect(resolveRegisterLayoutKind('euler_grid', 'horizontal')).toBe(
      'euler_horizontal_grid',
    );
    expect(resolveRegisterLayoutKind('flow', 'vertical')).toBe(
      'su_vertical_flow',
    );
    expect(resolveRegisterLayoutKind('flow', 'horizontal')).toBe(
      'modern_horizontal_flow',
    );
    expect(resolveRegisterLayoutKind('modern_table', 'horizontal')).toBe(
      'modern_horizontal_table',
    );
    expect(resolveRegisterLayoutKind('modern_table', 'vertical')).toBe(
      'su_vertical_flow',
    );

    const euler = getLineageStyleStrategy('euler');
    const su = getLineageStyleStrategy('su');
    const modern = getLineageStyleStrategy('modern_double');

    // Changing headerStyle to style_3 / none MUST NOT force vertical registers into horizontal
    expect(euler.resolveRegisterLayout('vertical', 'style_3', 'euler_grid')).toBe(
      'euler_vertical_grid',
    );
    expect(euler.resolveRegisterLayout('vertical', 'none', 'euler_grid')).toBe(
      'euler_vertical_grid',
    );
    expect(su.resolveRegisterLayout('vertical', 'style_3', 'flow')).toBe(
      'su_vertical_flow',
    );
    expect(modern.resolveRegisterLayout('vertical', 'none', 'flow')).toBe(
      'su_vertical_flow',
    );
    expect(
      modern.resolveRegisterLayout('horizontal', 'style_1', 'euler_grid'),
    ).toBe('euler_horizontal_grid');
  });

  it('resolves chart geometry solely from (direction, variant) and budgets by geometry', () => {
    expect(resolveChartGeometryForSelection('vertical', 'euler')).toBe(
      'euler_grid',
    );
    expect(resolveChartGeometryForSelection('vertical', 'style_2')).toBe(
      'su_beads',
    );
    expect(resolveChartGeometryForSelection('horizontal', 'style_1')).toBe(
      'modern_horizontal',
    );

    const euler = getLineageStyleStrategy('euler');
    expect(
      euler.resolveChartPageBudget('thread_185x290', 'split', 'euler_grid'),
    ).toEqual({
      maxUnitsPerPage: 13,
      maxLeavesPerPage: 12,
    });
    expect(
      euler.resolveChartPageBudget(
        'thread_185x290',
        'inline_brief',
        'euler_grid',
      ),
    ).toEqual({
      maxUnitsPerPage: 10,
      maxLeavesPerPage: 8,
    });
    expect(
      euler.resolveChartPageBudget('d16_210x285', 'split', 'su_beads'),
    ).toEqual({
      maxUnitsPerPage: 18,
      maxLeavesPerPage: 10,
    });
    expect(
      euler.resolveChartPageBudget(
        'k16_185x260',
        'split',
        'modern_horizontal',
      ),
    ).toEqual({
      maxUnitsPerPage: 14,
      maxLeavesPerPage: 16,
    });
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
