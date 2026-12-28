import React, { useMemo, useRef } from 'react';
import type { FolderDto } from '@yunpu/shared';
import { Folder, Images, Pencil, Plus, Trash2 } from 'lucide-react';
import { StaticTree } from '@/components/common/Tree/StaticTree';
import type { FlattenedItem, TreeItem } from '@/components/common/Tree/types';
import {
  NocoFolderIcon,
  NocoFolderOpenIcon,
} from '@/components/icons/nocodb-tree-icons';
import { Input } from '@/components/ui/input';
import { isImeComposingEvent } from '@/lib/ime';

export type ArticleImageFolderFilter = 'all' | 'ungrouped' | string;

interface ArticleImageFolderSidebarProps {
  folders: FolderDto[];
  totalAssetCount: number;
  ungroupedCount: number;
  folderCountMap: Map<string, number>;
  activeFilter: ArticleImageFolderFilter;
  creatingFolder: boolean;
  newFolderName: string;
  renamingFolderId: string | null;
  renameDraft: string;
  onSelectFilter: (filter: ArticleImageFolderFilter) => void;
  onStartCreateFolder: () => void;
  onNewFolderNameChange: (value: string) => void;
  onCommitCreateFolder: () => void;
  onCancelCreateFolder: () => void;
  onStartRenameFolder: (folder: FolderDto) => void;
  onRenameDraftChange: (value: string) => void;
  onCommitRenameFolder: (folderId: string) => void;
  onCancelRenameFolder: () => void;
  onRequestDeleteFolder: (folder: FolderDto) => void;
}

const NOOP_ITEMS_CHANGE = () => {};

/**
 * 谱文图库左侧图片分组目录：
 * 与世系、谱文、谱书统一采用共享 `StaticTree`（`TreeItem`）原语（28px 行高、13px 字号、Noco 文件夹图标）。
 */
export const ArticleImageFolderSidebar: React.FC<
  ArticleImageFolderSidebarProps
