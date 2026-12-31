import { PROSE_FONT_OPTIONS } from '@yunpu/book-engine';
import {
  BOOK_BIOGRAPHY_FIELDS,
  type BookBiographyField,
  type BookBirthDateFormat,
  type BookBorderStyle,
  type BookChartMemberScope,
  type BookDeathDateFormat,
  type BookChildrenOrderPolicy,
  type BookEmptyBioPolicy,
  type BookEulerChartMode,
  type BookLineageEntryOrder,
  type BookGenerationTitleBorderStyle,
  type BookHeaderStyle,
  type BookScriptConversion,
  type BookIndexColumnCount,
  type BookLineageStyle,
  type BookLineageLineColor,
  type BookLineagePersonPageRef,
  type BookLineageTreeVariant,
  type BookOpenDirection,
  type BookPhotoDisplayMode,
  type BookPresetProfileInput,
  type BookPresetProfilesMap,
  type BookPunctuationStyle,
  type BookRegisterDirection,
  type BookRegisterStyle,
  type BookStylePresetId,
  type BookWritingDirection,
  type FamilyLayoutConfigInput,
  resolveDefaultArticleDirection,
} from '@yunpu/shared';
import type { BookLayoutConfig } from '../types';
import {
  resolveBiographyTemplate,
  type ResolvedBiographyTemplate,
} from '../../lineage/domain/biographyTemplate';
import {
  getLineageStyleStrategy,
  type ChartGeometryKind,
  type LineageStyleCapabilities,
  type RegisterLayoutKind,
} from './lineageStyleStrategy';

export type { BookStylePresetId };

export interface BookStylePreset {
  id: BookStylePresetId;
  /** 底层 DB `lineage_style` 映射值（zero SQL migration） */
  lineageStyle: BookLineageStyle;
  name: string;
  subtitle: string;
  badge: string;
  description: string;
  layoutPatch: Partial<BookLayoutConfig>;
}

export const ALL_BIOGRAPHY_FIELDS: BookBiographyField[] = [
  ...BOOK_BIOGRAPHY_FIELDS,
];

/**
 * 5 套统一 4 字标准体例预设（ADR-0193）：
 * 现代横排（左开）、欧式竖排（右开）、欧式横排（左开）、苏式竖排（右开）、苏式横排（左开）。
 */
