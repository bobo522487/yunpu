import { arrayMove } from '@dnd-kit/sortable';
import { type FlattenedItem, type TreeItem } from './types';
import { type UniqueIdentifier } from '@dnd-kit/core';

export const iOS = /iPad|iPhone|iPod/.test(navigator.platform);

function getDragDepth(offset: number, indentationWidth: number) {
  return Math.round(offset / indentationWidth);
}

export function getProjection(
  items: FlattenedItem[],
  activeId: UniqueIdentifier,
  overId: UniqueIdentifier,
  dragOffset: number,
  indentationWidth: number,
  canHaveChildren?: (item: FlattenedItem) => boolean,
  validateParent?: (item: FlattenedItem, parentId: UniqueIdentifier | null) => boolean
) {
  const overItemIndex = items.findIndex(({ id }) => id === overId);
  const activeItemIndex = items.findIndex(({ id }) => id === activeId);
  const activeItem = items[activeItemIndex];
  const newItems = arrayMove(items, activeItemIndex, overItemIndex);
  const previousItem = newItems[overItemIndex - 1];
  const nextItem = newItems[overItemIndex + 1];
  const dragDepth = getDragDepth(dragOffset, indentationWidth);
  const projectedDepth = activeItem.depth + dragDepth;
  const maxDepth = previousItem ? previousItem.depth + 1 : 0;
  const minDepth = nextItem ? nextItem.depth : 0;
  let depth = projectedDepth;

  if (projectedDepth >= maxDepth) {
    depth = maxDepth;
  } else if (projectedDepth < minDepth) {
    depth = minDepth;
  }

  // Constraint: Check if previous item can have children
  if (previousItem && depth > previousItem.depth) {
    if (canHaveChildren && !canHaveChildren(previousItem)) {
        // If the previous item cannot have children, force depth to match previous item (sibling)
        depth = previousItem.depth;
    }
  }

  let parentId = getParentId();

  // Constraint: Validate Parent (Strict Hierarchy)
  if (validateParent) {
      if (!validateParent(activeItem, parentId)) {
          // If the projected parent is invalid, snap back to original hierarchy level
          depth = activeItem.depth;
          parentId = activeItem.parentId;
      }
  }

  return { depth, maxDepth, minDepth, parentId };

  function getParentId() {
    if (depth === 0 || !previousItem) {
      return null;
    }

    if (depth === previousItem.depth) {
      return previousItem.parentId;
    }

    if (depth > previousItem.depth) {
      return previousItem.id;
    }

    const newParent = newItems
      .slice(0, overItemIndex)
      .reverse()
      .find((item) => item.depth === depth)?.parentId;

    return newParent ?? null;
  }
}

export function flatten(
  items: TreeItem[],
  parentId: UniqueIdentifier | null = null,
  depth = 0
): FlattenedItem[] {
  return items.reduce<FlattenedItem[]>((acc, item, index) => {
    return [
      ...acc,
      { ...item, parentId, depth, index },
      ...(item.children && !item.collapsed
        ? flatten(item.children, item.id, depth + 1)
        : []),
    ];
  }, []);
}

export function flattenTree(items: TreeItem[]): FlattenedItem[] {
  return flatten(items);
}

export function buildTree(flattenedItems: FlattenedItem[]): TreeItem[] {
  const root: TreeItem = { id: 'root', children: [] };
  const nodes: Record<string, TreeItem> = { [root.id]: root };
  const items = flattenedItems.map((item) => ({ ...item, children: [] }));

  for (const item of items) {
    const { id, children, collapsed, ...rest } = item;
    const parentId = item.parentId ?? 'root';
    const parent = nodes[parentId] ?? nodes['root'];

    nodes[id] = { id, children, collapsed, ...rest };
    parent.children.push(nodes[id]);
  }

  return root.children;
}

export function findItem(items: TreeItem[], itemId: UniqueIdentifier) {
  return items.find(({ id }) => id === itemId);
}

export function findItemDeep(
  items: TreeItem[],
  itemId: UniqueIdentifier
): TreeItem | undefined {
  for (const item of items) {
    const { id, children } = item;

    if (id === itemId) {
      return item;
    }

    if (children.length) {
      const child = findItemDeep(children, itemId);

      if (child) {
        return child;
      }
    }
  }

  return undefined;
}

export function removeItem(items: TreeItem[], id: UniqueIdentifier): TreeItem[] {
  return items.flatMap((item) => {
    if (item.id === id) return [];
    if (!item.children.length) return [item];
    return [{ ...item, children: removeItem(item.children, id) }];
  });
}

export function setProperty<T extends keyof TreeItem>(
  items: TreeItem[],
  id: UniqueIdentifier,
  property: T,
  setter: (value: TreeItem[T]) => TreeItem[T],
): TreeItem[] {
  return items.map((item) => {
    if (item.id === id) {
      return { ...item, [property]: setter(item[property]) };
    }
    if (!item.children.length) return item;
    return { ...item, children: setProperty(item.children, id, property, setter) };
  });
}

export function getChildCount(items: TreeItem[], id: UniqueIdentifier) {
  const item = findItemDeep(items, id);

  return item ? countChildren(item.children) : 0;
}

function countChildren(items: TreeItem[]): number {
  return items.reduce((acc, item) => {
    if (item.children.length) {
      return acc + 1 + countChildren(item.children);
    }
    return acc + 1;
  }, 0);
}
/**
 * Returns true when the dragged item's vertical center lies within the middle
 * zone of a folder row (default 20%–80%, i.e. middle 60%), indicating an
 * intentional "drop into folder" rather than top/bottom edge reordering.
 */
