import type {
  BookChartMemberScope,
  BookEulerChartMode,
  BookLineageStyle,
  BookPaperSize,
  BookRegisterDirection,
  BookWritingDirection,
} from '@yunpu/shared';
import type { BookLayoutConfig } from '../types';

/**
 * 可插拔世系体例策略引擎（ADR-0182）：
 * 体例（euler / su / modern_double / pagoda / dieji）作为第一公民策略，
 * 决定拓扑几何骨架、图录结合方式、合法白名单参数与分页密度预算。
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
  | 'su_vertical_flow'
  | 'modern_horizontal_flow'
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
  allowedChartDirections: readonly BookWritingDirection[];
  defaultGenerationsPerPage: number;
  allowedGenerationsPerPage: readonly number[];
  defaultRegisterDirection: BookRegisterDirection;
  allowedRegisterDirections: readonly BookRegisterDirection[];
  supportsEulerInlineBrief: boolean;
  supportsIndependentSpouseRows: boolean;
  forceIndexTable: boolean;
}

export interface NormalizedStyleOptions {
  chartGeometry: ChartGeometryKind;
  chartDirection: BookWritingDirection;
  generationsPerPage: number;
  chartMemberScope: BookChartMemberScope;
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
  ): ChartPageBudget;
  resolveRegisterLayout(
    registerDirection: BookRegisterDirection,
    headerStyle?: BookLayoutConfig['headerStyle'],
  ): RegisterLayoutKind;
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

const eulerStrategy: LineageStyleStrategy = {
  id: 'euler',
  label: '欧式',
  implemented: true,
  hasChart: true,
  bindingMode: 'integrated_optional',
  chartGeometry: 'euler_grid',
  defaultChartDirection: 'vertical',
  allowedChartDirections: ['vertical'],
  defaultGenerationsPerPage: 5,
  allowedGenerationsPerPage: [5, 6],
  defaultRegisterDirection: 'vertical',
  allowedRegisterDirections: ['vertical', 'horizontal'],
  supportsEulerInlineBrief: true,
  supportsIndependentSpouseRows: false,
  forceIndexTable: false,
  normalizeLayout(layout) {
    const eulerChartMode: BookEulerChartMode =
      layout.eulerChartMode === 'inline_brief' ? 'inline_brief' : 'split';
    const registerDirection: BookRegisterDirection =
      layout.registerDirection === 'horizontal' ? 'horizontal' : 'vertical';
    const chartMemberScope: BookChartMemberScope =
      layout.chartMemberScope === 'male_only_in_chart'
        ? 'male_only_in_chart'
        : 'all_members';
    return {
      chartGeometry: 'euler_grid',
      chartDirection: 'vertical',
      generationsPerPage: clampGenerations(
        layout.lineageTreeGenerations,
        this.allowedGenerationsPerPage,
        this.defaultGenerationsPerPage,
      ),
      chartMemberScope,
      registerDirection,
      eulerChartMode,
    };
  },
  resolveChartPageBudget(_paperSize, eulerChartMode) {
    return eulerChartMode === 'inline_brief'
      ? { maxUnitsPerPage: 10, maxLeavesPerPage: 8 }
      : { maxUnitsPerPage: 13, maxLeavesPerPage: 12 };
  },
  resolveRegisterLayout(registerDirection, headerStyle) {
    if (
      registerDirection === 'horizontal' ||
      headerStyle === 'style_3' ||
      headerStyle === 'none'
    ) {
      return 'modern_horizontal_flow';
    }
    return 'euler_vertical_grid';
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
  allowedChartDirections: ['vertical'],
  defaultGenerationsPerPage: 5,
  allowedGenerationsPerPage: [5, 6, 7, 8],
  defaultRegisterDirection: 'vertical',
  allowedRegisterDirections: ['vertical', 'horizontal'],
  supportsEulerInlineBrief: false,
  supportsIndependentSpouseRows: false,
  forceIndexTable: false,
  normalizeLayout(layout) {
    const registerDirection: BookRegisterDirection =
      layout.registerDirection === 'horizontal' ? 'horizontal' : 'vertical';
    const chartMemberScope: BookChartMemberScope =
      layout.chartMemberScope === 'male_only_in_chart'
        ? 'male_only_in_chart'
        : 'all_members';
    return {
      chartGeometry: 'su_beads',
      chartDirection: 'vertical',
      generationsPerPage: clampGenerations(
        layout.lineageTreeGenerations,
        this.allowedGenerationsPerPage,
        this.defaultGenerationsPerPage,
      ),
      chartMemberScope,
      registerDirection,
      eulerChartMode: 'split',
    };
  },
  resolveChartPageBudget(paperSize) {
    return {
      maxUnitsPerPage: paperSize === 'd16_210x285' ? 18 : 16,
      maxLeavesPerPage: 10,
    };
  },
  resolveRegisterLayout(registerDirection, headerStyle) {
    if (
      registerDirection === 'horizontal' ||
      headerStyle === 'style_3' ||
      headerStyle === 'none'
    ) {
      return 'modern_horizontal_flow';
    }
    return 'su_vertical_flow';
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
  allowedChartDirections: ['horizontal'],
  defaultGenerationsPerPage: 6,
  allowedGenerationsPerPage: [5, 6, 7, 8],
  defaultRegisterDirection: 'horizontal',
  allowedRegisterDirections: ['horizontal'],
  supportsEulerInlineBrief: false,
  supportsIndependentSpouseRows: true,
  forceIndexTable: false,
  normalizeLayout(layout) {
    const chartMemberScope: BookChartMemberScope =
      layout.chartMemberScope === 'male_only_in_chart'
        ? 'male_only_in_chart'
        : 'all_members';
    return {
      chartGeometry: 'modern_horizontal',
      chartDirection: 'horizontal',
      generationsPerPage: clampGenerations(
        layout.lineageTreeGenerations,
        this.allowedGenerationsPerPage,
        this.defaultGenerationsPerPage,
      ),
      chartMemberScope,
      registerDirection: 'horizontal',
      eulerChartMode: 'split',
    };
  },
  resolveChartPageBudget(paperSize) {
    return {
      maxUnitsPerPage: paperSize === 'k16_185x260' ? 14 : 16,
      maxLeavesPerPage: 16,
    };
  },
  resolveRegisterLayout() {
    return 'modern_horizontal_flow';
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
  allowedChartDirections: ['vertical'],
  defaultGenerationsPerPage: 5,
  allowedGenerationsPerPage: [4, 5],
  defaultRegisterDirection: 'horizontal',
  allowedRegisterDirections: ['horizontal', 'vertical'],
  supportsEulerInlineBrief: false,
  supportsIndependentSpouseRows: false,
  forceIndexTable: false,
  normalizeLayout(layout) {
    return {
      chartGeometry: 'pagoda_pyramid',
      chartDirection: 'vertical',
      generationsPerPage: clampGenerations(
        layout.lineageTreeGenerations,
        this.allowedGenerationsPerPage,
        this.defaultGenerationsPerPage,
      ),
      chartMemberScope:
        layout.chartMemberScope === 'male_only_in_chart'
          ? 'male_only_in_chart'
          : 'all_members',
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
  allowedChartDirections: [],
  defaultGenerationsPerPage: 0,
  allowedGenerationsPerPage: [],
  defaultRegisterDirection: 'horizontal',
  allowedRegisterDirections: ['horizontal', 'vertical'],
  supportsEulerInlineBrief: false,
  supportsIndependentSpouseRows: false,
  forceIndexTable: true,
  normalizeLayout(layout) {
    return {
      chartGeometry: 'none',
      chartDirection: 'horizontal',
      generationsPerPage: 0,
      chartMemberScope:
        layout.chartMemberScope === 'male_only_in_chart'
          ? 'male_only_in_chart'
          : 'all_members',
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