export const BOOK_STYLE_PRESETS: readonly BookStylePreset[] = [
  {
    id: 'modern_horizontal',
    lineageStyle: 'modern_double',
    name: '现代横排',
    subtitle: '横排 · 左开 · 现代精装',
    badge: '现代横排',
    description: '现代书籍阅读习惯，左起横排吊线与三列表格行传，默认硬壳精装左开。',
    layoutPatch: {
      lineageStyle: 'modern_double',
      bindingStyle: 'hardcover',
      openDirection: 'left',
      paperSize: 'd16_210x285',
      borderStyle: 'double',
      fontFamily: 'song',
      proseTypography: {
        body: { fontFamily: 'song', fontSizePt: 14 },
        h1: { fontFamily: 'hei', fontSizePt: 22 },
        h2: { fontFamily: 'hei', fontSizePt: 16 },
        h3: { fontFamily: 'hei', fontSizePt: 15 },
        lineHeight: 1.5,
      },
      density: 'standard',
      fishtailStyle: 'black',
      headerStyle: 'style_1',
      tocStyle: 'horizontal',
      articleDirection: 'horizontal',
      pageNumberStyle: 'arabic',
      showHeaderName: true,
      showHallName: true,
      showDiaoxian: true,
      showShixi: true,
      showIndexTable: true,
      indexTableStyle: 'horizontal',
      indexTableColumns: 4,
      lineageTreeStyle: 'horizontal',
      lineageTreeVariant: 'style_1',
      lineageTreeGenerations: 6,
      registerStyle: 'modern_table',
      registerDirection: 'horizontal',
      generationTitleBorderStyle: 'style_1',
      showTreeSpouse: false,
      showBiography: true,
      biographyFields: [...ALL_BIOGRAPHY_FIELDS],
      biographyPunctuation: 'punctuation',
      childrenPunctuation: 'punctuation',
      photoDisplayMode: 'standalone',
      emptyBiographyPolicy: 'all',
      birthDateFormat: 'date_born',
      deathDateFormat: 'date_died',
    },
  },
  {
    id: 'euler_vertical',
    lineageStyle: 'euler',
    name: '欧式竖排',
    subtitle: '竖排 · 右开 · 五世分格',
    badge: '欧阳修体例',
    description: '古籍线装右开、185×290mm 标准线装，右起竖排素纸吊线配五世横格。',
    layoutPatch: {
      lineageStyle: 'euler',
      bindingStyle: 'thread',
      openDirection: 'right',
      paperSize: 'thread_185x290',
      borderStyle: 'double',
      fontFamily: 'kinghwa',
      proseTypography: {
        body: { fontFamily: 'kinghwa', fontSizePt: 14 },
        h1: { fontFamily: 'zhaohua', fontSizePt: 22 },
        h2: { fontFamily: 'zhaohua', fontSizePt: 16 },
        h3: { fontFamily: 'zhaohua', fontSizePt: 15 },
        lineHeight: 1.5,
      },
      density: 'standard',
      fishtailStyle: 'black',
      headerStyle: 'style_1',
      tocStyle: 'vertical',
      articleDirection: 'vertical',
      pageNumberStyle: 'chinese',
      showHeaderName: true,
      showHallName: true,
      showDiaoxian: true,
      showShixi: true,
      showIndexTable: true,
      indexTableStyle: 'vertical',
      indexTableColumns: 4,
      lineageTreeStyle: 'vertical',
      lineageTreeVariant: 'euler',
      lineageTreeGenerations: 5,
      registerStyle: 'euler_grid',
      registerDirection: 'vertical',
      showTreeSpouse: false,
      showBiography: true,
      biographyFields: [...ALL_BIOGRAPHY_FIELDS],
      biographyPunctuation: 'punctuation',
      childrenPunctuation: 'punctuation',
      photoDisplayMode: 'inline_euler',
      emptyBiographyPolicy: 'all',
      birthDateFormat: 'date_born',
      deathDateFormat: 'date_died',
    },
  },
  {
    id: 'euler_horizontal',
    lineageStyle: 'euler',
    name: '欧式横排',
    subtitle: '横排 · 左开 · 五世分格',
    badge: '欧式横排',
    description: '硬壳精装左开，左起横排吊线配上下五层横格分世行传。',
    layoutPatch: {
      lineageStyle: 'euler',
      bindingStyle: 'hardcover',
      openDirection: 'left',
      paperSize: 'd16_210x285',
      borderStyle: 'double',
      fontFamily: 'kinghwa',
      proseTypography: {
        body: { fontFamily: 'kinghwa', fontSizePt: 14 },
        h1: { fontFamily: 'zhaohua', fontSizePt: 22 },
        h2: { fontFamily: 'zhaohua', fontSizePt: 16 },
        h3: { fontFamily: 'zhaohua', fontSizePt: 15 },
        lineHeight: 1.5,
      },
      density: 'standard',
      fishtailStyle: 'black',
      headerStyle: 'style_1',
      tocStyle: 'horizontal',
      articleDirection: 'horizontal',
      pageNumberStyle: 'arabic',
      showHeaderName: true,
      showHallName: true,
      showDiaoxian: true,
      showShixi: true,
      showIndexTable: true,
      indexTableStyle: 'horizontal',
      indexTableColumns: 4,
      lineageTreeStyle: 'horizontal',
      lineageTreeVariant: 'style_1',
      lineageTreeGenerations: 6,
      registerStyle: 'euler_grid',
      registerDirection: 'horizontal',
      showTreeSpouse: false,
      showBiography: true,
      biographyFields: [...ALL_BIOGRAPHY_FIELDS],
      biographyPunctuation: 'punctuation',
      childrenPunctuation: 'punctuation',
      photoDisplayMode: 'inline_euler',
      emptyBiographyPolicy: 'all',
      birthDateFormat: 'date_born',
      deathDateFormat: 'date_died',
    },
  },
  {
    id: 'su_vertical',
    lineageStyle: 'su',
    name: '苏式竖排',
    subtitle: '竖排 · 右开 · 垂珠流式',
    badge: '苏洵体例',
    description: '古籍线装右开、185×290mm 标准线装，右起垂丝世系与流式竖排行传。',
    layoutPatch: {
      lineageStyle: 'su',
      bindingStyle: 'thread',
      openDirection: 'right',
      paperSize: 'thread_185x290',
      borderStyle: 'double',
      fontFamily: 'kinghwa',
      proseTypography: {
        body: { fontFamily: 'kinghwa', fontSizePt: 14 },
        h1: { fontFamily: 'zhaohua', fontSizePt: 22 },
        h2: { fontFamily: 'zhaohua', fontSizePt: 16 },
        h3: { fontFamily: 'zhaohua', fontSizePt: 15 },
        lineHeight: 1.5,
      },
      density: 'standard',
      fishtailStyle: 'black',
      headerStyle: 'style_2',
      tocStyle: 'vertical',
      articleDirection: 'vertical',
      pageNumberStyle: 'chinese',
      showHeaderName: true,
      showHallName: true,
      showDiaoxian: true,
      showShixi: true,
      showIndexTable: true,
      indexTableStyle: 'vertical',
      indexTableColumns: 4,
      lineageTreeStyle: 'vertical',
      lineageTreeVariant: 'style_2',
      lineageTreeGenerations: 5,
      registerStyle: 'flow',
      registerDirection: 'vertical',
      showTreeSpouse: false,
      showBiography: true,
      biographyFields: [...ALL_BIOGRAPHY_FIELDS],
      biographyPunctuation: 'punctuation',
      childrenPunctuation: 'punctuation',
      photoDisplayMode: 'none',
      emptyBiographyPolicy: 'all',
      birthDateFormat: 'date_born',
      deathDateFormat: 'date_died',
    },
  },
  {
    id: 'su_horizontal',
    lineageStyle: 'su',
    name: '苏式横排',
    subtitle: '横排 · 左开 · 垂珠流式',
    badge: '苏式横排',
    description: '硬壳精装左开，左起横排世系图配无横格流式横排行传。',
    layoutPatch: {
      lineageStyle: 'su',
      bindingStyle: 'hardcover',
      openDirection: 'left',
      paperSize: 'd16_210x285',
      borderStyle: 'double',
      fontFamily: 'kinghwa',
      proseTypography: {
        body: { fontFamily: 'kinghwa', fontSizePt: 14 },
        h1: { fontFamily: 'zhaohua', fontSizePt: 22 },
        h2: { fontFamily: 'zhaohua', fontSizePt: 16 },
        h3: { fontFamily: 'zhaohua', fontSizePt: 15 },
        lineHeight: 1.5,
      },
      density: 'standard',
      fishtailStyle: 'black',
      headerStyle: 'style_2',
      tocStyle: 'horizontal',
      articleDirection: 'horizontal',
      pageNumberStyle: 'arabic',
      showHeaderName: true,
      showHallName: true,
      showDiaoxian: true,
      showShixi: true,
      showIndexTable: true,
      indexTableStyle: 'horizontal',
      indexTableColumns: 4,
      lineageTreeStyle: 'horizontal',
      lineageTreeVariant: 'style_2',
      lineageTreeGenerations: 6,
      registerStyle: 'flow',
      registerDirection: 'horizontal',
      showTreeSpouse: false,
      showBiography: true,
      biographyFields: [...ALL_BIOGRAPHY_FIELDS],
      biographyPunctuation: 'punctuation',
      childrenPunctuation: 'punctuation',
      photoDisplayMode: 'none',
      emptyBiographyPolicy: 'all',
      birthDateFormat: 'date_born',
      deathDateFormat: 'date_died',
    },
  },
];

