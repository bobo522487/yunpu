import type { TreeItem } from '../../../components/common/Tree/types';

/** 将折叠态写入谱文树副本；搜索时 forceExpand 强制全部展开。 */
export function applyArticleFolderCollapsed(
  items: TreeItem[],
  collapsedMap: Record<string, boolean>,
  forceExpand: boolean,
): TreeItem[] {
  return items.map((item) => {
    if (item.type !== 'folder') return item;
    const id = String(item.id);
    return {
      ...item,
      collapsed: forceExpand ? false : Boolean(collapsedMap[id]),
      children: item.children
        ? applyArticleFolderCollapsed(item.children, collapsedMap, forceExpand)
        : [],
    };
  });
}

export function extractCollapsedFolders(
  items: TreeItem[],
  acc: Record<string, boolean> = {},
): Record<string, boolean> {
  for (const item of items) {
    if (item.type === 'folder') {
      acc[String(item.id)] = Boolean(item.collapsed);
      if (item.children?.length) {
        extractCollapsedFolders(item.children, acc);
      }
    }
  }
  return acc;
}

/**
 * 把 Tree.onItemsChange 回传的折叠快照合并进本地记忆。
 * 搜索期间树被 forceExpand，快照不代表真实记忆，必须跳过回写，
 * 否则会把原先记住的折叠态抹成「几乎全展开」。
 */
export function mergeCollapsedFoldersFromTree(
  nextItems: TreeItem[],
  prev: Record<string, boolean>,
  options: { isSearching: boolean },
): Record<string, boolean> {
  if (options.isSearching) return prev;
  return {
    ...prev,
    ...extractCollapsedFolders(nextItems),
  };
}
