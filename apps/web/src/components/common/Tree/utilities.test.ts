import { describe, expect, test } from 'vitest';
import {
  flattenTree,
  isDescendant,
  moveItemIntoFolder,
  removeChildrenOf,
  removeItem,
  reorderTreeItem,
  setProperty,
  shouldDropIntoFolder,
} from './utilities';
import type { TreeItem } from './types';

describe('Tree immutable updates', () => {
  test('setProperty does not mutate the original tree', () => {
    const tree: TreeItem[] = [
      {
        id: 'folder-a',
        type: 'folder',
        collapsed: false,
        children: [{ id: 'art-1', type: 'article', children: [] }],
      },
    ];
    const snapshot = structuredClone(tree);

    const next = setProperty(tree, 'folder-a', 'collapsed', (value) => !value);

    expect(tree).toEqual(snapshot);
    expect(next).not.toBe(tree);
    expect(next[0]).not.toBe(tree[0]);
    expect(next[0]?.collapsed).toBe(true);
    // 未改动的子树可结构共享
    expect(next[0]?.children).toBe(tree[0]?.children);
  });

  test('removeItem does not mutate the original tree', () => {
    const tree: TreeItem[] = [
      {
        id: 'folder-a',
        type: 'folder',
        children: [
          { id: 'art-1', type: 'article', children: [] },
          { id: 'art-2', type: 'article', children: [] },
        ],
      },
    ];
    const snapshot = structuredClone(tree);

    const next = removeItem(tree, 'art-1');

    expect(tree).toEqual(snapshot);
    expect(next[0]?.children.map((c) => c.id)).toEqual(['art-2']);
    expect(tree[0]?.children.map((c) => c.id)).toEqual(['art-1', 'art-2']);
  });
});

describe('Tree folder drop-into utilities', () => {
  test('shouldDropIntoFolder matches middle 60% and excludes top/bottom 20% edges', () => {
    // Folder row from y=100 to y=140 (height=40) -> middle zone is [108, 132]
    expect(
      shouldDropIntoFolder({ pointerY: 105, overRectTop: 100, overRectHeight: 40 }),
    ).toBe(false);
    expect(
      shouldDropIntoFolder({ pointerY: 108, overRectTop: 100, overRectHeight: 40 }),
    ).toBe(true);
    expect(
      shouldDropIntoFolder({ pointerY: 120, overRectTop: 100, overRectHeight: 40 }),
    ).toBe(true);
    expect(
      shouldDropIntoFolder({ pointerY: 132, overRectTop: 100, overRectHeight: 40 }),
    ).toBe(true);
    expect(
      shouldDropIntoFolder({ pointerY: 136, overRectTop: 100, overRectHeight: 40 }),
    ).toBe(false);
  });

  test('moveItemIntoFolder moves item into empty or collapsed folder and auto-expands it', () => {
    const tree: TreeItem[] = [
      {
        id: 'folder-1',
        type: 'folder',
        collapsed: true,
        children: [{ id: 'doc-a', type: 'article', children: [] }],
      },
      { id: 'doc-b', type: 'article', children: [] },
    ];

    const next = moveItemIntoFolder(tree, 'doc-b', 'folder-1');
    expect(next).toHaveLength(1);
    expect(next[0].id).toBe('folder-1');
    expect(next[0].collapsed).toBe(false);
    expect(next[0].children.map((c) => c.id)).toEqual(['doc-a', 'doc-b']);
  });

  test('moveItemIntoFolder prevents dropping a folder into itself or its descendant', () => {
    const tree: TreeItem[] = [
      {
        id: 'folder-parent',
        type: 'folder',
        children: [{ id: 'folder-child', type: 'folder', children: [] }],
      },
    ];

    expect(isDescendant(tree, 'folder-parent', 'folder-child')).toBe(true);
    expect(moveItemIntoFolder(tree, 'folder-parent', 'folder-parent')).toBe(tree);
    expect(moveItemIntoFolder(tree, 'folder-parent', 'folder-child')).toBe(tree);
  });
});

describe('Tree folder subtree dragging (removeChildrenOf & reorderTreeItem)', () => {
  test('removeChildrenOf hides descendants of the actively dragged folder', () => {
    const tree: TreeItem[] = [
      {
        id: 'folder-1',
        type: 'folder',
        collapsed: false,
        children: [
          { id: 'doc-1', type: 'article', children: [] },
          { id: 'doc-2', type: 'article', children: [] },
        ],
      },
      {
        id: 'folder-2',
        type: 'folder',
        collapsed: false,
        children: [{ id: 'doc-3', type: 'article', children: [] }],
      },
    ];

    const visible = removeChildrenOf(flattenTree(tree), ['folder-1']);
    expect(visible.map((item) => item.id)).toEqual(['folder-1', 'folder-2', 'doc-3']);
  });

  test('reorderTreeItem moves an expanded folder together with all its children', () => {
    const tree: TreeItem[] = [
      {
        id: 'folder-1',
        type: 'folder',
        collapsed: false,
        children: [
          { id: 'doc-1', type: 'article', children: [] },
          { id: 'doc-2', type: 'article', children: [] },
        ],
      },
      {
        id: 'folder-2',
        type: 'folder',
        collapsed: false,
        children: [{ id: 'doc-3', type: 'article', children: [] }],
      },
    ];

    const next = reorderTreeItem(tree, 'folder-1', 'doc-3', {
      depth: 0,
      parentId: null,
    });

    expect(next.map((n) => n.id)).toEqual(['folder-2', 'folder-1']);
    expect(next[0].children.map((c) => c.id)).toEqual(['doc-3']);
    expect(next[1].children.map((c) => c.id)).toEqual(['doc-1', 'doc-2']);
  });

  test('reorderTreeItem preserves children of collapsed folders when reordering', () => {
    const tree: TreeItem[] = [
      {
        id: 'folder-1',
        type: 'folder',
        collapsed: true,
        children: [{ id: 'doc-1', type: 'article', children: [] }],
      },
      {
        id: 'folder-2',
        type: 'folder',
        collapsed: true,
        children: [{ id: 'doc-2', type: 'article', children: [] }],
      },
    ];

    const next = reorderTreeItem(tree, 'folder-1', 'folder-2', {
      depth: 0,
      parentId: null,
    });

    expect(next.map((n) => n.id)).toEqual(['folder-2', 'folder-1']);
    expect(next[0].collapsed).toBe(true);
    expect(next[0].children.map((c) => c.id)).toEqual(['doc-2']);
    expect(next[1].collapsed).toBe(true);
    expect(next[1].children.map((c) => c.id)).toEqual(['doc-1']);
  });
});
