import type {
  BookChartMemberScope,
  BookEulerChartMode,
  BookLineageStyle,
  BookLineageTreeVariant,
  BookPaperSize,
  BookRegisterDirection,
  BookRegisterStyle,
  BookWritingDirection,
} from '@yunpu/shared';
import type { BookLayoutConfig } from '../types';

/**
 * 可插拔世系体例预设与正交策略引擎（ADR-0182 / ADR-0192）：
 * - 顶层体例（euler / su / modern_double）仅作为默认 Preset；
 * - 世系图（direction × variant）与世系表（registerStyle × registerDirection）彻底正交解耦，
 *   支持跨体例多对多自由组合；页眉等装饰设置不干涉正文排向。
 */

export type ExtensibleLineageStyle = BookLineageStyle | 'pagoda' | 'dieji';

export type ChartGeometryKind =
  | 'euler_grid'
  | 'su_beads'
  | 'modern_horizontal'
  | 'pagoda_pyramid'
  | 'none';

export type RegisterLayoutKind =
  | 'euler_vertical_grid'
  | 'euler_horizontal_grid'
  | 'su_vertical_flow'
  | 'modern_horizontal_flow'
  | 'modern_horizontal_table'
  | 'dieji_text';

export type StyleBindingMode = 'split' | 'integrated_optional' | 'register_only';

export interface LineageStyleCapabilities {
  id: ExtensibleLineageStyle;
  label: string;
  implemented: boolean;
  hasChart: boolean;
  bindingMode: StyleBindingMode;
  chartGeometry: ChartGeometryKind;
  defaultChartDirection: BookWritingDirection;
  defaultChartVariant: BookLineageTreeVariant;
  allowedChartDirections: readonly BookWritingDirection[];
  defaultGenerationsPerPage: number;
  allowedGenerationsPerPage: readonly number[];
  defaultRegisterStyle: BookRegisterStyle;
  allowedRegisterStyles: readonly BookRegisterStyle[];
  defaultRegisterDirection: BookRegisterDirection;
  allowedRegisterDirections: readonly BookRegisterDirection[];
  supportsEulerInlineBrief: boolean;
  supportsIndependentSpouseRows: boolean;
  forceIndexTable: boolean;
}

export interface NormalizedStyleOptions {
  chartGeometry: ChartGeometryKind;
  chartDirection: BookWritingDirection;
  chartVariant: BookLineageTreeVariant;
  generationsPerPage: number;
  chartMemberScope: BookChartMemberScope;
  registerStyle: BookRegisterStyle;
  registerDirection: BookRegisterDirection;
  eulerChartMode: BookEulerChartMode;
}

export interface ChartPageBudget {
  maxUnitsPerPage: number;
  maxLeavesPerPage: number;
}

export interface LineageStyleStrategy extends LineageStyleCapabilities {
  normalizeLayout(layout: BookLayoutConfig): NormalizedStyleOptions;
  resolveChartPageBudget(
    paperSize: BookPaperSize | undefined,
    eulerChartMode: BookEulerChartMode,
    chartGeometry?: ChartGeometryKind,
  ): ChartPageBudget;
  resolveRegisterLayout(
    registerDirection: BookRegisterDirection,
    headerStyle?: BookLayoutConfig['headerStyle'],
    registerStyle?: BookRegisterStyle,
  ): RegisterLayoutKind;
}

/** 世系表正交矩阵解析（ADR-0192 / ADR-0195）。 */
export function resolveRegisterLayoutKind(
  registerStyle: BookRegisterStyle,
  registerDirection: BookRegisterDirection,
): RegisterLayoutKind {
  if (registerStyle === 'euler_grid') {
    return registerDirection === 'horizontal'
      ? 'euler_horizontal_grid'
      : 'euler_vertical_grid';
  }
  if (registerStyle === 'modern_table') {
    return registerDirection === 'horizontal'
      ? 'modern_horizontal_table'
      : 'su_vertical_flow';
  }
  return registerDirection === 'horizontal'
    ? 'modern_horizontal_flow'
    : 'su_vertical_flow';
}

/** 世系图几何骨架完全由 (direction, variant) 决定，不再读取顶层 lineageStyle（ADR-0192）。 */
export function resolveChartGeometryForSelection(
  direction: BookWritingDirection,
  variant: BookLineageTreeVariant,
): ChartGeometryKind {
  if (direction === 'horizontal') return 'modern_horizontal';
  return variant === 'euler' ? 'euler_grid' : 'su_beads';
}

