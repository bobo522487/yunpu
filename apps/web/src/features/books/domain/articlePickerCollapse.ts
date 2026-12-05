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

/** 单点切换文件夹折叠记忆（Tree.onCollapse / 行点击共用）。 */
export function toggleCollapsedFolder(
  prev: Record<string, boolean>,
  folderId: string,
): Record<string, boolean> {
  return {
    ...prev,
    [folderId]: !prev[folderId],
  };
}
