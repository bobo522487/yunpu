import type { BookLayoutConfig } from '../types';

export type BookTemplateGroup = 'cover' | 'prose' | 'lineage' | 'custom';

export interface BookTemplatePreset {
  id: string;
  name: string;
  group: BookTemplateGroup;
  description: string;
  /** Preview visual cue rendered inside the miniature card */
  previewBadge: string;
  isVerticalPreview: boolean;
  layoutPatch: Partial<BookLayoutConfig>;
  isCustom?: boolean;
  isRecommended?: boolean;
}

export const BOOK_TEMPLATE_GROUP_LABELS: Record<BookTemplateGroup, string> = {
  cover: '家族封面',
  prose: '谱文版式',
  lineage: '世系版式',
  custom: '我的收藏',
};

export const BUILTIN_BOOK_TEMPLATES: BookTemplatePreset[] = [
  {
    id: 'builtin-cover-thread-classic',
    name: '古籍线装经典',
    group: 'cover',
    description: '传统线装双边栏、黑鱼尾、汉字版心页码（〇〇一）',
    previewBadge: '线装 · 宋体',
    isVerticalPreview: true,
    isRecommended: true,
    layoutPatch: {
      bindingStyle: 'thread',
      paperSize: 'thread_185x290',
      borderStyle: 'double',
      fontFamily: 'song',
      fishtailStyle: 'black',
      pageNumberStyle: 'chinese',
      showHeaderName: true,
      showHallName: true,
    },
  },
  {
    id: 'builtin-cover-modern-clean',
    name: '极简现代精装',
    group: 'cover',
    description: '现代大度16开精装单框线、清晰阿拉伯页码与黑体标题',
    previewBadge: '精装 · 现代',
    isVerticalPreview: false,
    layoutPatch: {
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      borderStyle: 'single',
      fontFamily: 'hei',
      fishtailStyle: 'none',
      pageNumberStyle: 'arabic',
      showHeaderName: true,
      showHallName: true,
    },
  },
  {
    id: 'builtin-prose-fangsong',
    name: '仿古宣纸谱文',
    group: 'prose',
    description: '传统十六开仿宋体、疏朗行距、白鱼尾配双边版框',
    previewBadge: '十六开 · 仿宋',
    isVerticalPreview: true,
    layoutPatch: {
      bindingStyle: 'thread',
      paperSize: 'k16_185x260',
      borderStyle: 'double',
      fontFamily: 'fangsong',
      density: 'loose',
      fishtailStyle: 'white',
      pageNumberStyle: 'chinese',
    },
  },
  {
    id: 'builtin-prose-kai-clean',
    name: '楷体清雅版式',
    group: 'prose',
    description: '大度16开楷体正文、标准留白，适合谱序传记阅读',
    previewBadge: '大度16开 · 楷体',
    isVerticalPreview: false,
    layoutPatch: {
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      borderStyle: 'single',
      fontFamily: 'kai',
      density: 'standard',
      fishtailStyle: 'none',
      pageNumberStyle: 'chinese',
    },
  },
  {
    id: 'builtin-lineage-euler',
    name: '欧式五世提行',
    group: 'lineage',
    description: '欧阳修体例，五世一提行、版心鱼尾配宋体正文',
    previewBadge: '欧式世系',
    isVerticalPreview: true,
    isRecommended: true,
    layoutPatch: {
      lineageStyle: 'euler',
      bindingStyle: 'thread',
      borderStyle: 'double',
      fontFamily: 'song',
      fishtailStyle: 'black',
      showDiaoxian: true,
      showShixi: true,
      pageNumberStyle: 'chinese',
    },
  },
  {
    id: 'builtin-lineage-su',
    name: '苏式垂丝横列',
    group: 'lineage',
    description: '苏洵体例，纵横交错脉络清晰，适合多支派大族',
    previewBadge: '苏式世系',
    isVerticalPreview: true,
    layoutPatch: {
      lineageStyle: 'su',
      bindingStyle: 'thread',
      borderStyle: 'double',
      fontFamily: 'song',
      fishtailStyle: 'white',
      showDiaoxian: true,
      showShixi: true,
      pageNumberStyle: 'chinese',
    },
  },
  {
    id: 'builtin-lineage-modern',
    name: '现代书籍',
    group: 'lineage',
    description:
      '以现代书籍阅读习惯及设计风格，对世系、传记进行排版设计；横九世、行传不分栏、页眉古典一',
    previewBadge: '现代书籍',
    isVerticalPreview: false,
    layoutPatch: {
      lineageStyle: 'modern_double',
      bindingStyle: 'hardcover',
      openDirection: 'left',
      paperSize: 'd16_210x285',
      borderStyle: 'double',
      density: 'standard',
      fishtailStyle: 'black',
      headerStyle: 'style_1',
      showDiaoxian: true,
      showShixi: true,
      indexTableStyle: 'horizontal',
      indexTableColumns: 4,
      lineageTreeStyle: 'horizontal',
      lineageTreeGenerations: 9,
      pageNumberStyle: 'arabic',
    },
  },
];

const CUSTOM_TEMPLATES_STORAGE_KEY = 'yunpu:book-templates:v1';

export function loadCustomBookTemplates(): BookTemplatePreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BookTemplatePreset =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.layoutPatch === 'object',
    );
  } catch {
    return [];
  }
}

export function saveCustomBookTemplates(items: BookTemplatePreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CUSTOM_TEMPLATES_STORAGE_KEY,
      JSON.stringify(items.slice(0, 40)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function createCustomBookTemplate(
  name: string,
  layout: BookLayoutConfig,
): BookTemplatePreset {
  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || '自定义谱书模板',
    group: 'custom',
    description: '跨家族可复用的收藏版式',
    previewBadge: layout.bindingStyle === 'thread' ? '线装收藏' : '精装收藏',
    isVerticalPreview: layout.bindingStyle === 'thread',
    layoutPatch: { ...layout },
    isCustom: true,
  };
}

export function isBookTemplateApplied(
  layout: BookLayoutConfig,
  template: BookTemplatePreset,
): boolean {
  return Object.entries(template.layoutPatch).every(([key, value]) => {
    if (value === undefined) return true;
    return (
      (layout as unknown as Record<string, unknown>)[key] ===
      (value as unknown)
    );
  });
}
