import { describe, expect, it, vi } from 'vitest';
import { applyTreeCollapse } from './treeCollapse';
import type { TreeItem } from './types';

const items: TreeItem[] = [
  {
    id: 'folder-a',
    type: 'folder',
    collapsed: false,
    data: { name: 'A' },
    children: [{ id: 'art-1', type: 'article', children: [], data: { name: '序' } }],
  },
];

describe('applyTreeCollapse', () => {
  it('calls onCollapse and does not mutate via onItemsChange when provided', () => {
    const onCollapse = vi.fn();
    const onItemsChange = vi.fn();

    applyTreeCollapse('folder-a', {
      collapsible: true,
      onCollapse,
      items,
      onItemsChange,
    });

    expect(onCollapse).toHaveBeenCalledTimes(1);
    expect(onCollapse).toHaveBeenCalledWith('folder-a');
    expect(onItemsChange).not.toHaveBeenCalled();
  });

  it('falls back to onItemsChange toggle when onCollapse is absent', () => {
    const onItemsChange = vi.fn();

    applyTreeCollapse('folder-a', {
      collapsible: true,
      items,
      onItemsChange,
    });

    expect(onItemsChange).toHaveBeenCalledTimes(1);
    const next = onItemsChange.mock.calls[0]?.[0] as TreeItem[];
    expect(next[0]?.collapsed).toBe(true);
  });

  it('is a no-op when collapsible is false', () => {
    const onCollapse = vi.fn();
    const onItemsChange = vi.fn();

    applyTreeCollapse('folder-a', {
      collapsible: false,
      onCollapse,
      items,
      onItemsChange,
    });

    expect(onCollapse).not.toHaveBeenCalled();
    expect(onItemsChange).not.toHaveBeenCalled();
  });
});
