import { describe, expect, it } from 'vitest';
import type { TreeItem } from '../../../components/common/Tree/types';
import {
  applyArticleFolderCollapsed,
  setCollapsedFolder,
  toggleCollapsedFolder,
} from './articlePickerCollapse';

function folder(
  id: string,
  collapsed: boolean | undefined,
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

describe('setCollapsedFolder', () => {
  it('remembers collapsed=true when collapsing a search-expanded folder', () => {
    const prev = { 'folder-a': true, 'folder-b': false };
    expect(setCollapsedFolder(prev, 'folder-a', true)).toEqual({
      'folder-a': true,
      'folder-b': false,
    });
  });
});

describe('toggleCollapsedFolder', () => {
  it('toggles a single folder without touching others', () => {
    const prev = { 'folder-a': true, 'folder-b': true };
    expect(toggleCollapsedFolder(prev, 'folder-a')).toEqual({
      'folder-a': false,
      'folder-b': true,
    });
  });
});

describe('applyArticleFolderCollapsed', () => {
  it('forceExpand ignores remembered collapse during search', () => {
    const tree: TreeItem[] = [
      folder('folder-a', true, [
        { id: 'art-1', type: 'article', children: [], data: { name: '序' } },
      ]),
    ];
    const next = applyArticleFolderCollapsed(tree, { 'folder-a': true }, true);
    expect(next[0]?.collapsed).toBe(false);
  });

  it('applies remembered collapse when not searching', () => {
    const tree: TreeItem[] = [folder('folder-a', false)];
    const next = applyArticleFolderCollapsed(tree, { 'folder-a': true }, false);
    expect(next[0]?.collapsed).toBe(true);
  });
});