/** 从持久化 BookLayoutConfig 无损派生当前 5 选 1 标准体例 ID（ADR-0193）。 */
export function resolveBookStylePresetId(
  layout: Pick<
    BookLayoutConfig,
    | 'lineageStyle'
    | 'openDirection'
    | 'registerDirection'
    | 'lineageTreeStyle'
    | 'bindingStyle'
  >,
): BookStylePresetId {
  if (layout.lineageStyle === 'modern_double') {
    return 'modern_horizontal';
  }
  const isHorizontal =
    layout.registerDirection === 'horizontal'
      ? true
      : layout.registerDirection === 'vertical'
        ? false
        : layout.lineageTreeStyle === 'horizontal'
          ? true
          : layout.lineageTreeStyle === 'vertical'
            ? false
            : layout.openDirection === 'left';
  if (layout.lineageStyle === 'su') {
    return isHorizontal ? 'su_horizontal' : 'su_vertical';
  }
  return isHorizontal ? 'euler_horizontal' : 'euler_vertical';
}

export function resolveBookStylePreset(
  layout: Pick<
    BookLayoutConfig,
    | 'lineageStyle'
    | 'openDirection'
    | 'registerDirection'
    | 'lineageTreeStyle'
    | 'bindingStyle'
  >,
): BookStylePreset {
  const id = resolveBookStylePresetId(layout);
  return (
    BOOK_STYLE_PRESETS.find((p) => p.id === id) ?? BOOK_STYLE_PRESETS[0]!
  );
}

/** 5 套标准体例的简洁方向标题（用于「体例设置」顶标，ADR-0194）。 */
export const PRESET_SUBTITLE_META: Readonly<Record<BookStylePresetId, string>> =
  {
    modern_horizontal: '现代 · 横排 · 左开',
    euler_vertical: '欧式 · 竖排 · 右开',
    euler_horizontal: '欧式 · 横排 · 左开',
    su_vertical: '苏式 · 竖排 · 右开',
    su_horizontal: '苏式 · 横排 · 左开',
  };

/** 归属「体例设置」按 5 套体例独立保存的 12 项个性化字段（ADR-0194 / 修订补充世系图排布方向）。 */
export const PER_PRESET_LAYOUT_KEYS = [
  'bindingStyle',
  'paperSize',
  'borderStyle',
  'generationTitleBorderStyle',
  'headerStyle',
  'pageNumberStyle',
  'lineageTreeStyle',
  'lineageTreeVariant',
  'lineageTreeGenerations',
  'lineageLineColor',
  'lineagePersonPageRef',
  'registerStyle',
  'eulerChartMode',
  'photoDisplayMode',
] as const satisfies readonly (keyof BookPresetProfileInput)[];

/** 提取平铺布局中的 11 项体例个性化字段。 */
export function extractPresetProfileFields(
  layout: Partial<BookLayoutConfig>,
): BookPresetProfileInput {
  const profile: BookPresetProfileInput = {};
  for (const key of PER_PRESET_LAYOUT_KEYS) {
    const val = layout[key];
    if (val !== undefined) {
      (profile as Record<string, unknown>)[key] = val;
    }
  }
  return profile;
}

/** 获取指定体例预设的默认个性化参数桶。 */
export function getPresetDefaultProfile(
  preset: BookStylePreset,
): BookPresetProfileInput {
  return {
    generationTitleBorderStyle: 'style_1',
    eulerChartMode: 'split',
    ...extractPresetProfileFields(preset.layoutPatch),
  };
}

/** 解析某套体例在当前家族配置下实际生效的个性化参数桶（默认值 ⊕ presetProfiles[id]）。 */
export function resolveEffectivePresetProfile(
  familyLayout: FamilyLayoutConfigInput,
  presetId: BookStylePresetId,
): BookPresetProfileInput {
  const preset =
    BOOK_STYLE_PRESETS.find((p) => p.id === presetId) ?? BOOK_STYLE_PRESETS[0]!;
  const saved = familyLayout.presetProfiles?.[presetId];
  return {
    ...getPresetDefaultProfile(preset),
    ...(saved ?? {}),
  };
}

