import React from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import type { BookCatalogCommand } from '../domain/bookCatalog';
import {
  cloneBookWidgetInstance,
  getBookWidgetDefinition,
} from '../domain/bookWidgetRegistry';
import { useBookEditSession } from '../context/BookEditSessionContext';
import type { BookWidgetInstance, CatalogCanvasPageNode } from '../types';

interface SortableLayerRowProps {
  nodeId: string;
  widget: BookWidgetInstance;
  index: number;
  total: number;
  isSelected: boolean;
  onSelect: () => void;
  onCopy: () => void;
  onToggleHidden: () => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}

const SortableLayerRow: React.FC<SortableLayerRowProps> = ({
  widget,
  index,
  total,
  isSelected,
  onSelect,
  onCopy,
  onToggleHidden,
  onMove,
  onDelete,
}) => {
  const def = getBookWidgetDefinition(widget.type);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: widget.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`book-canvas-layer-item-${widget.id}`}
      className={`group/layer flex items-center gap-1 rounded px-1 py-0.5 text-[12px] transition-colors ${
        isSelected
          ? 'bg-primary/12 text-primary font-medium'
          : 'text-foreground/80 hover:bg-[var(--surface-hover)]'
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`拖拽排序组件「${widget.title || def.label}」`}
        title="拖拽调整组件顺序"
        className="yp-touch-target inline-flex h-5 w-4 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground/50 hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical size={11} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onSelect}
        className={`min-w-0 flex-1 truncate text-left cursor-pointer ${
          widget.hidden ? 'opacity-50 line-through' : ''
        }`}
      >
        {widget.title || def.label}
      </button>
      <div className="flex shrink-0 items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover/layer:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={onCopy}
          aria-label="复制组件"
          title="复制组件（可跨页粘贴）"
          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
        >
          <Copy size={11} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleHidden}
          aria-label={widget.hidden ? '显示组件' : '隐藏组件'}
          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
        >
          {widget.hidden ? <EyeOff size={11} /> : <Eye size={11} />}
        </button>
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          aria-label="组件上移"
          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30"
        >
          <ArrowUp size={11} />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => onMove(1)}
          aria-label="组件下移"
          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30"
        >
          <ArrowDown size={11} />
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label="删除组件"
          className="yp-touch-target inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 size={11} />
        </button>
      </div>
    </div>
  );
};

export interface BookCanvasPageLayersProps {
  node: CatalogCanvasPageNode;
  isFlatTree: boolean;
  selectedCanvasWidgetId?: string | null;
  onSelectCanvasWidget?: (nodeId: string, widgetId: string | null) => void;
  onRequestAddCanvasWidget?: (nodeId: string) => void;
  onRunCommand: (command: BookCatalogCommand) => void;
}

/**
 * 左侧目录树中激活组件页下方的组件大纲（Layers，ADR-0202 / ADR-0203）：
 * 支持 @dnd-kit/sortable 拖拽重排、跨页复制/粘贴组件、显隐切换与增删。
 */
export const BookCanvasPageLayers: React.FC<BookCanvasPageLayersProps> = ({
  node,
  isFlatTree,
  selectedCanvasWidgetId,
  onSelectCanvasWidget,
  onRequestAddCanvasWidget,
  onRunCommand,
}) => {
  const editSession = useBookEditSession();
  const copiedWidget = editSession?.copiedWidget ?? null;
  const setCopiedWidget = editSession?.setCopiedWidget;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const widgets = node.widgets ?? [];

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onRunCommand({
      type: 'reorder_canvas_widgets',
      nodeId: node.id,
      activeWidgetId: String(active.id),
      overWidgetId: String(over.id),
    });
  };

  const handlePasteWidget = () => {
    if (!copiedWidget) return;
    const cloned = cloneBookWidgetInstance(copiedWidget);
    onRunCommand({
      type: 'update_canvas_page',
      nodeId: node.id,
      updates: { widgets: [...widgets, cloned] },
    });
    onSelectCanvasWidget?.(node.id, cloned.id);
  };

  return (
    <div
      data-testid={`book-canvas-page-layers-${node.id}`}
      className={`mt-1 space-y-0.5 border-l border-border/60 pl-2 ${
        isFlatTree ? 'ml-4' : 'ml-6'
      }`}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={widgets.map((w) => w.id)}
          strategy={verticalListSortingStrategy}
        >
          {widgets.map((widget, wIdx) => (
            <SortableLayerRow
              key={widget.id}
              nodeId={node.id}
              widget={widget}
              index={wIdx}
              total={widgets.length}
              isSelected={selectedCanvasWidgetId === widget.id}
              onSelect={() => onSelectCanvasWidget?.(node.id, widget.id)}
              onCopy={() => setCopiedWidget?.(widget)}
              onToggleHidden={() =>
                onRunCommand({
                  type: 'update_canvas_page',
                  nodeId: node.id,
                  updates: {
                    widgets: widgets.map((w) =>
                      w.id === widget.id ? { ...w, hidden: !w.hidden } : w,
                    ),
                  },
                })
              }
              onMove={(dir) => {
                const targetIdx = wIdx + dir;
                if (targetIdx < 0 || targetIdx >= widgets.length) return;
                const next = [...widgets];
                const [moved] = next.splice(wIdx, 1);
                if (!moved) return;
                next.splice(targetIdx, 0, moved);
                onRunCommand({
                  type: 'update_canvas_page',
                  nodeId: node.id,
                  updates: { widgets: next },
                });
              }}
              onDelete={() =>
                onRunCommand({
                  type: 'update_canvas_page',
                  nodeId: node.id,
                  updates: {
                    widgets: widgets.filter((w) => w.id !== widget.id),
                  },
                })
              }
            />
          ))}
        </SortableContext>
      </DndContext>

      <div className="flex flex-wrap items-center gap-1 pt-0.5">
        {onRequestAddCanvasWidget && (
          <button
            type="button"
            data-testid={`book-canvas-layer-add-btn-${node.id}`}
            onClick={() => onRequestAddCanvasWidget(node.id)}
            className="yp-touch-target inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 text-[12px] text-primary hover:bg-primary/8 transition-colors"
          >
            <Plus size={12} aria-hidden="true" />
            <span>添加组件</span>
          </button>
        )}
        {copiedWidget && (
          <button
            type="button"
            data-testid={`book-canvas-layer-paste-btn-${node.id}`}
            onClick={handlePasteWidget}
            title={`粘贴「${copiedWidget.title || getBookWidgetDefinition(copiedWidget.type).label}」`}
            className="yp-touch-target inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 text-[12px] text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors"
          >
            <ClipboardPaste size={12} aria-hidden="true" />
            <span>粘贴组件</span>
          </button>
        )}
        <button
          type="button"
          data-testid={`book-canvas-page-duplicate-btn-${node.id}`}
          onClick={() =>
            onRunCommand({
              type: 'duplicate_canvas_page',
              nodeId: node.id,
            })
          }
          title="复制整页组件页为副本"
          className="yp-touch-target inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 text-[12px] text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors"
        >
          <Copy size={12} aria-hidden="true" />
          <span>复制此页</span>
        </button>
      </div>
    </div>
  );
};
