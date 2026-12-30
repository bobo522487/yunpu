import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  DragOverlay,
  type DragMoveEvent,
  type DragEndEvent,
  type DragOverEvent,
  MeasuringStrategy,
  type DropAnimation,
  type Modifier,
  type Announcements,
  type ScreenReaderInstructions,
  defaultDropAnimationSideEffects,
  type UniqueIdentifier
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';

import {
  flattenTree,
  getProjection,
  getChildCount,
  removeChildrenOf,
  removeItem,
  reorderTreeItem,
  setProperty,
  isDescendant,
  moveItemIntoFolder,
  shouldDropIntoFolder,
} from './utilities';
import { type FlattenedItem, type SensorContext, type TreeItem as TreeItemType } from './types';
import { applyTreeCollapse } from './treeCollapse';
import { StaticTree } from './StaticTree';
import { SortableTreeItem } from './components/SortableTreeItem';
import { TreeItem, type TreeExtraMenuItem, type TreeMenuRenderHelpers } from './components/TreeItem';

const indentationWidth = 24;

const dropAnimationConfig: DropAnimation = {
  duration: 200,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: '0.5',
      },
    },
  }),
};

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

function usePrefersReducedMotion() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(reducedMotionQuery).matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia(reducedMotionQuery);
    const update = () => setPrefersReducedMotion(mediaQuery.matches);
    update();
    mediaQuery.addEventListener?.('change', update);
    return () => mediaQuery.removeEventListener?.('change', update);
  }, []);

  return prefersReducedMotion;
}

function getTitleFromDragData(data: unknown) {
  const title = (data as { title?: unknown } | null)?.title;
  return typeof title === 'string' && title ? title : null;
}

function getNodeTitle(
  data: unknown,
  id: UniqueIdentifier,
  flattenedItems: FlattenedItem[]
) {
  return (
    getTitleFromDragData(data) ??
    flattenedItems.find((item) => item.id === id)?.data?.name ??
    String(id)
  );
}

interface TreeProps {
  items: TreeItemType[];
  onItemsChange: (items: TreeItemType[]) => void;
  renderIcon?: (item: FlattenedItem) => React.ReactNode;
  renderTrailing?: (item: FlattenedItem) => React.ReactNode;
  hideTrailingOnHover?: boolean;
  renderAfterRow?: (item: FlattenedItem) => React.ReactNode;
  getRowTestId?: (item: FlattenedItem) => string | undefined;
  allowFolderActive?: boolean;
  canDragItem?: (item: FlattenedItem) => boolean;
  renderActions?: (item: FlattenedItem, helpers?: TreeMenuRenderHelpers) => React.ReactNode;
  renderMenuContent?: (item: FlattenedItem, helpers: TreeMenuRenderHelpers) => React.ReactNode;
  alwaysShowActions?: boolean;
  getExtraMenuItems?: (item: FlattenedItem) => TreeExtraMenuItem[];
  activeId?: string | null;
  /** 父组件拥有折叠态时传入；提供后折叠不再走 onItemsChange */
  onCollapse?: (id: string) => void;
  onSelect?: (item: FlattenedItem) => void;
  onEdit?: (id: string) => void;
  editLabel?: string;
  canEdit?: (item: FlattenedItem) => boolean;
  onRename?: (id: string, name: string) => void;
  onRemove?: (id: string) => void;
  onAdd?: (id: string) => void;
  canAdd?: (item: FlattenedItem) => boolean;
  onDuplicate?: (id: string) => void;
  collapsible?: boolean;
  removable?: boolean;
  indicator?: boolean;
  canHaveChildren?: (item: FlattenedItem) => boolean;
  validateParent?: (item: FlattenedItem, parentId: UniqueIdentifier | null) => boolean;
  hideCollapseButton?: boolean;
  draggable?: boolean;
}

export function Tree(props: TreeProps) {
  if (props.draggable === false) {
    return <StaticTree {...props} />;
  }
  return <DraggableTree {...props} />;
}

