import type { TreeItem } from './types';

export interface TreeFolderMeta {
  id: string;
  seq?: number;
}

export interface TreeLeafMeta {
  folderId?: string | null;
  seq?: number;
  version: number;
}

export function diffTreeCollapseState(
  nextItems: TreeItem[],
  prevCollapsed: Record<string, boolean>,
): { changed: boolean; nextCollapsed: Record<string, boolean> } {
  const nextCollapsed: Record<string, boolean> = {};
  let changed = false;
  for (const item of nextItems) {
    if (item.type === 'folder') {
      const isCollapsed = Boolean(item.collapsed);
      nextCollapsed[String(item.id)] = isCollapsed;
      if (Boolean(prevCollapsed[String(item.id)]) !== isCollapsed) {
        changed = true;
      }
    }
  }
  return { changed, nextCollapsed };
}

export function diffTreeDirectoryMoves<
  TFolder extends TreeFolderMeta,
  TLeaf extends TreeLeafMeta,
>(
  nextItems: TreeItem[],
  folderById: ReadonlyMap<string, TFolder>,
  leafById: ReadonlyMap<string, TLeaf>,
): {
  folderSeqUpdates: Array<{ id: string; seq: number }>;
  leafMoveUpdates: Array<{
    id: string;
    folderId: string | null;
    seq?: number;
    version: number;
  }>;
} {
  const folderSeqUpdates: Array<{ id: string; seq: number }> = [];
  const leafMoveUpdates: Array<{
    id: string;
    folderId: string | null;
    seq?: number;
    version: number;
  }> = [];

  nextItems.forEach((item, topIdx) => {
    const id = String(item.id);
    if (item.type === 'folder') {
      const folder = folderById.get(id);
      if (folder && folder.seq !== topIdx) {
        folderSeqUpdates.push({ id, seq: topIdx });
      }
      item.children.forEach((child, childIdx) => {
        const childId = String(child.id);
        const leaf = leafById.get(childId);
        if (leaf && ((leaf.folderId ?? null) !== id || leaf.seq !== childIdx)) {
          leafMoveUpdates.push({
            id: childId,
            folderId: id,
            seq: childIdx,
            version: leaf.version,
          });
        }
      });
    } else {
      const leaf = leafById.get(id);
      if (leaf && ((leaf.folderId ?? null) !== null || leaf.seq !== topIdx)) {
        leafMoveUpdates.push({
          id,
          folderId: null,
          seq: topIdx,
          version: leaf.version,
        });
      }
    }
  });

  return { folderSeqUpdates, leafMoveUpdates };
}