/** 从预设补丁提取仅决定体例骨架的结构字段（不覆盖「生成设置」共性字段）。 */
function extractPresetStructuralPatch(
  preset: BookStylePreset,
): Partial<FamilyLayoutConfigInput> {
  const p = preset.layoutPatch;
  return {
    lineageStyle: preset.lineageStyle,
    openDirection: p.openDirection,
    tocStyle: p.tocStyle,
    articleDirection: p.articleDirection,
    indexTableStyle: p.indexTableStyle,
    lineageTreeStyle: p.lineageTreeStyle,
    registerDirection: p.registerDirection,
    density: p.density,
    fishtailStyle: p.fishtailStyle,
    showHeaderName: p.showHeaderName,
  };
}

/**
 * 即时切换家族生效体例（ADR-0194）：
 * 1. 先把切换前体例的 11 项个性字段快照存回 `presetProfiles[prevId]`；
 * 2. 读取目标体例已保存的个性字段（缺省回退预设默认）并应用其骨架方向；
 * 3. 严格保留全部「生成设置」共性字段（字体、简繁、堂号、收录范围、配偶、行传模板、断句、检索表等）。
 */
export function switchFamilyPresetInstant(
  current: FamilyLayoutConfigInput,
  targetPresetId: BookStylePresetId,
): FamilyLayoutConfigInput {
  const prevPresetId = resolveBookStylePresetId(current);
  const targetPreset =
    BOOK_STYLE_PRESETS.find((p) => p.id === targetPresetId) ??
    BOOK_STYLE_PRESETS[0]!;

  const nextProfiles: BookPresetProfilesMap = {
    ...(current.presetProfiles ?? {}),
  };

  if (prevPresetId !== targetPresetId) {
    nextProfiles[prevPresetId] = extractPresetProfileFields(current);
  }

  const targetProfile: BookPresetProfileInput = {
    ...getPresetDefaultProfile(targetPreset),
    ...(nextProfiles[targetPresetId] ?? {}),
  };
  nextProfiles[targetPresetId] = targetProfile;

  const structural = extractPresetStructuralPatch(targetPreset);

  return {
    ...current,
    ...structural,
    ...targetProfile,
    presetProfiles: nextProfiles,
  };
}

/**
 * 即时更新指定体例的某项个性化参数（ADR-0194）：
 * 若目标体例不是当前生效体例则先切换过去，随后联动规整装订/尺寸与图谱/世数，
 * 并同步写入顶层平铺字段与 `presetProfiles[targetPresetId]`。
 */
export function patchFamilyPresetOptionInstant(
  current: FamilyLayoutConfigInput,
  targetPresetId: BookStylePresetId,
  patch: Partial<BookPresetProfileInput>,
): FamilyLayoutConfigInput {
  const base =
    resolveBookStylePresetId(current) === targetPresetId
      ? current
      : switchFamilyPresetInstant(current, targetPresetId);

  const nextPatch: Partial<BookPresetProfileInput> = { ...patch };

  if (nextPatch.bindingStyle !== undefined) {
    if (nextPatch.bindingStyle === 'thread') {
      nextPatch.paperSize = 'thread_185x290';
    } else {
      const candidatePaper = nextPatch.paperSize ?? base.paperSize;
      nextPatch.paperSize =
        candidatePaper === 'd16_210x285' || candidatePaper === 'k16_185x260'
          ? candidatePaper
          : 'd16_210x285';
    }
  }

  if (
    nextPatch.lineageTreeStyle !== undefined ||
    nextPatch.lineageTreeVariant !== undefined
  ) {
    const direction: BookWritingDirection =
      nextPatch.lineageTreeStyle ??
      (base.lineageTreeStyle === 'vertical' ||
      base.lineageTreeStyle === 'horizontal'
        ? base.lineageTreeStyle
        : base.openDirection === 'right'
          ? 'vertical'
          : 'horizontal');
    const rawVariant: BookLineageTreeVariant =
      nextPatch.lineageTreeVariant ?? base.lineageTreeVariant ?? 'style_1';
    const effectiveVariant: BookLineageTreeVariant =
      direction === 'horizontal' && rawVariant === 'euler'
        ? 'style_1'
        : rawVariant;
    if (
      nextPatch.lineageTreeStyle !== undefined &&
      effectiveVariant !== rawVariant
    ) {
      nextPatch.lineageTreeVariant = effectiveVariant;
    }
    nextPatch.lineageTreeGenerations = resolveGenerationsForTreeStyle(
      direction,
      effectiveVariant,
      nextPatch.lineageTreeGenerations ?? base.lineageTreeGenerations,
    );
  }

  if (nextPatch.registerStyle === 'euler_grid' && !base.eulerChartMode && !nextPatch.eulerChartMode) {
    nextPatch.eulerChartMode = 'split';
  }

  const nextFlat: FamilyLayoutConfigInput = {
    ...base,
    ...nextPatch,
  };

  const nextProfiles: BookPresetProfilesMap = {
    ...(base.presetProfiles ?? {}),
    [targetPresetId]: extractPresetProfileFields(nextFlat),
  };

  return {
    ...nextFlat,
    presetProfiles: nextProfiles,
  };
}

