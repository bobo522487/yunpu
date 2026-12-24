import type { CatalogVolume } from '../types';

export interface ChecklistPageEntry {
  key: string;
  start: number;
  end: number;
}

/**
 * 谱书左侧目录「严格单高亮」解析器：
 * - 任何时刻左侧目录最多只高亮 1 个条目，避免双页展开时同时高亮两篇导致误判多选或干扰拖拽；
 * - 优先保留用户显式点击或刚排序移动的条目（只要其物理页码范围仍在当前右侧可见页中）；
 * - 当用户在右侧手动翻页离开当前选中条目后，回退为高亮当前双页首页（lead page）对应的唯一条目。
 */
export function resolveSingleActiveChecklistKey(params: {
  selectedKey: string | null;
  activePreviewPages: readonly number[];
  entries: readonly ChecklistPageEntry[];
}): string | null {
  const { selectedKey, activePreviewPages, entries } = params;
  if (entries.length === 0) return null;

  if (activePreviewPages.length === 0) {
    if (selectedKey && entries.some((entry) => entry.key === selectedKey)) {
      return selectedKey;
    }
    return null;
  }

  if (selectedKey) {
    const selected = entries.find((entry) => entry.key === selectedKey);
    if (
      selected &&
      activePreviewPages.some(
        (pageNo) => pageNo >= selected.start && pageNo <= selected.end,
      )
    ) {
      return selected.key;
    }
  }

  for (const pageNo of activePreviewPages) {
    const matched = entries.find(
      (entry) => pageNo >= entry.start && pageNo <= entry.end,
    );
    if (matched) return matched.key;
  }

  return null;
}

/**
 * 解析拖拽或上下移命令后应跟随聚焦与预览跳转的叶子节点 ID：
 * - 移动叶子节点（谱文/世系/系统页）时直接跟随该节点；
 * - 移动章节时跟随其首个子节点，以便右侧预览直达重排后的章节首篇。
 */
export function resolveFollowLeafNodeId(
  volumes: readonly CatalogVolume[],
  movedNodeId: string,
): string | null {
  for (const volume of volumes) {
    for (const item of volume.items) {
      if (item.nodeType === 'chapter') {
        if (item.id === movedNodeId) {
          return item.children[0]?.id ?? null;
        }
        const matchedChild = item.children.find((child) => child.id === movedNodeId);
        if (matchedChild) return matchedChild.id;
      } else if (item.id === movedNodeId) {
        return item.id;
      }
    }
  }
  return null;
}
