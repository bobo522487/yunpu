import type {
  BookCanvasGridLayout,
  BookWidgetInstance,
  BookWidgetType,
  CatalogCanvasPageNode,
} from '../types';

export type BookWidgetCategory = 'basic' | 'legacy';

export interface BookWidgetDefinition {
  type: BookWidgetType;
  label: string;
  description: string;
  category: BookWidgetCategory;
  defaultSpan: 1 | 2;
  isDataBound?: boolean;
  createDefault: (id: string) => BookWidgetInstance;
}

export interface BookCanvasPageTemplate {
  id:
    | 'blank'
    | 'family_overview'
    | 'chronicle'
    | 'branch_spotlight'
    | 'ancestors_gallery';
  label: string;
  description: string;
  defaultTitle: string;
  gridLayout: BookCanvasGridLayout;
  buildWidgets: (prefix: string) => BookWidgetInstance[];
}

export const BOOK_CANVAS_GRID_LAYOUT_OPTIONS: readonly {
  value: BookCanvasGridLayout;
  label: string;
  hint: string;
}[] = [
  { value: 'single', label: '单栏流式', hint: '组件按顺序垂直排布' },
  { value: 'two_col', label: '双栏均分', hint: '两列等宽栅格，支持通栏跨列' },
  { value: 'hero_two_col', label: '首行通栏 + 双栏', hint: '首块通栏，下方双栏混排' },
] as const;

/**
 * 基础组件注册表（ADR-0207）：
 * 组件页新增入口仅提供两类通用基础组件——文本与图片。
 */
export const BOOK_WIDGET_DEFINITIONS: readonly BookWidgetDefinition[] = [
  {
    type: 'text',
    label: '文本',
    description: '自定义文字内容，支持颜色、字体、字号、对齐、加粗、斜体与字间距',
    category: 'basic',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'text',
      span: 2,
      body: '双击或在右侧属性面板输入文本内容',
      textAlign: 'left',
      fontFamily: 'song',
      fontSize: 16,
      fontWeight: 'normal',
      fontStyle: 'normal',
      letterSpacing: 0,
    }),
  },
  {
    type: 'image',
    label: '图片',
    description: '支持本地上传、内置预设或图片链接，以及裁切铺满、完整适应、拉伸填满',
    category: 'basic',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'image',
      span: 2,
      imageFit: 'cover',
    }),
  },
] as const;

/**
 * 历史存量微件只读兼容定义（ADR-0207）：
 * 已从「添加组件」面板中移除，仅用于解析和兼容渲染历史谱书中的旧数据。
 */
export const LEGACY_BOOK_WIDGET_DEFINITIONS: readonly BookWidgetDefinition[] = [
  {
    type: 'rich_text',
    label: '文本块（旧版）',
    description: '历史富文本块，可按基础文本编辑样式',
    category: 'basic',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'rich_text',
      span: 2,
      title: '编修弁言',
      body: '参天之木，必有其根；怀山之水，必有其源。',
      align: 'left',
      variant: 'quote',
    }),
  },
  {
    type: 'heading_plaque',
    label: '标题牌匾（已退场）',
    description: '历史存量微件，仅保留只读兼容渲染',
    category: 'legacy',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'heading_plaque',
      span: 2,
      title: '家族概况',
      subtitle: '',
      align: 'center',
      variant: 'ornament',
    }),
  },
  {
    type: 'family_stats',
    label: '家族概况统计卡（已退场）',
    description: '历史存量微件，仅保留只读兼容渲染',
    category: 'legacy',
    defaultSpan: 2,
    isDataBound: true,
    createDefault: (id) => ({
      id,
      type: 'family_stats',
      span: 2,
      title: '全族数据一览',
      metrics: ['members', 'generations', 'charts', 'articles'],
    }),
  },
  {
    type: 'lineage_excerpt',
    label: '世系切片卡（已退场）',
    description: '历史存量微件，仅保留只读兼容渲染',
    category: 'legacy',
    defaultSpan: 2,
    isDataBound: true,
    createDefault: (id) => ({
      id,
      type: 'lineage_excerpt',
      span: 2,
      title: '支系源流切片',
      maxGenerations: 3,
      showLifespan: true,
      showSpouse: true,
    }),
  },
  {
    type: 'person_roster',
    label: '族人名录卡（已退场）',
    description: '历史存量微件，仅保留只读兼容渲染',
    category: 'legacy',
    defaultSpan: 2,
    isDataBound: true,
    createDefault: (id) => ({
      id,
      type: 'person_roster',
      span: 2,
      title: '先贤人物志',
      columns: 2,
      showLifespan: true,
      showSpouse: false,
    }),
  },
  {
    type: 'generation_poem',
    label: '字辈派语卡（已退场）',
    description: '历史存量微件，仅保留只读兼容渲染',
    category: 'legacy',
    defaultSpan: 2,
    isDataBound: true,
    createDefault: (id) => ({
      id,
      type: 'generation_poem',
      span: 2,
      title: '家族字辈派语',
      charsPerLine: 5,
      variant: 'grid',
    }),
  },
  {
    type: 'timeline',
    label: '修谱大事记时间轴（已退场）',
    description: '历史存量微件，仅保留只读兼容渲染',
    category: 'legacy',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'timeline',
      span: 2,
      title: '历次修谱纪事',
      items: [],
    }),
  },
  {
    type: 'qr_card',
    label: '扫码阅谱卡（已退场）',
    description: '历史存量微件，仅保留只读兼容渲染',
    category: 'legacy',
    defaultSpan: 1,
    createDefault: (id) => ({
      id,
      type: 'qr_card',
      span: 1,
      title: '扫码云端阅谱',
      caption: '微信扫描二维码，随时查阅家族世系与最新修订',
    }),
  },
  {
    type: 'seal_divider',
    label: '印章 / 装饰分割（已退场）',
    description: '历史存量微件，仅保留只读兼容渲染',
    category: 'legacy',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'seal_divider',
      span: 2,
      sealText: '敬宗睦族',
      variant: 'seal',
      align: 'center',
    }),
  },
] as const;