export interface ResolvedBookLayoutOptions {
  openDirection: BookOpenDirection;
  tocStyle: BookWritingDirection;
  articleDirection: BookWritingDirection;
  headerStyle: BookHeaderStyle;
  showDiaoxian: boolean;
  showShixi: boolean;
  showIndexTable: boolean;
  indexTableStyle: BookWritingDirection;
  indexTableColumns: BookIndexColumnCount;
  lineageTreeStyle: BookWritingDirection;
  lineageTreeVariant: BookLineageTreeVariant;
  lineageTreeGenerations: number;
  lineageLineColor?: BookLineageLineColor;
  lineagePersonPageRef?: BookLineagePersonPageRef;
  chartGeometry: ChartGeometryKind;
  chartMemberScope: BookChartMemberScope;
  registerStyle: BookRegisterStyle;
  registerDirection: BookRegisterDirection;
  registerLayout: RegisterLayoutKind;
  eulerChartMode: BookEulerChartMode;
  styleCapabilities: LineageStyleCapabilities;
  showTreeSpouse: boolean;
  showBiography: boolean;
  biographyFields: BookBiographyField[];
  biographyPunctuation: BookPunctuationStyle;
  childrenPunctuation: BookPunctuationStyle;
  photoDisplayMode: BookPhotoDisplayMode;
  emptyBiographyPolicy: BookEmptyBioPolicy;
  lineageEntryOrder: BookLineageEntryOrder;
  childrenOrderPolicy: BookChildrenOrderPolicy;
  birthDateFormat: BookBirthDateFormat;
  deathDateFormat: BookDeathDateFormat;
  biographyTemplate: ResolvedBiographyTemplate;
  startPageNo: number;
  scriptConversion: BookScriptConversion;
  generationTitleBorderStyle: BookGenerationTitleBorderStyle | undefined;
}

export function normalizeStartPageNo(value?: number | string | null): number {
  if (value === undefined || value === null || value === '') return 1;
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed)) return 1;
  const intVal = Math.floor(parsed);
  if (intVal < 1) return 1;
  return Math.min(99999, intVal);
}

export function resolveBookLayoutOptions(
  layout: BookLayoutConfig,
): ResolvedBookLayoutOptions {
  const isModern = layout.lineageStyle === 'modern_double';
  const strategy = getLineageStyleStrategy(layout.lineageStyle);
  const normalizedStyle = strategy.normalizeLayout(layout);
  const defaultHeader: BookHeaderStyle = isModern
    ? 'style_1'
    : layout.bindingStyle === 'hardcover'
      ? 'style_3'
      : layout.fishtailStyle === 'white'
        ? 'style_2'
        : 'style_1';

  return {
    openDirection:
      layout.openDirection ??
      (layout.bindingStyle === 'thread' ? 'right' : 'left'),
    tocStyle:
      layout.tocStyle ??
      (layout.bindingStyle === 'thread' ? 'vertical' : 'horizontal'),
    articleDirection: resolveDefaultArticleDirection(layout),
    headerStyle: layout.headerStyle ?? defaultHeader,
    showDiaoxian: strategy.hasChart ? (layout.showDiaoxian ?? true) : false,
    showShixi: layout.showShixi ?? true,
    showIndexTable: strategy.forceIndexTable
      ? true
      : (layout.showIndexTable ?? true),
    indexTableStyle:
      layout.indexTableStyle ??
      (layout.bindingStyle === 'thread' ? 'vertical' : 'horizontal'),
    indexTableColumns: layout.indexTableColumns ?? 4,
    lineageTreeStyle: normalizedStyle.chartDirection,
    lineageTreeVariant: normalizedStyle.chartVariant,
    lineageTreeGenerations: normalizedStyle.generationsPerPage,
    lineageLineColor: layout.lineageLineColor,
    lineagePersonPageRef: layout.lineagePersonPageRef,
    chartGeometry: normalizedStyle.chartGeometry,
    chartMemberScope: normalizedStyle.chartMemberScope,
    registerStyle: normalizedStyle.registerStyle,
    registerDirection: normalizedStyle.registerDirection,
    registerLayout: strategy.resolveRegisterLayout(
      normalizedStyle.registerDirection,
      layout.headerStyle ?? defaultHeader,
      normalizedStyle.registerStyle,
    ),
    eulerChartMode: normalizedStyle.eulerChartMode,
    styleCapabilities: {
      id: strategy.id,
      label: strategy.label,
      implemented: strategy.implemented,
      hasChart: strategy.hasChart,
      bindingMode: strategy.bindingMode,
      chartGeometry: strategy.chartGeometry,
      defaultChartDirection: strategy.defaultChartDirection,
      defaultChartVariant: strategy.defaultChartVariant,
      allowedChartDirections: strategy.allowedChartDirections,
      defaultGenerationsPerPage: strategy.defaultGenerationsPerPage,
      allowedGenerationsPerPage: strategy.allowedGenerationsPerPage,
      defaultRegisterStyle: strategy.defaultRegisterStyle,
      allowedRegisterStyles: strategy.allowedRegisterStyles,
      defaultRegisterDirection: strategy.defaultRegisterDirection,
      allowedRegisterDirections: strategy.allowedRegisterDirections,
      supportsEulerInlineBrief: strategy.supportsEulerInlineBrief,
      supportsIndependentSpouseRows: strategy.supportsIndependentSpouseRows,
      forceIndexTable: strategy.forceIndexTable,
    },
    showTreeSpouse: layout.showTreeSpouse ?? false,
    // 世系表已收敛为由 showShixi 唯一控制，开启世系表时始终按行传模板输出传记（保留 schema 字段仅兼容历史 JSON）
    showBiography: true,
    biographyFields:
      layout.biographyFields !== undefined
        ? layout.biographyFields
        : [...ALL_BIOGRAPHY_FIELDS],
    biographyPunctuation: layout.biographyPunctuation ?? 'punctuation',
    childrenPunctuation: layout.childrenPunctuation ?? 'punctuation',
    photoDisplayMode:
      layout.photoDisplayMode ??
      (layout.lineageStyle === 'euler' ? 'inline_euler' : 'none'),
    emptyBiographyPolicy: layout.emptyBiographyPolicy ?? 'all',
    lineageEntryOrder: layout.lineageEntryOrder ?? 'by_branch',
    childrenOrderPolicy: layout.childrenOrderPolicy ?? 'sons_first',
    birthDateFormat: layout.birthDateFormat ?? 'date_born',
    deathDateFormat: layout.deathDateFormat ?? 'date_died',
    biographyTemplate: resolveBiographyTemplate(
      layout.biographyTemplate,
      layout.biographyFields,
      layout.lineageStyle,
      layout.biographyTemplate
        ? undefined
        : {
            birthDateFormat: layout.birthDateFormat,
            deathDateFormat: layout.deathDateFormat,
            biographyPunctuation: layout.biographyPunctuation,
            childrenPunctuation: layout.childrenPunctuation,
          },
    ),
    startPageNo: normalizeStartPageNo(layout.startPageNo),
    scriptConversion: layout.scriptConversion ?? 'none',
    generationTitleBorderStyle: layout.generationTitleBorderStyle,
  };
}

