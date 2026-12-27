import type {
  BookCanvasGridLayout,
  BookWidgetInstance,
  BookWidgetType,
  CatalogCanvasPageNode,
} from '../types';

export interface BookWidgetDefinition {
  type: BookWidgetType;
  label: string;
  description: string;
  defaultSpan: 1 | 2;
  createDefault: (id: string) => BookWidgetInstance;
}

export interface BookCanvasPageTemplate {
  id: 'blank' | 'family_overview' | 'chronicle';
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
  { value: 'hero_two_col', label: '首行通栏 + 双栏', hint: '首块通栏标题，下方双栏混排' },
] as const;

export const BOOK_WIDGET_DEFINITIONS: readonly BookWidgetDefinition[] = [
  {
    type: 'heading_plaque',
    label: '标题牌匾',
    description: '卷首大标题、副标题与古籍装饰线',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'heading_plaque',
      span: 2,
      title: '家族概况',
      subtitle: '敬宗收族 · 薪火相传',
      align: 'center',
      variant: 'ornament',
    }),
  },
  {
    type: 'rich_text',
    label: '题词 / 文本块',
    description: '卷首题词、引文框或说明段落',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'rich_text',
      span: 2,
      title: '编修弁言',
      body: '参天之木，必有其根；怀山之水，必有其源。谨以本卷纪家族源流、世系传承与先贤懿行，以启后昆。',
      align: 'left',
      variant: 'quote',
    }),
  },
  {
    type: 'family_stats',
    label: '家族概况统计卡',
    description: '实时汇总入谱族人、传承世代、支系与谱文',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'family_stats',
      span: 2,
      title: '全族数据一览',
      metrics: ['members', 'generations', 'charts', 'articles'],
    }),
  },
  {
    type: 'timeline',
    label: '修谱大事记时间轴',
    description: '按年代编排迁徙、建祠与历次修谱历程',
    defaultSpan: 2,
    createDefault: (id) => ({
      id,
      type: 'timeline',
      span: 2,
      title: '历次修谱纪事',
      items: [
        {
          id: `${id}-1`,
          year: '清光绪年间',
          title: '首修宗谱',
          description: '合族立议，始辑先祖源流与各房世系。',
        },
        {
          id: `${id}-2`,
          year: '2008 年',
          title: '续修铅印',
          description: '整理旧谱残卷，补录近百年繁衍世次。',
        },
        {
          id: `${id}-3`,
          year: '2026 年',
          title: '云谱数字化三修',
          description: '建立家族数字档案，同步印制纸本与电子宗谱。',
        },
      ],
    }),
  },
  {
    type: 'qr_card',
    label: '扫码阅谱卡',
    description: '嵌入当前谱书微信小程序码与说明文案',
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
    label: '印章 / 装饰分割',
    description: '朱文方印落款或古籍装饰分割线',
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

const WIDGET_DEF_MAP = new Map<BookWidgetType, BookWidgetDefinition>(
  BOOK_WIDGET_DEFINITIONS.map((def) => [def.type, def]),
);

export function getBookWidgetDefinition(
  type: BookWidgetType,
): BookWidgetDefinition {
  return WIDGET_DEF_MAP.get(type) ?? BOOK_WIDGET_DEFINITIONS[0]!;
}

export function createBookWidgetInstance(
  type: BookWidgetType,
  idSuffix?: string,
): BookWidgetInstance {
  const def = getBookWidgetDefinition(type);
  const id = `w_${type}_${idSuffix ?? Math.random().toString(36).slice(2, 8)}`;
  return def.createDefault(id);
}

export const BOOK_CANVAS_PAGE_TEMPLATES: readonly BookCanvasPageTemplate[] = [
  {
    id: 'family_overview',
    label: '家族概况页',
    description: '标题牌匾 + 家族实时统计卡 + 题词引文 + 朱文印章',
    defaultTitle: '家族概况',
    gridLayout: 'hero_two_col',
    buildWidgets: (prefix) => [
      createBookWidgetInstance('heading_plaque', `${prefix}_1`),
      createBookWidgetInstance('family_stats', `${prefix}_2`),
      createBookWidgetInstance('rich_text', `${prefix}_3`),
      createBookWidgetInstance('seal_divider', `${prefix}_4`),
    ],
  },
  {
    id: 'chronicle',
    label: '修谱大事记页',
    description: '标题牌匾 + 修谱时间轴 + 扫码阅谱卡',
    defaultTitle: '修谱大事记',
    gridLayout: 'single',
    buildWidgets: (prefix) => [
      {
        ...createBookWidgetInstance('heading_plaque', `${prefix}_1`),
        title: '修谱大事记',
        subtitle: '历代先贤纂修源流考',
      },
      createBookWidgetInstance('timeline', `${prefix}_2`),
      {
        ...createBookWidgetInstance('qr_card', `${prefix}_3`),
        span: 2,
      },
    ],
  },
  {
    id: 'blank',
    label: '空白组件页',
    description: '仅含标题牌匾，按需自由插入组件',
    defaultTitle: '新建组件页',
    gridLayout: 'single',
    buildWidgets: (prefix) => [
      {
        ...createBookWidgetInstance('heading_plaque', `${prefix}_1`),
        title: '新建组件页',
        subtitle: '',
      },
    ],
  },
] as const;

export function createCanvasPageNode(
  templateId: BookCanvasPageTemplate['id'],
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
