import { describe, expect, test } from 'vitest';
import {
  isDescendant,
  moveItemIntoFolder,
  shouldDropIntoFolder,
} from './utilities';
import type { TreeItem } from './types';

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