/** 按实际生效的世系图几何骨架解析单页密度预算。 */
export function resolveChartPageBudgetForGeometry(
  chartGeometry: ChartGeometryKind,
  paperSize: BookPaperSize | undefined,
  eulerChartMode: BookEulerChartMode,
): ChartPageBudget {
  switch (chartGeometry) {
    case 'euler_grid':
      return eulerChartMode === 'inline_brief'
        ? { maxUnitsPerPage: 10, maxLeavesPerPage: 8 }
        : { maxUnitsPerPage: 13, maxLeavesPerPage: 12 };
    case 'su_beads':
      return {
        maxUnitsPerPage: paperSize === 'd16_210x285' ? 18 : 16,
        maxLeavesPerPage: 10,
      };
    case 'modern_horizontal':
      return {
        maxUnitsPerPage: paperSize === 'k16_185x260' ? 14 : 16,
        maxLeavesPerPage: 16,
      };
    case 'pagoda_pyramid':
      return { maxUnitsPerPage: 12, maxLeavesPerPage: 8 };
    case 'none':
      return { maxUnitsPerPage: 0, maxLeavesPerPage: 0 };
  }
}

function clampGenerations(
  requested: number | undefined,
  allowed: readonly number[],
  fallback: number,
): number {
  if (typeof requested === 'number' && Number.isFinite(requested)) {
    if (allowed.includes(requested)) return requested;
    if (allowed.length > 0) {
      const min = Math.min(...allowed);
      const max = Math.max(...allowed);
      return Math.min(max, Math.max(min, Math.round(requested)));
    }
  }
  return fallback;
}

function normalizeOrthogonalLayout(
  strategy: Pick<
    LineageStyleCapabilities,
    | 'defaultChartDirection'
    | 'defaultChartVariant'
    | 'defaultGenerationsPerPage'
    | 'defaultRegisterStyle'
    | 'defaultRegisterDirection'
  >,
  layout: BookLayoutConfig,
): NormalizedStyleOptions {
  const chartDirection: BookWritingDirection =
    layout.lineageTreeStyle === 'horizontal' ||
    layout.lineageTreeStyle === 'vertical'
      ? layout.lineageTreeStyle
      : strategy.defaultChartDirection;
  const rawVariant: BookLineageTreeVariant =
    layout.lineageTreeVariant ??
    (chartDirection === 'vertical' ? strategy.defaultChartVariant : 'style_1');
  const chartVariant: BookLineageTreeVariant =
    chartDirection === 'horizontal' && rawVariant === 'euler'
      ? 'style_1'
      : rawVariant;
  const chartGeometry = resolveChartGeometryForSelection(
    chartDirection,
    chartVariant,
  );
  const allowedGens =
    chartGeometry === 'euler_grid' ? ([5, 6] as const) : ([5, 6, 7, 8] as const);
  const registerDirection: BookRegisterDirection =
    layout.registerDirection === 'horizontal' ||
    layout.registerDirection === 'vertical'
      ? layout.registerDirection
      : strategy.defaultRegisterDirection;
  const registerStyle: BookRegisterStyle =
    layout.registerStyle === 'euler_grid' ||
    layout.registerStyle === 'flow' ||
    layout.registerStyle === 'modern_table'
      ? layout.registerStyle
      : strategy.defaultRegisterStyle;
  const chartMemberScope: BookChartMemberScope =
    layout.chartMemberScope === 'male_only_in_chart'
      ? 'male_only_in_chart'
      : 'all_members';
  const eulerChartMode: BookEulerChartMode =
    layout.eulerChartMode === 'inline_brief' ? 'inline_brief' : 'split';

  return {
    chartGeometry,
    chartDirection,
    chartVariant,
    generationsPerPage: clampGenerations(
      layout.lineageTreeGenerations,
      allowedGens,
      chartGeometry === 'euler_grid' ? 5 : strategy.defaultGenerationsPerPage,
    ),
    chartMemberScope,
    registerStyle,
    registerDirection,
    eulerChartMode,
  };
}