export const SCRIPT_CONVERSION_OPTIONS: ReadonlyArray<{
  value: BookScriptConversion;
  label: string;
}> = [
  { value: 'none', label: '不转换' },
  { value: 'simplified', label: '全部简体' },
  { value: 'traditional', label: '全部繁体' },
];

export const GENERATION_TITLE_BORDER_STYLE_OPTIONS: ReadonlyArray<{
  value: BookGenerationTitleBorderStyle;
  label: string;
}> = [
  { value: 'style_1', label: '样式一' },
  { value: 'style_2', label: '样式二' },
  { value: 'style_3', label: '样式三' },
  { value: 'style_4', label: '样式四' },
  { value: 'style_5', label: '样式五' },
  { value: 'style_6', label: '样式六' },
  { value: 'style_7', label: '样式七' },
  { value: 'style_8', label: '样式八' },
  { value: 'none', label: '无边框' },
];

export const PAGE_BORDER_STYLE_OPTIONS: ReadonlyArray<{
  value: BookBorderStyle;
  label: string;
  desc: string;
}> = [
  { value: 'double', label: '样式一', desc: '古典外粗内细双线框' },
  { value: 'single', label: '样式二', desc: '素雅单线细框' },
  { value: 'ornate', label: '样式三', desc: '古典回纹角饰双框' },
  { value: 'none', label: '无边框', desc: '极简无框留白' },
];

export const INDEX_COLUMN_OPTIONS: ReadonlyArray<{
  value: 3 | 4 | 5;
  label: string;
}> = [
  { value: 3, label: '三列' },
  { value: 4, label: '四列' },
  { value: 5, label: '五列' },
];

export const HEADER_STYLE_OPTIONS: ReadonlyArray<{
  value: BookHeaderStyle;
  label: string;
  desc: string;
  fishtailStyle: BookLayoutConfig['fishtailStyle'];
  borderStyle: BookLayoutConfig['borderStyle'];
}> = [
  {
    value: 'style_1',
    label: '古典一',
    desc: '黑鱼尾竖排版心，书名、卷次与堂号分列',
    fishtailStyle: 'black',
    borderStyle: 'double',
  },
  {
    value: 'style_2',
    label: '古典二',
    desc: '上下对向双黑鱼尾，夹排卷次与支系篇名',
    fishtailStyle: 'black',
    borderStyle: 'double',
  },
  {
    value: 'classical_3',
    label: '古典三',
    desc: '上下方框书名堂号与斜切黑栏版心',
    fishtailStyle: 'black',
    borderStyle: 'double',
  },
  {
    value: 'tongzi',
    label: '筒子页',
    desc: '外书口对折半版心，大字书名与鱼尾半裁',
    fishtailStyle: 'black',
    borderStyle: 'double',
  },
  {
    value: 'tongzi_center',
    label: '筒子页-居中',
    desc: '双页中缝合页版心，左右拼合为完整黑鱼尾',
    fishtailStyle: 'black',
    borderStyle: 'double',
  },
  {
    value: 'style_3',
    label: '现代单线',
    desc: '顶栏单线分隔，居中书名与堂号页眉',
    fishtailStyle: 'none',
    borderStyle: 'single',
  },
  {
    value: 'none',
    label: '无样式',
    desc: '无页眉、页码与版心',
    fishtailStyle: 'none',
    borderStyle: 'none',
  },
];