export function shouldDropIntoFolder(params: {
  pointerY: number;
  overRectTop: number;
  overRectHeight: number;
  edgeRatio?: number;
}): boolean {
  const { pointerY, overRectTop, overRectHeight, edgeRatio = 0.2 } = params;
  if (!Number.isFinite(pointerY) || !Number.isFinite(overRectHeight) || overRectHeight <= 0) {
    return false;
  }
  const topBound = overRectTop + overRectHeight * edgeRatio;
  const bottomBound = overRectTop + overRectHeight * (1 - edgeRatio);
  return pointerY >= topBound && pointerY <= bottomBound;
}

/**
 * Checks whether `candidateDescendantId` lives inside `ancestorId`'s subtree.
 */
export function isDescendant(
  items: TreeItem[],
  ancestorId: UniqueIdentifier,
  candidateDescendantId: UniqueIdentifier,
): boolean {
  const ancestor = findItemDeep(items, ancestorId);
  if (!ancestor || !ancestor.children.length) return false;
  return Boolean(findItemDeep(ancestor.children, candidateDescendantId));
}

function cloneTree(items: TreeItem[]): TreeItem[] {
  return items.map((item) => ({
    ...item,
    children: item.children ? cloneTree(item.children) : [],
  }));
}

function detachItem(
  items: TreeItem[],
  targetId: UniqueIdentifier,
): { nextItems: TreeItem[]; detached: TreeItem | null } {
  let detached: TreeItem | null = null;
  const nextItems: TreeItem[] = [];

  for (const item of items) {
    if (item.id === targetId) {
      detached = item;
      continue;
    }
    if (item.children.length > 0) {
      const childResult = detachItem(item.children, targetId);
      if (childResult.detached) {
        detached = childResult.detached;
      }
      nextItems.push({ ...item, children: childResult.nextItems });
    } else {
      nextItems.push(item);
    }
  }

  return { nextItems, detached };
}

/**
 * Moves `activeId` directly into `folderId`'s children (preserving existing
 * children even when `folderId` was collapsed) and auto-expands `folderId`.
 */
export function moveItemIntoFolder(
  items: TreeItem[],
  activeId: UniqueIdentifier,
  folderId: UniqueIdentifier,
): TreeItem[] {
  if (activeId === folderId || isDescendant(items, activeId, folderId)) {
    return items;
  }

  const cloned = cloneTree(items);
  const { nextItems, detached } = detachItem(cloned, activeId);
  if (!detached) return items;

  const insertIntoTarget = (nodes: TreeItem[]): TreeItem[] =>
    nodes.map((node) => {
      if (node.id === folderId) {
        return {
          ...node,
          collapsed: false,
          children: [...node.children, detached],
        };
      }
      if (node.children.length > 0) {
        return { ...node, children: insertIntoTarget(node.children) };
      }
      return node;
    });

  return insertIntoTarget(nextItems);
}

/**
 * Excludes all descendants of the specified `ids` from a flattened tree list
 * (used while dragging an expanded folder so its subtree collapses into the
 * dragged unit instead of staying behind as separate rows).
 */
export function removeChildrenOf(
  items: FlattenedItem[],
  ids: UniqueIdentifier[],
): FlattenedItem[] {
  const excludeParentIds = [...ids];

  return items.filter((item) => {
    if (item.parentId && excludeParentIds.includes(item.parentId)) {
      if (item.children.length) {
        excludeParentIds.push(item.id);
      }
      return false;
    }

    return true;
  });
}

/**
 * Reorders `activeId` to `overId`'s position with the projected `{ depth, parentId }`
 * while preserving the complete subtree of both the dragged folder and any
 * collapsed folders.
 */
export function reorderTreeItem(
  items: TreeItem[],
  activeId: UniqueIdentifier,
  overId: UniqueIdentifier,
  projected: { depth: number; parentId: UniqueIdentifier | null },
): TreeItem[] {
  const visibleItems = removeChildrenOf(flattenTree(items), [activeId]);
  const activeIndex = visibleItems.findIndex(({ id }) => id === activeId);
  const overIndex = visibleItems.findIndex(({ id }) => id === overId);

  if (activeIndex === -1 || overIndex === -1) {
    return items;
  }

  const clonedVisible: FlattenedItem[] = visibleItems.map((item) => ({ ...item }));
  clonedVisible[activeIndex] = {
    ...clonedVisible[activeIndex],
    depth: projected.depth,
    parentId: projected.parentId,
  };

  const sortedVisible = arrayMove(clonedVisible, activeIndex, overIndex);

  const root: TreeItem = { id: 'root', children: [] };
  const nodes: Record<string, TreeItem> = { [root.id]: root };

  for (const item of sortedVisible) {
    const {
      id,
      collapsed,
      parentId: rawParentId,
      depth: _depth,
      index: _index,
      children: _children,
      ...rest
    } = item;
    const parentId = rawParentId ?? 'root';
    const parent = nodes[parentId] ?? nodes['root'];

    const shouldPreserveSubtree = id === activeId || Boolean(collapsed);
    const original = shouldPreserveSubtree ? findItemDeep(items, id) : undefined;
    const preservedChildren =
      original && original.children.length > 0 ? cloneTree(original.children) : [];

    nodes[id] = { id, children: preservedChildren, collapsed, ...rest };
    parent.children.push(nodes[id]);
  }

  return root.children;
}
