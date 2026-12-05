import { describe, expect, it } from 'vitest';
import type { TreeItem } from '../../../components/common/Tree/types';
import { mergeCollapsedFoldersFromTree } from './articlePickerCollapse';

function folder(
  id: string,
  collapsed: boolean,
  children: TreeItem[] = [],
): TreeItem {
  return {
    id,
    type: 'folder',
    collapsed,
    data: { name: id },
    children,
  };
}

describe('mergeCollapsedFoldersFromTree', () => {
  it('does not overwrite remembered collapse state while searching', () => {
    const prev = { 'folder-a': true, 'folder-b': true };
    // 搜索强制展开后，用户点图标会得到「几乎全展开」的树快照
    const nextWhileSearching: TreeItem[] = [
      folder('folder-a', false, [
        { id: 'art-1', type: 'article', children: [], data: { name: '序' } },
      ]),
      folder('folder-b', true),
    ];

    expect(
      mergeCollapsedFoldersFromTree(nextWhileSearching, prev, {
        isSearching: true,
      }),
    ).toEqual(prev);
  });

  it('merges collapse state from tree when not searching', () => {
    const prev = { 'folder-a': true };
    const next: TreeItem[] = [
      folder('folder-a', false),
      folder('folder-b', true),
    ];

    expect(
      mergeCollapsedFoldersFromTree(next, prev, { isSearching: false }),
    ).toEqual({
      'folder-a': false,
      'folder-b': true,
    });
  });
});