export const BIOGRAPHY_FIELD_OPTIONS: ReadonlyArray<{
  value: BookBiographyField;
  label: string;
}> = [
  { value: 'aliases', label: '字号别称' },
  { value: 'rank', label: '排行称谓' },
  { value: 'birth_date', label: '出生日期' },
  { value: 'birth_place', label: '出生地' },
  { value: 'spouses', label: '配偶信息' },
  { value: 'children', label: '子女信息' },
  { value: 'life_facts', label: '生平事迹' },
  { value: 'death_date', label: '去世日期' },
  { value: 'age', label: '享年寿数' },
  { value: 'burial_place', label: '安葬地' },
];

export const PUNCTUATION_OPTIONS: ReadonlyArray<{
  value: BookPunctuationStyle;
  label: string;
}> = [
  { value: 'space', label: '空格' },
  { value: 'punctuation', label: '标点' },
  { value: 'punctuation_no_period', label: '标点（无句号）' },
  { value: 'none', label: '无' },
];

export const PHOTO_DISPLAY_OPTIONS: ReadonlyArray<{
  value: BookPhotoDisplayMode;
  label: string;
}> = [
  { value: 'none', label: '不显示' },
  { value: 'inline_euler', label: '自动并列（适用于欧式）' },
  { value: 'standalone', label: '独立显示' },
];

export const EMPTY_BIO_POLICY_OPTIONS: ReadonlyArray<{
  value: BookEmptyBioPolicy;
  label: string;
}> = [
  { value: 'all', label: '立传' },
  { value: 'male_only', label: '男性立传' },
  { value: 'female_only', label: '女性立传' },
  { value: 'none', label: '不立传' },
  { value: 'self_none', label: '自身不立传' },
];

export const BIRTH_DATE_FORMAT_OPTIONS: ReadonlyArray<{
  value: BookBirthDateFormat;
  label: string;
  example: string;
}> = [
  { value: 'born_in', label: '生于', example: '例：生于1900年2月14日' },
  { value: 'date_born', label: '生（后置）', example: '例：1900年2月14日生' },
  { value: 'born_date', label: '生（前置）', example: '例：生1900年2月14日' },
];

export const DEATH_DATE_FORMAT_OPTIONS: ReadonlyArray<{
  value: BookDeathDateFormat;
  label: string;
  example: string;
}> = [
  { value: 'died_in', label: '殁于', example: '例：殁于1900年2月14日' },
  { value: 'date_died', label: '殁（后置）', example: '例：1900年2月14日殁' },
  { value: 'zu_date', label: '卒（前置）', example: '例：卒1900年2月14日' },
];

export const FONT_OPTIONS: ReadonlyArray<{
  value: BookLayoutConfig['fontFamily'];
  label: string;
}> = PROSE_FONT_OPTIONS;

export const DENSITY_OPTIONS: ReadonlyArray<{
  value: BookLayoutConfig['density'];
  label: string;
}> = [
  { value: 'loose', label: '疏朗' },
  { value: 'standard', label: '标准' },
  { value: 'compact', label: '紧凑' },
];

export const PAGE_NUMBER_OPTIONS: ReadonlyArray<{
  value: BookLayoutConfig['pageNumberStyle'];
  label: string;
}> = [
  { value: 'chinese', label: '中文数字' },
  { value: 'arabic', label: '阿拉伯数字' },
];


export interface LineageTreeVariantSpec {
  value: BookLineageTreeVariant;
  label: string;
  shortLabel: string;
  desc: string;
  allowedGenerations: readonly number[];
  defaultGenerations: number;
}

export const LINEAGE_TREE_VARIANT_MATRIX: Record<
  BookWritingDirection,
  readonly LineageTreeVariantSpec[]
> = {
  vertical: [
    {
      value: 'euler',
      label: '欧式 · 素纸正交吊线',
      shortLabel: '欧式正交',
      desc: '素纸无横格正交吊线，去姓氏、跨页延伸横梁',
      allowedGenerations: [5, 6],
      defaultGenerations: 5,
    },
    {
      value: 'style_1',
      label: '样式一 · 左标直下吊线',
      shortLabel: '样式一',
      desc: '左侧世标，自左向右排布，父与长子同列直下，每页世数均分全页',
      allowedGenerations: [5, 6, 7, 8],
      defaultGenerations: 5,
    },
    {
      value: 'style_2',
      label: '样式二 · 右标长子直下',
      shortLabel: '样式二',
      desc: '右侧世标，从右向左排布，父与长子同列直下',
      allowedGenerations: [5, 6, 7, 8],
      defaultGenerations: 5,
    },
    {
      value: 'style_3',
      label: '样式三 · 左标侧注排行',
      shortLabel: '样式三',
      desc: '左侧世标，从左向右排布，父与长子同列直下，名上排行、名右侧注配偶',
      allowedGenerations: [5, 6, 7, 8],
      defaultGenerations: 5,
    },
  ],
  horizontal: [
    {
      value: 'style_1',
      label: '样式一 · 顶对齐简注',
      shortLabel: '样式一',
      desc: '顶部对齐垂线，名上页码、名下配偶',
      allowedGenerations: [5, 6, 7, 8],
      defaultGenerations: 6,
    },
    {
      value: 'style_2',
      label: '样式二 · 居中树形',
      shortLabel: '样式二',
      desc: '父节点垂直居中于子群，名下页码与续页',
      allowedGenerations: [5, 6, 7, 8],
      defaultGenerations: 6,
    },
    {
      value: 'style_3',
      label: '样式三 · 生卒内嵌吊线',
      shortLabel: '样式三',
      desc: '名上排行，名下内嵌生卒年龄与配偶',
      allowedGenerations: [5, 6],
      defaultGenerations: 5,
    },
  ],
};

