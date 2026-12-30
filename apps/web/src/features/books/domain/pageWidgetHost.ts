import {
  cloneBookWidgetInstance,
  createBookWidgetInstance,
} from './bookWidgetRegistry';
import {
  findCatalogNode,
  type BookWorkspaceTarget,
} from './bookWorkspaceSelection';
import type {
  BookRecord,
  BookWidgetInstance,
  BookWidgetType,
  FrontMatterBgPageKey,
} from '../types';

const WIDGET_ID_PREFIX = 'widget:';

/**
 * 画布选中项的强类型判别联合（ADR-0227）：
 * 收口原先散落在 3 个模块中的 `'widget:<id>'` 字符串前缀拼接与切片协议。
 */
export type SelectedCanvasItem =
  | { kind: 'spec'; specId: string }
  | { kind: 'widget'; widgetId: string };

export function parseSelectedCanvasItem(
  rawId: string | null | undefined,
): SelectedCanvasItem | null {
  if (!rawId) return null;
  if (rawId.startsWith(WIDGET_ID_PREFIX)) {
    const widgetId = rawId.slice(WIDGET_ID_PREFIX.length);
    return widgetId ? { kind: 'widget', widgetId } : null;
  }
  return { kind: 'spec', specId: rawId };
}

export function formatSelectedCanvasItem(
  item: SelectedCanvasItem | null,
): string | null {
  if (!item) return null;
  return item.kind === 'widget' ? `${WIDGET_ID_PREFIX}${item.widgetId}` : item.specId;
}

export function toWidgetSelectionKey(widgetId: string): string {
  return `${WIDGET_ID_PREFIX}${widgetId}`;
}

export type PageWidgetHostKind = 'canvas_page' | 'front_matter';

export type PageWidgetRowTestIdPrefix =
  | 'book-canvas-layer-item'
  | 'book-frontmatter-widget-row';

export interface ResolvedPageWidgetCollection {
  readonly kind: PageWidgetHostKind;
  readonly hostKey: string;
  readonly frontMatterPageKey?: FrontMatterBgPageKey;
  readonly canvasNodeId?: string;
  readonly widgets: readonly BookWidgetInstance[];
  readonly rowTestIdPrefix: PageWidgetRowTestIdPrefix;
}

/**
 * 谱书页面标准组件宿主统一接缝（ADR-0227）：
 * 屏蔽 `canvas_page`（sections[].widgets）与 `front_matter`（publishingMeta.customPageWidgets）
 * 两套底层存储差异，向上层组件树与检查器暴露单一读写接口。
 */
export interface PageWidgetHost extends ResolvedPageWidgetCollection {
  readonly selectedWidgetId: string | null;
  updateWidgets: (nextWidgets: BookWidgetInstance[]) => void;
  selectWidget: (widgetId: string | null) => void;
  requestAddWidget?: () => void;
}

export function resolvePageWidgetCollection(
  book: BookRecord | null,
  target: BookWorkspaceTarget,
): ResolvedPageWidgetCollection | null {
  if (!book) return null;
  if (target.kind === 'canvas_page') {
    const found = findCatalogNode(book, target.nodeId);
    if (found?.leaf?.nodeType !== 'canvas_page') return null;
    return {
      kind: 'canvas_page',
      hostKey: found.leaf.id,
      canvasNodeId: found.leaf.id,
      widgets: found.leaf.widgets ?? [],
      rowTestIdPrefix: 'book-canvas-layer-item',
    };
  }
  if (target.kind === 'front_matter') {
    const widgets =
      book.layoutConfig.publishingMeta?.customPageWidgets?.[target.pageKey] ?? [];
    return {
      kind: 'front_matter',
      hostKey: target.pageKey,
      frontMatterPageKey: target.pageKey,
      widgets,
      rowTestIdPrefix: 'book-frontmatter-widget-row',
    };
  }
  return null;
}

export function renameWidgetInList(
  widgets: readonly BookWidgetInstance[],
  widgetId: string,
  nextTitle: string,
): BookWidgetInstance[] | null {
  const trimmed = nextTitle.trim();
  if (!trimmed) return null;
  return widgets.map((w) => (w.id === widgetId ? { ...w, title: trimmed } : w));
}

export function toggleWidgetHiddenInList(
  widgets: readonly BookWidgetInstance[],
  widgetId: string,
): BookWidgetInstance[] {
  return widgets.map((w) =>
    w.id === widgetId ? { ...w, hidden: !w.hidden } : w,
  );
}

export function removeWidgetFromList(
  widgets: readonly BookWidgetInstance[],
  widgetId: string,
): BookWidgetInstance[] {
  return widgets.filter((w) => w.id !== widgetId);
}

export function patchWidgetBoxInList(
  widgets: readonly BookWidgetInstance[],
  widgetId: string,
  boxPatch: { x?: number; y?: number; width?: number; height?: number },
): BookWidgetInstance[] {
  return widgets.map((w) => (w.id === widgetId ? { ...w, ...boxPatch } : w));
}

export function prepareNewWidgetForHost(
  type: BookWidgetType,
  hostKind: PageWidgetHostKind,
  existingCount: number,
): BookWidgetInstance {
  const baseWidget = createBookWidgetInstance(type);
  if (hostKind !== 'front_matter') return baseWidget;
  const offset = Math.min(existingCount * 6, 36);
  return {
    ...baseWidget,
    x: 24 + offset,
    y: 28 + offset,
    width: type === 'image' ? 60 : 68,
    height: type === 'image' ? 60 : 32,
  };
}

export function preparePastedWidgetForHost(
  copied: BookWidgetInstance,
  hostKind: PageWidgetHostKind,
): BookWidgetInstance {
  const cloned = cloneBookWidgetInstance(copied);
  if (hostKind !== 'front_matter') return cloned;
  return {
    ...cloned,
    x: cloned.x ?? 24,
    y: cloned.y ?? 28,
    width: cloned.width ?? (cloned.type === 'image' ? 60 : 68),
    height: cloned.height ?? (cloned.type === 'image' ? 60 : 32),
  };
}
