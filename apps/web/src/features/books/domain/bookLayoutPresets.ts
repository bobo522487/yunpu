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
  type BookLineageTreeVariant,
  type BookOpenDirection,
  type BookPhotoDisplayMode,
  type BookPunctuationStyle,
  type BookRegisterDirection,
  type BookWritingDirection,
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
} from './lineageStyleStrategy';

export interface BookStylePreset {
  id: BookLineageStyle;
  name: string;
  subtitle: string;
  badge: string;
  description: string;
  layoutPatch: Partial<BookLayoutConfig>;
}

export const ALL_BIOGRAPHY_FIELDS: BookBiographyField[] = [
  ...BOOK_BIOGRAPHY_FIELDS,
];

export const BOOK_STYLE_PRESETS: readonly BookStylePreset[] = [
  {
    id: 'euler',
    name: '欧式',
    subtitle: '五世提行 · 古籍经典',
    badge: '欧阳修体例',
    description: '仿古线装右开、185×290mm 标准线装，双边黑鱼尾版心，五世一提行配传记。',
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
      lineageTreeVariant: 'style_1',
      lineageTreeGenerations: 5,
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
    id: 'su',
    name: '苏式',
    subtitle: '垂丝横列 · 脉络清晰',
    badge: '苏洵体例',
    description: '仿古线装右开、185×290mm 标准线装，双边黑鱼尾版心，纵横垂丝适合大族。',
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
    id: 'modern_double',
    name: '现代书籍',
    subtitle: '横排吊线 · 行传不分栏 · 古典一页眉',
    badge: '现代书籍',
    description:
      '以现代书籍阅读习惯及设计风格，对世系、传记进行排版设计；符合现代人从左至右的阅读习惯。',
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
];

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
  chartGeometry: ChartGeometryKind;
  chartMemberScope: BookChartMemberScope;
  registerDirection: BookRegisterDirection;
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
    lineageTreeVariant:
      layout.lineageTreeVariant ??
      (layout.lineageStyle === 'su' ? 'style_2' : 'style_1'),
    lineageTreeGenerations: normalizedStyle.generationsPerPage,
    chartGeometry: normalizedStyle.chartGeometry,
    chartMemberScope: normalizedStyle.chartMemberScope,
    registerDirection: normalizedStyle.registerDirection,
    eulerChartMode: normalizedStyle.eulerChartMode,
    styleCapabilities: {
      id: strategy.id,
      label: strategy.label,
      implemented: strategy.implemented,
      hasChart: strategy.hasChart,
      bindingMode: strategy.bindingMode,
      chartGeometry: strategy.chartGeometry,
      defaultChartDirection: strategy.defaultChartDirection,
      allowedChartDirections: strategy.allowedChartDirections,
      defaultGenerationsPerPage: strategy.defaultGenerationsPerPage,
      allowedGenerationsPerPage: strategy.allowedGenerationsPerPage,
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
  { value: 'punctuation_ellipsis', label: '标点（省略号）' },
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
      value: 'style_1',
      label: '样式一 · 右标居中垂丝',
      shortLabel: '样式一',
      desc: '右侧世标，从右向左排布，父节点居中垂丝，首世大字',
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

export const REGISTER_DIRECTION_OPTIONS: ReadonlyArray<{
  value: BookRegisterDirection;
  label: string;
}> = [
  { value: 'vertical', label: '竖排' },
  { value: 'horizontal', label: '横排' },
];

export const EULER_CHART_MODE_OPTIONS: ReadonlyArray<{
  value: BookEulerChartMode;
  label: string;
}> = [
  { value: 'split', label: '图录分篇' },
  { value: 'inline_brief', label: '格内简传' },
];