function DraggableTree({
  items: initialItems,
  onItemsChange,
  renderIcon,
  renderTrailing,
  hideTrailingOnHover,
  renderAfterRow,
  getRowTestId,
  allowFolderActive,
  canDragItem,
  renderActions,
  renderMenuContent,
  alwaysShowActions,
  getExtraMenuItems,
  activeId: selectedId,
  onCollapse,
  onSelect,
  onEdit,
  editLabel,
  canEdit,
  onRename,
  onRemove,
  onAdd,
  canAdd,
  onDuplicate,
  collapsible,
  removable,
  indicator = true,
  canHaveChildren,
  validateParent,
  hideCollapseButton,
  draggable = true,
}: TreeProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [offsetLeft, setOffsetLeft] = useState(0);
  const [dropIntoFolderId, setDropIntoFolderId] = useState<string | null>(null);
  const prefersReducedMotion = usePrefersReducedMotion();

  const flattenedItems = useMemo(() => {
    const flattenedTree = flattenTree(initialItems);
    return activeId != null
      ? removeChildrenOf(flattenedTree, [activeId])
      : flattenedTree;
  }, [activeId, initialItems]);

  const activeItem = activeId
    ? flattenedItems.find(({ id }) => id === activeId)
    : null;

  const sensorContext: SensorContext = useRef({
    items: flattenedItems,
    offset: offsetLeft,
  });
  
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: {
        distance: 3, // Start dragging after moving 3px
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250, // Hold for 250ms to pick up
        tolerance: 3, // Tolerance of movement during hold
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    sensorContext.current = {
      items: flattenedItems,
      offset: offsetLeft,
    };
  }, [flattenedItems, offsetLeft]);

  const handleDragStart = ({ active }: DragStartEvent) => {
    setActiveId(active.id as string);
    setOverId(active.id as string);
    document.body.style.cursor = 'grabbing';
  };

  const computeDropIntoFolder = (
    active: DragMoveEvent['active'],
    over: DragMoveEvent['over'],
  ): string | null => {
    if (!over || over.id === active.id) return null;
    const dragged = flattenedItems.find((item) => item.id === active.id);
    const target = flattenedItems.find((item) => item.id === over.id);
    if (!dragged || !target) return null;

    const targetAcceptsChildren = canHaveChildren
      ? canHaveChildren(target)
      : target.type === 'folder';
    if (!targetAcceptsChildren) return null;
    if (isDescendant(initialItems, active.id, over.id)) return null;
    if (validateParent && !validateParent(dragged, over.id)) return null;

    const translated = active.rect.current.translated;
    if (!translated || !over.rect) return null;
    const pointerY = translated.top + translated.height / 2;
    const isMiddle = shouldDropIntoFolder({
      pointerY,
      overRectTop: over.rect.top,
      overRectHeight: over.rect.height,
    });
    return isMiddle ? String(over.id) : null;
  };

  const handleDragMove = ({ active, over, delta }: DragMoveEvent) => {
    setOffsetLeft(delta.x);
    setDropIntoFolderId(computeDropIntoFolder(active, over));
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    setOverId(over ? (over.id as string) : null);
    setDropIntoFolderId(computeDropIntoFolder(active, over));
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const targetFolderId = dropIntoFolderId;
    resetState();

    if (targetFolderId && active.id !== targetFolderId) {
      const newItems = moveItemIntoFolder(initialItems, active.id, targetFolderId);
      if (newItems !== initialItems) {
        onItemsChange(newItems);
      }
      return;
    }

    if (projected && over) {
      const newItems = reorderTreeItem(
        initialItems,
        active.id,
        over.id,
        projected,
      );
      if (newItems !== initialItems) {
        onItemsChange(newItems);
      }
    }
  };

  const handleDragCancel = () => {
    resetState();
  };

  const resetState = () => {
    setOverId(null);
    setActiveId(null);
    setOffsetLeft(0);
    setDropIntoFolderId(null);
    document.body.style.cursor = '';
  };

  const handleCollapse = (id: string) => {
    applyTreeCollapse(id, {
      collapsible,
      onCollapse,
      items: initialItems,
      onItemsChange,
    });
  };

  const handleRemoveItem = (id: string) => {
    if(onRemove) {
        onRemove(id);
    } else if (removable) {
        const newItems = removeItem(initialItems, id);
        onItemsChange(newItems);
    }
  };

  const handleRenameItem = (id: string, name: string) => {
      if(onRename) {
          onRename(id, name);
      } else {
          const newItems = setProperty(initialItems, id, 'data', (data) => ({...data, name}));
          onItemsChange(newItems);
      }
  };

  const projected =
    activeId && overId && activeId !== overId
      ? getProjection(
          flattenedItems,
          activeId,
          overId,
          offsetLeft,
          indentationWidth,
          canHaveChildren,
          validateParent
        )
      : null;

  const sortedIds = useMemo(
    () => flattenedItems.map(({ id }) => id),
    [flattenedItems]
  );

  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart({ active }) {
        const title = getNodeTitle(
          active.data.current,
          active.id,
          flattenedItems
        );
        return `已拿起「${title}」，使用方向键移动，空格键放下，Esc 键取消。`;
      },
      onDragOver({ active, over }) {
        const title = getNodeTitle(
          active.data.current,
          active.id,
          flattenedItems
        );
        if (!over) {
          return `「${title}」已移出可放置区域。`;
        }
        const overTitle = getNodeTitle(
          over.data.current,
          over.id,
          flattenedItems
        );
        return `「${title}」已移动到「${overTitle}」附近。`;
      },
      onDragEnd({ active, over }) {
        const title = getNodeTitle(
          active.data.current,
          active.id,
          flattenedItems
        );
        if (!over) {
          return `「${title}」未移动，已放回原位。`;
        }
        const overTitle = getNodeTitle(
          over.data.current,
          over.id,
          flattenedItems
        );
        return `已将「${title}」移动到「${overTitle}」位置。`;
      },
      onDragCancel({ active, over: _over }) {
        const title = getNodeTitle(
          active.data.current,
          active.id,
          flattenedItems
        );
        return `已取消移动「${title}」。`;
      },
    }),
    [flattenedItems]
  );

  const screenReaderInstructions = useMemo<ScreenReaderInstructions>(
    () => ({
      draggable:
        '按空格键拾取节点，使用上下方向键调整位置，再按空格键放下；按 Esc 键取消。',
    }),
    []
  );

  const adjustTranslate: Modifier = ({ transform }) => {
    return {
      ...transform,
      y: transform.y - 10,
    };
  };

  return (
    <DndContext
      sensors={sensors}
      accessibility={{ announcements, screenReaderInstructions }}
      collisionDetection={closestCenter}
      measuring={{
        droppable: {
          strategy: MeasuringStrategy.Always,
        },
      }}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <SortableContext items={sortedIds} strategy={verticalListSortingStrategy}>
        <ul className="p-0 m-0" role="tree" aria-label="可排序节点树">
          {flattenedItems.map((item) => {
            // Only show add button if allowed to have children, or if no constraint is provided
            const showAdd = onAdd && (canAdd ? canAdd(item) : (!canHaveChildren || canHaveChildren(item)));
            const showEdit = onEdit && (!canEdit || canEdit(item));

            return (
              <SortableTreeItem
                key={item.id}
                id={item.id as string}
                item={item}
                depth={item.id === activeId && projected ? projected.depth : item.depth}
                level={item.depth + 1}
                indentationWidth={indentationWidth}
                indicator={indicator}
                collapsed={Boolean(item.collapsed)}
                canCollapse={Boolean(
                  collapsible &&
                    (canHaveChildren ? canHaveChildren(item) : item.children.length > 0),
                )}
                isDropTarget={item.id === dropIntoFolderId}
                suppressGhostLine={Boolean(dropIntoFolderId)}
                onCollapse={handleCollapse}
                onEdit={showEdit ? onEdit : undefined}
                editLabel={editLabel}
                onRemove={removable || onRemove ? handleRemoveItem : undefined}
                onRename={onRename ? handleRenameItem : undefined}
                onAdd={showAdd ? onAdd : undefined}
                onDuplicate={onDuplicate}
                renderIcon={renderIcon}
                renderTrailing={renderTrailing}
                hideTrailingOnHover={hideTrailingOnHover}
                renderAfterRow={renderAfterRow}
                rowTestId={getRowTestId ? getRowTestId(item) : undefined}
                allowFolderActive={allowFolderActive}
                renderActions={renderActions}
                renderMenuContent={renderMenuContent}
                alwaysShowActions={alwaysShowActions}
                extraMenuItems={getExtraMenuItems ? getExtraMenuItems(item) : undefined}
                onClick={onSelect}
                activeId={selectedId}
                hideCollapseButton={hideCollapseButton}
                draggable={canDragItem ? Boolean(draggable && canDragItem(item)) : draggable}
              />
            );
          })}
        </ul>
      </SortableContext>

      {!prefersReducedMotion &&
        typeof document !== 'undefined' &&
        createPortal(
          <DragOverlay
            className="tree-drag-overlay motion-reduce:hidden"
            dropAnimation={dropAnimationConfig}
            modifiers={indicator ? [adjustTranslate] : undefined}
          >
            {activeId && activeItem ? (
              <TreeItem
                item={activeItem}
                depth={activeItem.depth}
                level={activeItem.depth + 1}
                clone
                childCount={getChildCount(initialItems, activeId)}
                indentationWidth={indentationWidth}
                renderIcon={renderIcon}
                hideCollapseButton={hideCollapseButton}
              />
            ) : null}
          </DragOverlay>,
          document.body
        )}
    </DndContext>
  );
}