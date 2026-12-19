import React, { useRef } from 'react';
import type { FolderDto } from '@yunpu/shared';
import {
  Folder,
  FolderOpen,
  Images,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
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

export const ArticleImageFolderSidebar: React.FC<ArticleImageFolderSidebarProps> = ({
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

  return (
  <aside className="w-52 shrink-0 border-r border-border bg-[var(--surface-subtle)]/40 flex flex-col min-h-0 select-none">
    <div className="px-3 py-2.5 border-b border-border/70 flex items-center justify-between gap-2 shrink-0">
      <span className="text-[12px] font-semibold text-muted-foreground">
        图片分组
      </span>
      <button
        type="button"
        onClick={onStartCreateFolder}
        title="新建图片分组"
        aria-label="新建图片分组"
        className="w-6 h-6 rounded hover:bg-muted text-muted-foreground hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
      >
        <Plus size={14} />
      </button>
    </div>

    <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5">
      {/* Built-in system views */}
      <button
        type="button"
        onClick={() => onSelectFilter('all')}
        className={`w-full h-8 px-2 rounded-md text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          activeFilter === 'all'
            ? 'bg-primary/10 text-primary font-semibold'
            : 'text-foreground/85 hover:bg-muted'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Images size={14} className="shrink-0" />
          <span className="truncate">全部图片</span>
        </span>
        <span className="text-[11px] font-mono opacity-70 tabular-nums">
          {totalAssetCount}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onSelectFilter('ungrouped')}
        className={`w-full h-8 px-2 rounded-md text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          activeFilter === 'ungrouped'
            ? 'bg-primary/10 text-primary font-semibold'
            : 'text-foreground/85 hover:bg-muted'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <Folder size={14} className="shrink-0" />
          <span className="truncate">未分组</span>
        </span>
        <span className="text-[11px] font-mono opacity-70 tabular-nums">
          {ungroupedCount}
        </span>
      </button>

      {folders.length > 0 && <div className="my-1.5 h-px bg-border/60" />}

      {/* Project media folders */}
      {folders.map((folder) => {
        const isActive = activeFilter === folder.id;
        const isRenaming = renamingFolderId === folder.id;
        const count = folderCountMap.get(folder.id) ?? 0;

        return (
          <div
            key={folder.id}
            className={`group h-8 px-2 rounded-md text-[12px] flex items-center justify-between gap-1 transition-colors ${
              isActive
                ? 'bg-primary/10 text-primary font-semibold'
                : 'text-foreground/85 hover:bg-muted'
            }`}
          >
            {isRenaming ? (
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
                  onCommitRenameFolder(folder.id);
                }}
                onKeyDown={(e) => {
                  if (isImeComposingEvent(e, isImeComposingRef.current)) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onCommitRenameFolder(folder.id);
                  } else if (e.key === 'Escape') {
                    onCancelRenameFolder();
                  }
                }}
                className="h-6 text-[12px] px-1.5"
              />
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSelectFilter(folder.id)}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                >
                  {isActive ? (
                    <FolderOpen size={14} className="shrink-0" />
                  ) : (
                    <Folder size={14} className="shrink-0" />
                  )}
                  <span className="truncate">{folder.name}</span>
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  <span className="text-[11px] font-mono opacity-70 tabular-nums group-hover:hidden">
                    {count}
                  </span>
                  <button
                    type="button"
                    onClick={() => onStartRenameFolder(folder)}
                    title="重命名分组"
                    aria-label="重命名分组"
                    className="hidden group-hover:flex w-5 h-5 rounded hover:bg-background/80 text-muted-foreground hover:text-foreground items-center justify-center cursor-pointer"
                  >
                    <Pencil size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteFolder(folder)}
                    title="删除分组"
                    aria-label="删除分组"
                    className="hidden group-hover:flex w-5 h-5 rounded hover:bg-background/80 text-muted-foreground hover:text-destructive items-center justify-center cursor-pointer"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}

      {/* Inline New Folder Input */}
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
            className="h-7 text-[12px] px-2"
          />
        </div>
      )}
    </div>
  </aside>
  );
};