const eulerStrategy: LineageStyleStrategy = {
  id: 'euler',
  label: '欧式',
  implemented: true,
  hasChart: true,
  bindingMode: 'integrated_optional',
  chartGeometry: 'euler_grid',
  defaultChartDirection: 'vertical',
  defaultChartVariant: 'euler',
  allowedChartDirections: ['vertical', 'horizontal'],
  defaultGenerationsPerPage: 5,
  allowedGenerationsPerPage: [5, 6, 7, 8],
  defaultRegisterStyle: 'euler_grid',
  allowedRegisterStyles: ['euler_grid', 'flow', 'modern_table'],
  defaultRegisterDirection: 'vertical',
  allowedRegisterDirections: ['vertical', 'horizontal'],
  supportsEulerInlineBrief: true,
  supportsIndependentSpouseRows: false,
  forceIndexTable: false,
  normalizeLayout(layout) {
    return normalizeOrthogonalLayout(this, layout);
  },
  resolveChartPageBudget(paperSize, eulerChartMode, chartGeometry) {
    return resolveChartPageBudgetForGeometry(
      chartGeometry ?? this.chartGeometry,
      paperSize,
      eulerChartMode,
    );
  },
  resolveRegisterLayout(registerDirection, _headerStyle, registerStyle) {
    return resolveRegisterLayoutKind(
      registerStyle ?? this.defaultRegisterStyle,
      registerDirection,
    );
  },
};

const suStrategy: LineageStyleStrategy = {
  id: 'su',
  label: '苏式',
  implemented: true,
  hasChart: true,
  bindingMode: 'split',
  chartGeometry: 'su_beads',
  defaultChartDirection: 'vertical',
  defaultChartVariant: 'style_2',
  allowedChartDirections: ['vertical', 'horizontal'],
  defaultGenerationsPerPage: 5,
  allowedGenerationsPerPage: [5, 6, 7, 8],
  defaultRegisterStyle: 'flow',
  allowedRegisterStyles: ['euler_grid', 'flow', 'modern_table'],
  defaultRegisterDirection: 'vertical',
  allowedRegisterDirections: ['vertical', 'horizontal'],
  supportsEulerInlineBrief: false,
  supportsIndependentSpouseRows: false,
  forceIndexTable: false,
  normalizeLayout(layout) {
    return normalizeOrthogonalLayout(this, layout);
  },
  resolveChartPageBudget(paperSize, eulerChartMode, chartGeometry) {
    return resolveChartPageBudgetForGeometry(
      chartGeometry ?? this.chartGeometry,
      paperSize,
      eulerChartMode,
    );
  },
  resolveRegisterLayout(registerDirection, _headerStyle, registerStyle) {
    return resolveRegisterLayoutKind(
      registerStyle ?? this.defaultRegisterStyle,
      registerDirection,
    );
  },
};

const modernDoubleStrategy: LineageStyleStrategy = {
  id: 'modern_double',
  label: '现代式',
  implemented: true,
  hasChart: true,
  bindingMode: 'split',
  chartGeometry: 'modern_horizontal',
  defaultChartDirection: 'horizontal',
  defaultChartVariant: 'style_1',
  allowedChartDirections: ['vertical', 'horizontal'],
  defaultGenerationsPerPage: 6,
  allowedGenerationsPerPage: [5, 6, 7, 8],
  defaultRegisterStyle: 'modern_table',
  allowedRegisterStyles: ['euler_grid', 'flow', 'modern_table'],
  defaultRegisterDirection: 'horizontal',
  allowedRegisterDirections: ['vertical', 'horizontal'],
  supportsEulerInlineBrief: false,
  supportsIndependentSpouseRows: true,
  forceIndexTable: false,
  normalizeLayout(layout) {
    // ADR-0195: 存量 modern_double 家族若仍为旧默认 'flow'，无损升级为 'modern_table' 三列表格
    const upgradedLayout: BookLayoutConfig =
      layout.registerStyle === 'flow'
        ? { ...layout, registerStyle: 'modern_table' }
        : layout;
    return normalizeOrthogonalLayout(this, upgradedLayout);
  },
  resolveChartPageBudget(paperSize, eulerChartMode, chartGeometry) {
    return resolveChartPageBudgetForGeometry(
      chartGeometry ?? this.chartGeometry,
      paperSize,
      eulerChartMode,
    );
  },
  resolveRegisterLayout(registerDirection, _headerStyle, registerStyle) {
    return resolveRegisterLayoutKind(
      registerStyle ?? this.defaultRegisterStyle,
      registerDirection,
    );
  },
};

