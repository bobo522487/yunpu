import React, { useMemo } from 'react';
import {
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  Stamp,
  Trash2,
  Type,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { StaticTree } from '@/components/common/Tree/StaticTree';
import { Tree } from '@/components/common/Tree/Tree';
import type { FlattenedItem, TreeItem } from '@/components/common/Tree/types';
import {
  isCanvasComponentHideable,
  isCanvasComponentHidden,
  resolveClickableCanvasSpecsForTarget,
  type CanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import type { BookCatalogCommand } from '../domain/bookCatalog';
import {
  cloneBookWidgetInstance,
  getBookWidgetDefinition,
  isLegacyBookWidgetType,
} from '../domain/bookWidgetRegistry';
import type { BookWorkspaceTarget } from '../domain/bookWorkspaceSelection';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type {
  BookLayoutConfig,
  BookWidgetInstance,
  CatalogCanvasPageNode,
  FrontMatterBgPageKey,
} from '../types';

export interface BookSidebarComponentTreeProps {
  target: BookWorkspaceTarget;
  /** 若当前目标为自由组件页，则传入对应节点以展示可拖拽排序的画布组件树 */
  canvasPageNode?: CatalogCanvasPageNode | null;
  /** 可选预解析的装帧页可点击组件清单 */
  frontMatterSpecs?: readonly CanvasComponentSpec[];
  /** 当前装帧页已添加的标准组件列表（文本 / 图片） */
  frontMatterWidgets?: readonly BookWidgetInstance[];
  layout: BookLayoutConfig;
  canWrite: boolean;
  selectedComponentId?: string | null;
  selectedCanvasWidgetId?: string | null;
  onSelectComponent: (componentId: string) => void;
  onClearComponentSelection?: () => void;
  onToggleComponentVisibility?: (componentId: string, visible: boolean) => void;
  onSelectCanvasWidget?: (nodeId: string, widgetId: string | null) => void;
  onRequestAddCanvasWidget?: (nodeId: string) => void;
  onRequestAddFrontMatterWidget?: (pageKey: FrontMatterBgPageKey) => void;
  onUpdateFrontMatterWidgets?: (
    pageKey: FrontMatterBgPageKey,
    widgets: BookWidgetInstance[],
  ) => void;
  onDispatchCatalogCommand?: (command: BookCatalogCommand) => void;
}

/** 计算组件页画布组件在左侧组件树中的展示名称（单源纯函数，便于单测）。 */
export function resolveCanvasWidgetDisplayLabel(
  widget: BookWidgetInstance,
): string {
  const def = getBookWidgetDefinition(widget.type);
  if (widget.title?.trim()) return widget.title.trim();
  if (widget.type === 'text' && widget.body?.trim()) {
    const snippet = widget.body.trim().replace(/\s+/g, ' ');
    return snippet.length > 16 ? `${snippet.slice(0, 16)}…` : snippet;
  }
  return def.label;
}

/** 将 `Tree` 拖拽回传的新 `TreeItem[]` 顺序还原为新的 `BookWidgetInstance[]`。 */
export function reorderCanvasWidgetsByTreeItems(
  widgets: readonly BookWidgetInstance[],
  nextItems: readonly TreeItem[],
): BookWidgetInstance[] | null {
  if (nextItems.length !== widgets.length) return null;
  const byId = new Map(widgets.map((w) => [w.id, w]));
  const reordered: BookWidgetInstance[] = [];
  let changed = false;
  for (let i = 0; i < nextItems.length; i += 1) {
    const id = String(nextItems[i]!.id);
    const widget = byId.get(id);
    if (!widget) return null;
    if (widgets[i]?.id !== id) changed = true;
    reordered.push(widget);
  }
  return changed ? reordered : null;
}

function renderSpecIcon(spec: CanvasComponentSpec, isSelected: boolean) {
  const cls = isSelected ? 'text-primary' : 'text-muted-foreground';
  if (spec.id.includes('seal')) {
    return <Stamp size={15} className={cls} aria-hidden="true" />;
  }
  if (spec.id.includes('qr') || spec.supportsTextStyle === false) {
    return <ImageIcon size={15} className={cls} aria-hidden="true" />;
  }
  return <Type size={15} className={cls} aria-hidden="true" />;
}

function renderWidgetIcon(widget: BookWidgetInstance, isSelected: boolean) {
  const cls = isSelected ? 'text-primary' : 'text-muted-foreground';
  if (widget.type === 'image') {
    return <ImageIcon size={15} className={cls} aria-hidden="true" />;
  }
  if (widget.type === 'text' || widget.type === 'rich_text') {
    return <Type size={15} className={cls} aria-hidden="true" />;
  }
  return <LayoutGrid size={15} className={cls} aria-hidden="true" />;
}

const NOOP_ITEMS_CHANGE = () => {};

/**
 * 左侧谱书侧边栏下半区「组件目录树」（ADR-0210）：
 * - 与上方页面树共用同一套 `components/common/Tree`（`Tree` / `StaticTree`）原语（28px 行高、13px 字号、无边框卡片）；
 * - 同时覆盖装帧页组件（封面/扉页/封底）与自定义组件页（`canvas_page`）画布组件（支持拖拽重排、复制/粘贴、显隐与删除）。
 */
export const BookSidebarComponentTree: React.FC<BookSidebarComponentTreeProps> = ({
  target,
  canvasPageNode = null,
  frontMatterSpecs,
  frontMatterWidgets = [],
  layout,
  canWrite,
  selectedComponentId = null,
  selectedCanvasWidgetId = null,
  onSelectComponent,
  onClearComponentSelection,
  onToggleComponentVisibility,
  onSelectCanvasWidget,
  onRequestAddCanvasWidget,
  onRequestAddFrontMatterWidget,
  onUpdateFrontMatterWidgets,
  onDispatchCatalogCommand,
}) => {
  const copiedWidget = useBookSidebarSlotStore((s) => s.copiedWidget);
  const setCopiedWidget = useBookSidebarSlotStore((s) => s.setCopiedWidget);

  const isCanvasPage = target.kind === 'canvas_page' && Boolean(canvasPageNode);
  const frontMatterPageKey =
    target.kind === 'front_matter' ? target.pageKey : null;
  const specs = useMemo<readonly CanvasComponentSpec[]>(
    () =>
      isCanvasPage
        ? []
        : (frontMatterSpecs ?? resolveClickableCanvasSpecsForTarget(target)),
    [frontMatterSpecs, isCanvasPage, target],
  );
  const widgets = isCanvasPage
    ? (canvasPageNode?.widgets ?? [])
    : frontMatterPageKey
      ? frontMatterWidgets
      : [];
  const activeFrontMatterWidgetId =
    frontMatterPageKey && selectedComponentId?.startsWith('widget:')
      ? selectedComponentId.slice('widget:'.length)
      : null;

  const specById = useMemo(
    () => new Map(specs.map((s) => [s.id, s])),
    [specs],
  );

  const specTreeItems = useMemo<TreeItem[]>(
    () =>
      specs.map((spec) => ({
        id: spec.id,
        type: 'item',
        data: { name: spec.label },
        children: [],
      })),
    [specs],
  );

  const widgetById = useMemo(
    () => new Map(widgets.map((w) => [w.id, w])),
    [widgets],
  );

  const widgetTreeItems = useMemo<TreeItem[]>(
    () =>
      widgets.map((widget) => ({
        id: widget.id,
        type: 'item',
        data: { name: resolveCanvasWidgetDisplayLabel(widget) },
        children: [],
      })),
    [widgets],
  );


  const canAddWidgetHere =
    canWrite &&
    ((isCanvasPage && Boolean(canvasPageNode) && Boolean(onRequestAddCanvasWidget)) ||
      (Boolean(frontMatterPageKey) && Boolean(onRequestAddFrontMatterWidget)));

  const handleRequestAddWidget = () => {
    if (isCanvasPage && canvasPageNode && onRequestAddCanvasWidget) {
      onRequestAddCanvasWidget(canvasPageNode.id);
    } else if (frontMatterPageKey && onRequestAddFrontMatterWidget) {
      onRequestAddFrontMatterWidget(frontMatterPageKey);
    }
  };

  const handlePasteWidget = () => {
    if (!copiedWidget) return;
    const cloned = cloneBookWidgetInstance(copiedWidget);
    if (isCanvasPage && canvasPageNode && onDispatchCatalogCommand) {
      onDispatchCatalogCommand({
        type: 'update_canvas_page',
        nodeId: canvasPageNode.id,
        updates: { widgets: [...widgets, cloned] },
      });
      onSelectCanvasWidget?.(canvasPageNode.id, cloned.id);
      return;
    }
    if (frontMatterPageKey && onUpdateFrontMatterWidgets) {
      const nextWidget: BookWidgetInstance = {
        ...cloned,
        x: cloned.x ?? 24,
        y: cloned.y ?? 28,
        width: cloned.width ?? (cloned.type === 'image' ? 60 : 68),
        height: cloned.height ?? (cloned.type === 'image' ? 60 : 32),
      };
      onUpdateFrontMatterWidgets(frontMatterPageKey, [...frontMatterWidgets, nextWidget]);
      onSelectComponent(`widget:${nextWidget.id}`);
    }
  };

  return (
    <div
      data-testid="book-sidebar-component-tree"
      className="flex h-full min-h-0 flex-col bg-sidebar select-none"
    >
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-[12px] font-medium text-muted-foreground">
            组件
          </span>
        </div>

        {canAddWidgetHere && (
          <div className="flex shrink-0 items-center gap-0.5">
            {copiedWidget && !isLegacyBookWidgetType(copiedWidget.type) && (
              <button
                type="button"
                data-testid="book-sidebar-paste-widget-btn"
                onClick={handlePasteWidget}
                aria-label="粘贴已复制的组件"
                title={`粘贴「${resolveCanvasWidgetDisplayLabel(copiedWidget)}」`}
                className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
              >
                <ClipboardPaste size={14} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              data-testid="book-sidebar-add-widget-btn"
              onClick={handleRequestAddWidget}
              aria-label="添加标准组件"
              title="添加标准组件"
              className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
            >
              <Plus size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {isCanvasPage && canvasPageNode ? (
          widgets.length === 0 ? (
            <div
              data-testid="book-sidebar-component-tree-empty"
              className="px-2 py-4 text-center space-y-1.5"
            >
              <p className="text-[12px] text-muted-foreground">暂无组件</p>
              {canWrite && onRequestAddCanvasWidget && (
                <button
                  type="button"
                  onClick={() => onRequestAddCanvasWidget(canvasPageNode.id)}
                  className="text-[12px] font-medium text-primary hover:underline cursor-pointer"
                >
                  + 添加标准组件
                </button>
              )}
            </div>
          ) : (
            <Tree
              items={widgetTreeItems}
              onItemsChange={(next) => {
                if (!onDispatchCatalogCommand) return;
                const reordered = reorderCanvasWidgetsByTreeItems(widgets, next);
                if (!reordered) return;
                onDispatchCatalogCommand({
                  type: 'update_canvas_page',
                  nodeId: canvasPageNode.id,
                  updates: { widgets: reordered },
                });
              }}
              activeId={selectedCanvasWidgetId}
              draggable={canWrite}
              canHaveChildren={() => false}
              validateParent={(_, parentId) => parentId === null}
              onSelect={(item: FlattenedItem) => {
                const id = String(item.id);
                if (selectedCanvasWidgetId === id) {
                  onSelectCanvasWidget?.(canvasPageNode.id, null);
                } else {
                  onSelectCanvasWidget?.(canvasPageNode.id, id);
                }
              }}
              getRowTestId={(item) => `book-canvas-layer-item-${item.id}`}
              renderIcon={(item) => {
                const widget = widgetById.get(String(item.id));
                if (!widget) return null;
                return renderWidgetIcon(
                  widget,
                  selectedCanvasWidgetId === widget.id,
                );
              }}
              onRename={(id, nextName) => {
                const trimmed = nextName.trim();
                if (!trimmed || !onDispatchCatalogCommand) return;
                onDispatchCatalogCommand({
                  type: 'update_canvas_page',
                  nodeId: canvasPageNode.id,
                  updates: {
                    widgets: widgets.map((w) =>
                      w.id === id ? { ...w, title: trimmed } : w,
                    ),
                  },
                });
              }}
              renderTrailing={(item) => {
                const widget = widgetById.get(String(item.id));
                if (!widget?.hidden) return null;
                return (
                  <EyeOff
                    size={13}
                    aria-label="已隐藏"
                    className="shrink-0 text-muted-foreground/70"
                  />
                );
              }}
              hideTrailingOnHover={canWrite}
              renderActions={
                canWrite
                  ? (item, helpers) => {
                      const widget = widgetById.get(String(item.id));
                      if (!widget) return null;
                      return (
                        <>
                          <button
                            type="button"
                            aria-label={widget.hidden ? '显示组件' : '隐藏组件'}
                            title={widget.hidden ? '显示组件' : '隐藏组件'}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDispatchCatalogCommand?.({
                                type: 'update_canvas_page',
                                nodeId: canvasPageNode.id,
                                updates: {
                                  widgets: widgets.map((w) =>
                                    w.id === widget.id
                                      ? { ...w, hidden: !w.hidden }
                                      : w,
                                  ),
                                },
                              });
                            }}
                            className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                          >
                            {widget.hidden ? (
                              <EyeOff size={13} aria-hidden="true" />
                            ) : (
                              <Eye size={13} aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label="删除组件"
                            title="删除组件"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDispatchCatalogCommand?.({
                                type: 'update_canvas_page',
                                nodeId: canvasPageNode.id,
                                updates: {
                                  widgets: widgets.filter(
                                    (w) => w.id !== widget.id,
                                  ),
                                },
                              });
                              if (selectedCanvasWidgetId === widget.id) {
                                onSelectCanvasWidget?.(canvasPageNode.id, null);
                              }
                            }}
                            className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label="更多操作"
                                title="更多操作"
                                className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                              >
                                <MoreHorizontal size={14} aria-hidden="true" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-40">
                              {helpers?.startEditing && (
                                <DropdownMenuItem
                                  onClick={helpers.startEditing}
                                  className="cursor-pointer gap-2 text-[13px]"
                                >
                                  <Pencil size={14} className="text-muted-foreground" />
                                  <span>重命名</span>
                                </DropdownMenuItem>
                              )}
                              {!isLegacyBookWidgetType(widget.type) && (
                                <DropdownMenuItem
                                  onClick={() => setCopiedWidget(widget)}
                                  className="cursor-pointer gap-2 text-[13px]"
                                >
                                  <Copy size={14} className="text-muted-foreground" />
                                  <span>复制组件</span>
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => {
                                  onDispatchCatalogCommand?.({
                                    type: 'update_canvas_page',
                                    nodeId: canvasPageNode.id,
                                    updates: {
                                      widgets: widgets.filter(
                                        (w) => w.id !== widget.id,
                                      ),
                                    },
                                  });
                                  if (selectedCanvasWidgetId === widget.id) {
                                    onSelectCanvasWidget?.(canvasPageNode.id, null);
                                  }
                                }}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <Trash2 size={14} />
                                <span>删除组件</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </>
                      );
                    }
                  : undefined
              }
            />
          )
        ) : specs.length === 0 && widgets.length === 0 ? (
          <div
            data-testid="book-sidebar-component-tree-empty"
            className={
              canAddWidgetHere
                ? 'px-2 py-4 text-center space-y-1.5'
                : 'h-full'
            }
          >
            {canAddWidgetHere && (
              <>
                <p className="text-[12px] text-muted-foreground">暂无组件</p>
                <button
                  type="button"
                  onClick={handleRequestAddWidget}
                  className="text-[12px] font-medium text-primary hover:underline cursor-pointer"
                >
                  + 添加标准组件
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {specs.length > 0 && (
              <StaticTree
                items={specTreeItems}
                onItemsChange={NOOP_ITEMS_CHANGE}
                activeId={selectedComponentId}
                hideCollapseButton
                getRowTestId={(item) => `book-component-list-row-${item.id}`}
                onSelect={(item: FlattenedItem) => {
                  const id = String(item.id);
                  if (selectedComponentId === id && onClearComponentSelection) {
                    onClearComponentSelection();
                  } else {
                    onSelectComponent(id);
                  }
                }}
                renderIcon={(item) => {
                  const spec = specById.get(String(item.id));
                  if (!spec) return null;
                  return renderSpecIcon(spec, selectedComponentId === spec.id);
                }}
                renderTrailing={(item) => {
                  const spec = specById.get(String(item.id));
                  if (!spec || !isCanvasComponentHidden(spec, layout)) return null;
                  return (
                    <EyeOff
                      size={13}
                      aria-label="已隐藏"
                      className="shrink-0 text-muted-foreground/70"
                    />
                  );
                }}
                hideTrailingOnHover={canWrite}
                renderActions={
                  canWrite && onToggleComponentVisibility
                    ? (item) => {
                        const spec = specById.get(String(item.id));
                        if (!spec || !isCanvasComponentHideable(spec)) return null;
                        const hidden = isCanvasComponentHidden(spec, layout);
                        return (
                          <button
                            type="button"
                            data-testid={`book-component-visibility-btn-${spec.id}`}
                            aria-label={
                              hidden ? `显示${spec.label}` : `隐藏${spec.label}`
                            }
                            title={hidden ? '显示该组件' : '隐藏该组件'}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleComponentVisibility(spec.id, hidden);
                            }}
                            className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                          >
                            {hidden ? (
                              <EyeOff size={13} aria-hidden="true" />
                            ) : (
                              <Eye size={13} aria-hidden="true" />
                            )}
                          </button>
                        );
                      }
                    : undefined
                }
              />
            )}
            {frontMatterPageKey && widgets.length > 0 && (
              <Tree
                items={widgetTreeItems}
                onItemsChange={(next) => {
                  if (!onUpdateFrontMatterWidgets) return;
                  const reordered = reorderCanvasWidgetsByTreeItems(widgets, next);
                  if (!reordered) return;
                  onUpdateFrontMatterWidgets(frontMatterPageKey, reordered);
                }}
                activeId={activeFrontMatterWidgetId}
                draggable={canWrite}
                canHaveChildren={() => false}
                validateParent={(_, parentId) => parentId === null}
                onSelect={(item: FlattenedItem) => {
                  const id = String(item.id);
                  if (activeFrontMatterWidgetId === id) {
                    onClearComponentSelection?.();
                  } else {
                    onSelectComponent(`widget:${id}`);
                  }
                }}
                getRowTestId={(item) => `book-frontmatter-widget-row-${item.id}`}
                renderIcon={(item) => {
                  const widget = widgetById.get(String(item.id));
                  if (!widget) return null;
                  return renderWidgetIcon(
                    widget,
                    activeFrontMatterWidgetId === widget.id,
                  );
                }}
                onRename={(id, nextName) => {
                  const trimmed = nextName.trim();
                  if (!trimmed || !onUpdateFrontMatterWidgets) return;
                  onUpdateFrontMatterWidgets(
                    frontMatterPageKey,
                    widgets.map((w) =>
                      w.id === id ? { ...w, title: trimmed } : w,
                    ),
                  );
                }}
                renderTrailing={(item) => {
                  const widget = widgetById.get(String(item.id));
                  if (!widget?.hidden) return null;
                  return (
                    <EyeOff
                      size={13}
                      aria-label="已隐藏"
                      className="shrink-0 text-muted-foreground/70"
                    />
                  );
                }}
                hideTrailingOnHover={canWrite}
                renderActions={
                  canWrite && onUpdateFrontMatterWidgets
                    ? (item, helpers) => {
                        const widget = widgetById.get(String(item.id));
                        if (!widget) return null;
                        return (
                          <>
                            <button
                              type="button"
                              aria-label={widget.hidden ? '显示组件' : '隐藏组件'}
                              title={widget.hidden ? '显示组件' : '隐藏组件'}
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateFrontMatterWidgets(
                                  frontMatterPageKey,
                                  widgets.map((w) =>
                                    w.id === widget.id
                                      ? { ...w, hidden: !w.hidden }
                                      : w,
                                  ),
                                );
                              }}
                              className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                            >
                              {widget.hidden ? (
                                <EyeOff size={13} aria-hidden="true" />
                              ) : (
                                <Eye size={13} aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label="删除组件"
                              title="删除组件"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateFrontMatterWidgets(
                                  frontMatterPageKey,
                                  widgets.filter((w) => w.id !== widget.id),
                                );
                                if (activeFrontMatterWidgetId === widget.id) {
                                  onClearComponentSelection?.();
                                }
                              }}
                              className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  aria-label="更多操作"
                                  title="更多操作"
                                  className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                                >
                                  <MoreHorizontal size={14} aria-hidden="true" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="w-40">
                                {helpers?.startEditing && (
                                  <DropdownMenuItem
                                    onClick={helpers.startEditing}
                                    className="cursor-pointer gap-2 text-[13px]"
                                  >
                                    <Pencil size={14} className="text-muted-foreground" />
                                    <span>重命名</span>
                                  </DropdownMenuItem>
                                )}
                                {!isLegacyBookWidgetType(widget.type) && (
                                  <DropdownMenuItem
                                    onClick={() => setCopiedWidget(widget)}
                                    className="cursor-pointer gap-2 text-[13px]"
                                  >
                                    <Copy size={14} className="text-muted-foreground" />
                                    <span>复制组件</span>
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem
                                  variant="destructive"
                                  onClick={() => {
                                    onUpdateFrontMatterWidgets(
                                      frontMatterPageKey,
                                      widgets.filter((w) => w.id !== widget.id),
                                    );
                                    if (activeFrontMatterWidgetId === widget.id) {
                                      onClearComponentSelection?.();
                                    }
                                  }}
                                  className="cursor-pointer gap-2 text-[13px]"
                                >
                                  <Trash2 size={14} />
                                  <span>删除组件</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </>
                        );
                      }
                    : undefined
                }
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
