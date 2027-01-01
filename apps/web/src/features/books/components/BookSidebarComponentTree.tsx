import React, { useMemo, useRef } from 'react';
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
  getBookWidgetDefinition,
  isLegacyBookWidgetType,
} from '../domain/bookWidgetRegistry';
import type { BookWorkspaceTarget } from '../domain/bookWorkspaceSelection';
import {
  parseSelectedCanvasItem,
  preparePastedWidgetForHost,
  removeWidgetFromList,
  renameWidgetInList,
  toggleWidgetHiddenInList,
  toWidgetSelectionKey,
  type PageWidgetHost,
} from '../domain/pageWidgetHost';
import { useBookEditSession } from '../context/BookEditSessionContext';
import type {
  BookLayoutConfig,
  BookWidgetInstance,
  CatalogCanvasPageNode,
  FrontMatterBgPageKey,
} from '../types';

export interface BookSidebarComponentTreeProps {
  target: BookWorkspaceTarget;
  /** 统一标准组件宿主接缝（ADR-0227），优先于下方分拆兼容参数 */
  widgetHost?: PageWidgetHost | null;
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
 * 左侧谱书侧边栏下半区「组件目录树」（ADR-0210 / ADR-0227）：
 * - 与上方页面树共用同一套 `components/common/Tree`（`Tree` / `StaticTree`）原语（28px 行高、13px 字号、无边框卡片）；
 * - 通过 `PageWidgetHost` 统一装帧页与自由组件页的标准组件树，消除双份 `<Tree>` 重复实现。
 */

const ComponentRowMoreMenu: React.FC<{
  onRename?: () => void;
  onCopy?: () => void;
  onDelete: () => void;
}> = ({ onRename, onCopy, onDelete }) => {
  const pendingRenameRef = useRef(false);
  return (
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
      <DropdownMenuContent
        align="start"
        className="w-40"
        onCloseAutoFocus={(e) => {
          if (pendingRenameRef.current) {
            e.preventDefault();
            pendingRenameRef.current = false;
            onRename?.();
          }
        }}
      >
        {onRename && (
          <DropdownMenuItem
            onSelect={() => {
              pendingRenameRef.current = true;
            }}
            className="cursor-pointer gap-2 text-[13px]"
          >
            <Pencil size={14} className="text-muted-foreground" />
            <span>重命名</span>
          </DropdownMenuItem>
        )}
        {onCopy && (
          <DropdownMenuItem
            onSelect={onCopy}
            className="cursor-pointer gap-2 text-[13px]"
          >
            <Copy size={14} className="text-muted-foreground" />
            <span>复制组件</span>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          variant="destructive"
          onSelect={onDelete}
          className="cursor-pointer gap-2 text-[13px]"
        >
          <Trash2 size={14} />
          <span>删除组件</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export const BookSidebarComponentTree: React.FC<BookSidebarComponentTreeProps> = ({
  target,
  widgetHost,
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
  const editSession = useBookEditSession();
  const copiedWidget = editSession?.copiedWidget ?? null;
  const setCopiedWidget = editSession?.setCopiedWidget;

  const resolvedHost = useMemo<PageWidgetHost | null>(() => {
    if (widgetHost !== undefined) return widgetHost;
    if (target.kind === 'canvas_page' && canvasPageNode) {
      return {
        kind: 'canvas_page',
        hostKey: canvasPageNode.id,
        canvasNodeId: canvasPageNode.id,
        widgets: canvasPageNode.widgets ?? [],
        rowTestIdPrefix: 'book-canvas-layer-item',
        selectedWidgetId: selectedCanvasWidgetId,
        updateWidgets: (nextWidgets) => {
          onDispatchCatalogCommand?.({
            type: 'update_canvas_page',
            nodeId: canvasPageNode.id,
            updates: { widgets: nextWidgets },
          });
        },
        selectWidget: (widgetId) => {
          onSelectCanvasWidget?.(canvasPageNode.id, widgetId);
        },
        requestAddWidget: onRequestAddCanvasWidget
          ? () => onRequestAddCanvasWidget(canvasPageNode.id)
          : undefined,
      };
    }
    if (target.kind === 'front_matter') {
      const pageKey = target.pageKey;
      const parsed = parseSelectedCanvasItem(selectedComponentId);
      return {
        kind: 'front_matter',
        hostKey: pageKey,
        frontMatterPageKey: pageKey,
        widgets: frontMatterWidgets,
        rowTestIdPrefix: 'book-frontmatter-widget-row',
        selectedWidgetId: parsed?.kind === 'widget' ? parsed.widgetId : null,
        updateWidgets: (nextWidgets) => {
          onUpdateFrontMatterWidgets?.(pageKey, nextWidgets);
        },
        selectWidget: (widgetId) => {
          if (widgetId) {
            onSelectComponent(toWidgetSelectionKey(widgetId));
          } else {
            onClearComponentSelection?.();
          }
        },
        requestAddWidget: onRequestAddFrontMatterWidget
          ? () => onRequestAddFrontMatterWidget(pageKey)
          : undefined,
      };
    }
    return null;
  }, [
    canvasPageNode,
    frontMatterWidgets,
    onClearComponentSelection,
    onDispatchCatalogCommand,
    onRequestAddCanvasWidget,
    onRequestAddFrontMatterWidget,
    onSelectCanvasWidget,
    onSelectComponent,
    onUpdateFrontMatterWidgets,
    selectedCanvasWidgetId,
    selectedComponentId,
    target,
    widgetHost,
  ]);

  const isCanvasPage = resolvedHost?.kind === 'canvas_page';
  const specs = useMemo<readonly CanvasComponentSpec[]>(
    () =>
      isCanvasPage
        ? []
        : (frontMatterSpecs ?? resolveClickableCanvasSpecsForTarget(target)),
    [frontMatterSpecs, isCanvasPage, target],
  );
  const widgets = resolvedHost?.widgets ?? [];
  const activeWidgetId = resolvedHost?.selectedWidgetId ?? null;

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

  const canAddWidgetHere = canWrite && Boolean(resolvedHost?.requestAddWidget);

  const handleRequestAddWidget = () => {
    resolvedHost?.requestAddWidget?.();
  };

  const handlePasteWidget = () => {
    if (!copiedWidget || !resolvedHost) return;
    const nextWidget = preparePastedWidgetForHost(copiedWidget, resolvedHost.kind);
    resolvedHost.updateWidgets([...resolvedHost.widgets, nextWidget]);
    resolvedHost.selectWidget(nextWidget.id);
  };

  const renderStandardWidgetTree = () => {
    if (!resolvedHost || widgets.length === 0) return null;
    const deleteWidget = (widgetId: string) => {
      resolvedHost.updateWidgets(removeWidgetFromList(widgets, widgetId));
      if (activeWidgetId === widgetId) {
        resolvedHost.selectWidget(null);
      }
    };
    return (
      <Tree
        items={widgetTreeItems}
        onItemsChange={(next) => {
          const reordered = reorderCanvasWidgetsByTreeItems(widgets, next);
          if (!reordered) return;
          resolvedHost.updateWidgets(reordered);
        }}
        activeId={activeWidgetId}
        draggable={canWrite}
        canHaveChildren={() => false}
        validateParent={(_, parentId) => parentId === null}
        onSelect={(item: FlattenedItem) => {
          const id = String(item.id);
          resolvedHost.selectWidget(activeWidgetId === id ? null : id);
        }}
        getRowTestId={(item) => `${resolvedHost.rowTestIdPrefix}-${item.id}`}
        renderIcon={(item) => {
          const widget = widgetById.get(String(item.id));
          if (!widget) return null;
          return renderWidgetIcon(widget, activeWidgetId === widget.id);
        }}
        onRename={(id, nextName) => {
          const renamed = renameWidgetInList(widgets, String(id), nextName);
          if (!renamed) return;
          resolvedHost.updateWidgets(renamed);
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
                        resolvedHost.updateWidgets(
                          toggleWidgetHiddenInList(widgets, widget.id),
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
                        deleteWidget(widget.id);
                      }}
                      className="yp-touch-target inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                    <ComponentRowMoreMenu
                      onRename={helpers?.startEditing}
                      onCopy={
                        !isLegacyBookWidgetType(widget.type)
                          ? () => setCopiedWidget?.(widget)
                          : undefined
                      }
                      onDelete={() => deleteWidget(widget.id)}
                    />
                  </>
                );
              }
            : undefined
        }
      />
    );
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
        {specs.length === 0 && widgets.length === 0 ? (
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
            {renderStandardWidgetTree()}
          </div>
        )}
      </div>
    </div>
  );
};