/** 宝塔式（ADR-0182 预留策略）：图文对照式，始祖居顶居中对称展开 */
const pagodaReservedStrategy: LineageStyleStrategy = {
  id: 'pagoda',
  label: '宝塔式',
  implemented: false,
  hasChart: true,
  bindingMode: 'split',
  chartGeometry: 'pagoda_pyramid',
  defaultChartDirection: 'vertical',
  defaultChartVariant: 'style_1',
  allowedChartDirections: ['vertical'],
  defaultGenerationsPerPage: 5,
  allowedGenerationsPerPage: [4, 5],
  defaultRegisterStyle: 'flow',
  allowedRegisterStyles: ['flow'],
  defaultRegisterDirection: 'horizontal',
  allowedRegisterDirections: ['horizontal', 'vertical'],
  supportsEulerInlineBrief: false,
  supportsIndependentSpouseRows: false,
  forceIndexTable: false,
  normalizeLayout(layout) {
    return {
      chartGeometry: 'pagoda_pyramid',
      chartDirection: 'vertical',
      chartVariant: 'style_1',
      generationsPerPage: clampGenerations(
        layout.lineageTreeGenerations,
        this.allowedGenerationsPerPage,
        this.defaultGenerationsPerPage,
      ),
      chartMemberScope:
        layout.chartMemberScope === 'male_only_in_chart'
          ? 'male_only_in_chart'
          : 'all_members',
      registerStyle: 'flow',
      registerDirection:
        layout.registerDirection === 'vertical' ? 'vertical' : 'horizontal',
      eulerChartMode: 'split',
    };
  },
  resolveChartPageBudget() {
    return { maxUnitsPerPage: 12, maxLeavesPerPage: 8 };
  },
  resolveRegisterLayout() {
    return 'dieji_text';
  },
};

/** 牒记式（ADR-0182 预留策略）：纯录无图，强制开启世系目录 */
const diejiReservedStrategy: LineageStyleStrategy = {
  id: 'dieji',
  label: '牒记式',
  implemented: false,
  hasChart: false,
  bindingMode: 'register_only',
  chartGeometry: 'none',
  defaultChartDirection: 'horizontal',
  defaultChartVariant: 'style_1',
  allowedChartDirections: [],
  defaultGenerationsPerPage: 0,
  allowedGenerationsPerPage: [],
  defaultRegisterStyle: 'flow',
  allowedRegisterStyles: ['flow'],
  defaultRegisterDirection: 'horizontal',
  allowedRegisterDirections: ['horizontal', 'vertical'],
  supportsEulerInlineBrief: false,
  supportsIndependentSpouseRows: false,
  forceIndexTable: true,
  normalizeLayout(layout) {
    return {
      chartGeometry: 'none',
      chartDirection: 'horizontal',
      chartVariant: 'style_1',
      generationsPerPage: 0,
      chartMemberScope:
        layout.chartMemberScope === 'male_only_in_chart'
          ? 'male_only_in_chart'
          : 'all_members',
      registerStyle: 'flow',
      registerDirection:
        layout.registerDirection === 'vertical' ? 'vertical' : 'horizontal',
      eulerChartMode: 'split',
    };
  },
  resolveChartPageBudget() {
    return { maxUnitsPerPage: 0, maxLeavesPerPage: 0 };
  },
  resolveRegisterLayout() {
    return 'dieji_text';
  },
};

export const LINEAGE_STYLE_STRATEGY_REGISTRY: Readonly<
  Record<ExtensibleLineageStyle, LineageStyleStrategy>
> = {
  euler: eulerStrategy,
  su: suStrategy,
  modern_double: modernDoubleStrategy,
  pagoda: pagodaReservedStrategy,
  dieji: diejiReservedStrategy,
};

export const LIST_IMPLEMENTED_LINEAGE_STYLES: readonly BookLineageStyle[] = [
  'euler',
  'su',
  'modern_double',
];

export function getLineageStyleStrategy(
  style: ExtensibleLineageStyle | string | undefined,
): LineageStyleStrategy {
  if (style && style in LINEAGE_STYLE_STRATEGY_REGISTRY) {
    return LINEAGE_STYLE_STRATEGY_REGISTRY[style as ExtensibleLineageStyle];
  }
  return eulerStrategy;
}