const ALL_WIDGET_DEFS: readonly BookWidgetDefinition[] = [
  ...BOOK_WIDGET_DEFINITIONS,
  ...LEGACY_BOOK_WIDGET_DEFINITIONS,
];

const WIDGET_DEF_MAP = new Map<BookWidgetType, BookWidgetDefinition>(
  ALL_WIDGET_DEFS.map((def) => [def.type, def]),
);

export function getBookWidgetDefinition(
  type: BookWidgetType,
): BookWidgetDefinition {
  return WIDGET_DEF_MAP.get(type) ?? BOOK_WIDGET_DEFINITIONS[0]!;
}

export function isBasicBookWidgetType(type: BookWidgetType): boolean {
  return type === 'text' || type === 'image' || type === 'rich_text';
}

export function isLegacyBookWidgetType(type: BookWidgetType): boolean {
  return getBookWidgetDefinition(type).category === 'legacy';
}

export function createBookWidgetInstance(
  type: BookWidgetType,
  idSuffix?: string,
): BookWidgetInstance {
  const def = getBookWidgetDefinition(type);
  const id = `w_${type}_${idSuffix ?? Math.random().toString(36).slice(2, 8)}`;
  return def.createDefault(id);
}

export function cloneBookWidgetInstance(
  widget: BookWidgetInstance,
  idSuffix?: string,
): BookWidgetInstance {
  const suffix = idSuffix ?? Math.random().toString(36).slice(2, 8);
  return {
    ...widget,
    id: `w_${widget.type}_${suffix}`,
    metrics: widget.metrics ? [...widget.metrics] : undefined,
    personIds: widget.personIds ? [...widget.personIds] : undefined,
    items: widget.items
      ? widget.items.map((item, idx) => ({
          ...item,
          id: `${suffix}-${idx + 1}`,
        }))
      : undefined,
  };
}

export function cloneCanvasPageNode(
  node: CatalogCanvasPageNode,
  idSuffix?: string,
): CatalogCanvasPageNode {
  const suffix = idSuffix ?? Math.random().toString(36).slice(2, 8);
  return {
    ...node,
    id: `canvas_${suffix}`,
    displayTitle: `${node.displayTitle}（副本）`,
    widgets: (node.widgets ?? []).map((w, idx) =>
      cloneBookWidgetInstance(w, `${suffix}_${idx + 1}`),
    ),
  };
}

/**
 * 新建组件页模板（ADR-0207）：
 * 去除原 4 套家族数据微件模板，仅保留空白自由页。
 */
export const BOOK_CANVAS_PAGE_TEMPLATES: readonly BookCanvasPageTemplate[] = [
  {
    id: 'blank',
    label: '空白组件页',
    description: '默认包含一段基础文本，可按需自由添加文本与图片组件',
    defaultTitle: '新建组件页',
    gridLayout: 'single',
    buildWidgets: (prefix) => [
      createBookWidgetInstance('text', `${prefix}_1`),
    ],
  },
] as const;

export function createCanvasPageNode(
  templateId: BookCanvasPageTemplate['id'] = 'blank',
  displayTitle?: string,
): CatalogCanvasPageNode {
  const template =
    BOOK_CANVAS_PAGE_TEMPLATES.find((t) => t.id === templateId) ??
    BOOK_CANVAS_PAGE_TEMPLATES[0]!;
  const suffix = Math.random().toString(36).slice(2, 8);
  return {
    id: `canvas_${suffix}`,
    nodeType: 'canvas_page',
    displayTitle: displayTitle?.trim() || template.defaultTitle,
    inToc: true,
    pageBreakBefore: true,
    gridLayout: template.gridLayout,
    widgets: template.buildWidgets(suffix),
  };
}