> = ({
  folders,
  totalAssetCount,
  ungroupedCount,
  folderCountMap,
  activeFilter,
  creatingFolder,
  newFolderName,
  renamingFolderId,
  renameDraft,
  onSelectFilter,
  onStartCreateFolder,
  onNewFolderNameChange,
  onCommitCreateFolder,
  onCancelCreateFolder,
  onStartRenameFolder,
  onRenameDraftChange,
  onCommitRenameFolder,
  onCancelRenameFolder,
  onRequestDeleteFolder,
}) => {
  const isImeComposingRef = useRef(false);

  const builtinItems = useMemo<TreeItem[]>(
    () => [
      { id: 'all', type: 'item', children: [], data: { name: '全部图片' } },
      {
        id: 'ungrouped',
        type: 'item',
        children: [],
        data: { name: '未分组' },
      },
    ],
    [],
  );

  const foldersById = useMemo(
    () => new Map(folders.map((folder) => [folder.id, folder])),
    [folders],
  );

  const { beforeRenameItems, renamingFolder, afterRenameItems } = useMemo(() => {
    const toTreeItem = (folder: FolderDto): TreeItem => ({
      id: folder.id,
      type: 'item',
      children: [],
      data: { name: folder.name },
    });
    if (!renamingFolderId) {
      return {
        beforeRenameItems: folders.map(toTreeItem),
        renamingFolder: null as FolderDto | null,
        afterRenameItems: [] as TreeItem[],
      };
    }
    const idx = folders.findIndex((f) => f.id === renamingFolderId);
    if (idx === -1) {
      return {
        beforeRenameItems: folders.map(toTreeItem),
        renamingFolder: null as FolderDto | null,
        afterRenameItems: [] as TreeItem[],
      };
    }
    return {
      beforeRenameItems: folders.slice(0, idx).map(toTreeItem),
      renamingFolder: folders[idx],
      afterRenameItems: folders.slice(idx + 1).map(toTreeItem),
    };
  }, [folders, renamingFolderId]);

  const renderFolderIcon = (item: FlattenedItem) => {
    const isActive = activeFilter === String(item.id);
    return isActive ? (
      <NocoFolderOpenIcon size={16} tinted />
    ) : (
      <NocoFolderIcon size={16} tinted />
    );
  };

  const renderFolderTrailing = (item: FlattenedItem) => {
    const count = folderCountMap.get(String(item.id)) ?? 0;
    return (
      <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
        {count}
      </span>
    );
  };

  const renderFolderActions = (item: FlattenedItem) => {
    const folder = foldersById.get(String(item.id));
    if (!folder) return null;
    return (
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onStartRenameFolder(folder);
          }}
          title="重命名分组"
          aria-label="重命名分组"
          className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground cursor-pointer"
        >
          <Pencil size={11} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRequestDeleteFolder(folder);
          }}
          title="删除分组"
          aria-label="删除分组"
          className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background/80 hover:text-destructive cursor-pointer"
        >
          <Trash2 size={11} />
        </button>
      </div>
    );
  };

  return (
    <aside className="w-52 shrink-0 border-r border-border bg-sidebar flex flex-col min-h-0 select-none">
      <div className="px-3 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
        <span className="text-[12px] font-semibold text-muted-foreground">
          图片分组
        </span>
        <button
          type="button"
          onClick={onStartCreateFolder}
          title="新建图片分组"
          aria-label="新建图片分组"
          className="w-6 h-6 rounded hover:bg-[var(--surface-hover)] text-muted-foreground hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus size={14} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2">
        <StaticTree
          items={builtinItems}
          onItemsChange={NOOP_ITEMS_CHANGE}
          activeId={activeFilter}
          onSelect={(item) =>
            onSelectFilter(String(item.id) as ArticleImageFolderFilter)
          }
          renderIcon={(item) =>
            String(item.id) === 'all' ? (
              <Images size={15} className="shrink-0" />
            ) : (
              <Folder size={15} className="shrink-0" />
            )
          }
          renderTrailing={(item) => (
            <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
              {String(item.id) === 'all' ? totalAssetCount : ungroupedCount}
            </span>
          )}
        />

        {folders.length > 0 && <div className="my-1.5 h-px bg-border/60" />}

        {beforeRenameItems.length > 0 && (
          <StaticTree
            items={beforeRenameItems}
            onItemsChange={NOOP_ITEMS_CHANGE}
            activeId={activeFilter}
            onSelect={(item) => onSelectFilter(String(item.id))}
            renderIcon={renderFolderIcon}
            renderTrailing={renderFolderTrailing}
            hideTrailingOnHover
            renderActions={renderFolderActions}
          />
        )}

        {renamingFolder && (
          <div className="my-0.5 flex h-7 items-center px-1">
            <Input
              autoFocus
              value={renameDraft}
              onChange={(e) => onRenameDraftChange(e.target.value)}
              onCompositionStart={() => {
                isImeComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isImeComposingRef.current = false;
              }}
              onBlur={() => {
                if (isImeComposingRef.current) return;
                onCommitRenameFolder(renamingFolder.id);
              }}
              onKeyDown={(e) => {
                if (isImeComposingEvent(e, isImeComposingRef.current)) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onCommitRenameFolder(renamingFolder.id);
                } else if (e.key === 'Escape') {
                  onCancelRenameFolder();
                }
              }}
              className="h-6 text-[13px] px-1.5"
            />
          </div>
        )}

        {afterRenameItems.length > 0 && (
          <StaticTree
            items={afterRenameItems}
            onItemsChange={NOOP_ITEMS_CHANGE}
            activeId={activeFilter}
            onSelect={(item) => onSelectFilter(String(item.id))}
            renderIcon={renderFolderIcon}
            renderTrailing={renderFolderTrailing}
            hideTrailingOnHover
            renderActions={renderFolderActions}
          />
        )}

        {creatingFolder && (
          <div className="pt-1 px-0.5">
            <Input
              autoFocus
              placeholder="输入分组名称后回车"
              value={newFolderName}
              onChange={(e) => onNewFolderNameChange(e.target.value)}
              onCompositionStart={() => {
                isImeComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isImeComposingRef.current = false;
              }}
              onBlur={() => {
                if (isImeComposingRef.current) return;
                onCommitCreateFolder();
              }}
              onKeyDown={(e) => {
                if (isImeComposingEvent(e, isImeComposingRef.current)) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onCommitCreateFolder();
                } else if (e.key === 'Escape') {
                  onCancelCreateFolder();
                }
              }}
              className="h-7 text-[13px] px-2"
            />
          </div>
        )}
      </div>
    </aside>
  );
};