export function getLineageTreeVariantSpec(
  direction: BookWritingDirection,
  variant: BookLineageTreeVariant,
): LineageTreeVariantSpec {
  const list = LINEAGE_TREE_VARIANT_MATRIX[direction];
  return list.find((item) => item.value === variant) ?? list[0]!;
}

export function resolveGenerationsForTreeStyle(
  direction: BookWritingDirection,
  variant: BookLineageTreeVariant,
  currentGenerations?: number,
): number {
  const spec = getLineageTreeVariantSpec(direction, variant);
  if (
    typeof currentGenerations === 'number' &&
    spec.allowedGenerations.includes(currentGenerations)
  ) {
    return currentGenerations;
  }
  return spec.defaultGenerations;
}

export const LINEAGE_ENTRY_ORDER_OPTIONS: ReadonlyArray<{
  value: BookLineageEntryOrder;
  label: string;
}> = [
  { value: 'by_branch', label: '按房派优先' },
  { value: 'by_generation', label: '按世次优先' },
];

export const CHILDREN_ORDER_POLICY_OPTIONS: ReadonlyArray<{
  value: BookChildrenOrderPolicy;
  label: string;
}> = [
  { value: 'sons_first', label: '先子后女' },
  { value: 'birth_mixed', label: '男女混排' },
];

export const CHART_MEMBER_SCOPE_OPTIONS: ReadonlyArray<{
  value: BookChartMemberScope;
  label: string;
}> = [
  { value: 'all_members', label: '男女同入' },
  { value: 'male_only_in_chart', label: '仅男丁入图' },
];

export const REGISTER_STYLE_OPTIONS: ReadonlyArray<{
  value: BookRegisterStyle;
  label: string;
  description: string;
}> = [
  {
    value: 'euler_grid',
    label: '五世分格',
    description: '上下五层横格分世，父子同列齐头对齐',
  },
  {
    value: 'flow',
    label: '流式行传',
    description: '无五世横格限制，按阅读方向流式排版',
  },
  {
    value: 'modern_table',
    label: '三列表格',
    description: '身份/排行、谱名与行传无表头三列表格（配偶独立成行、右置肖像）',
  },
];

export const REGISTER_DIRECTION_OPTIONS: ReadonlyArray<{
  value: BookRegisterDirection;
  label: string;
}> = [
  { value: 'vertical', label: '竖排' },
  { value: 'horizontal', label: '横排' },
];

export const ALL_CONTENT_DIRECTION_OPTIONS: ReadonlyArray<{
  value: BookWritingDirection;
  label: string;
  description: string;
}> = [
  {
    value: 'horizontal',
    label: '全部横排',
    description: '目录、谱文、检索表、世系图与世系表统一切为横排',
  },
  {
    value: 'vertical',
    label: '全部竖排',
    description: '目录、谱文、检索表、世系图与世系表统一切为竖排',
  },
];

export const EULER_CHART_MODE_OPTIONS: ReadonlyArray<{
  value: BookEulerChartMode;
  label: string;
}> = [
  { value: 'split', label: '图录分篇' },
  { value: 'inline_brief', label: '格内简传' },
];

export const LINEAGE_LINE_COLOR_OPTIONS: ReadonlyArray<{
  value: BookLineageLineColor;
  label: string;
}> = [
  { value: 'black', label: '黑色' },
  { value: 'red', label: '红色' },
];

export const LINEAGE_PERSON_PAGE_REF_OPTIONS: ReadonlyArray<{
  value: BookLineagePersonPageRef;
  label: string;
}> = [
  { value: 'below_arabic', label: '名字下方（阿拉伯数字）' },
  { value: 'beside_chinese', label: '名字旁边（中文数字）' },
  { value: 'none', label: '不显示' },
];

export function resolveEffectiveLineageLineColor(
  direction: BookWritingDirection,
  variant: BookLineageTreeVariant,
  configured?: BookLineageLineColor,
): BookLineageLineColor {
  if (configured === 'black' || configured === 'red') return configured;
  return direction === 'vertical' && variant === 'style_1' ? 'black' : 'red';
}

export function resolveEffectiveLineagePersonPageRef(
  direction: BookWritingDirection,
  variant: BookLineageTreeVariant,
  configured?: BookLineagePersonPageRef,
): BookLineagePersonPageRef {
  if (
    configured === 'below_arabic' ||
    configured === 'beside_chinese' ||
    configured === 'none'
  ) {
    return configured;
  }
  return direction === 'vertical' && variant === 'style_1'
    ? 'none'
    : 'below_arabic';
}
