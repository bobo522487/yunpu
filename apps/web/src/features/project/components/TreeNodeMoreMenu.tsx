import React, { useState } from 'react';
import {
  Check,
  Copy,
  FolderInput,
  Minus,
  Pencil,
  Plus,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import {
  NocoFolderIcon,
  NocoFolderOpenIcon,
} from '@/components/icons/nocodb-tree-icons';

export interface TreeMoveFolderOption {
  id: string;
  name: string;
}

export interface FolderMoreMenuContentProps {
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onRename: () => void;
  onDelete: () => void;
  renameLabel?: string;
  deleteLabel?: string;
}

/**
 * 文件夹「⋯」更多弹窗内容（严格对齐 NocoDB 结构）：
 * 全部展开 / 全部折叠 / 分割线 / 重命名文件夹 / 分割线 / 删除文件夹
 */
export const FolderMoreMenuContent: React.FC<FolderMoreMenuContentProps> = ({
  onExpandAll,
  onCollapseAll,
  onRename,
  onDelete,
  renameLabel = '重命名文件夹',
  deleteLabel = '删除文件夹',
}) => (
  <>
    <DropdownMenuItem
      onClick={onExpandAll}
      className="cursor-pointer gap-2 text-[13px]"
    >
      <NocoFolderOpenIcon size={15} className="opacity-80 text-foreground" />
      <span>全部展开</span>
    </DropdownMenuItem>
    <DropdownMenuItem
      onClick={onCollapseAll}
      className="cursor-pointer gap-2 text-[13px]"
    >
      <NocoFolderIcon size={15} className="opacity-80 text-foreground" />
      <span>全部折叠</span>
    </DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem
      onClick={onRename}
      className="cursor-pointer gap-2 text-[13px]"
    >
      <Pencil size={14} className="opacity-80 text-muted-foreground" />
      <span>{renameLabel}</span>
    </DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem
      variant="destructive"
      onClick={onDelete}
      className="cursor-pointer gap-2 text-[13px]"
    >
      <Trash2 size={14} />
      <span>{deleteLabel}</span>
    </DropdownMenuItem>
  </>
);

export interface LeafMoreMenuExtraAction {
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}

export interface LeafMoreMenuContentProps {
  /** 例如「谱文 ID」「世系 ID」 */
  idLabel: string;
  itemId: string;
  /** 例如「谱文」「世系」 */
  entityNoun: string;
  onRename: () => void;
  editAction?: {
    label: string;
    onClick: () => void;
  };
  onDuplicate?: () => void;
  /** 移动目标文件夹列表与当前所在文件夹 ID（null 表示在根目录） */
  folders: TreeMoveFolderOption[];
  currentFolderId: string | null;
  onMoveToFolder: (folderId: string | null) => void;
  onCreateFolderAndMove: () => void;
  extraActions?: LeafMoreMenuExtraAction[];
  onDelete: () => void;
}

function formatCompactId(id: string): string {
  if (id.length <= 16) return id;
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

/**
 * 谱文 / 世系叶子节点「⋯」更多弹窗内容（参考 NocoDB 文档菜单）：
 * ID 复制行 / 分割线 / 重命名 / 编辑 / 复制 / 移动到... 子菜单 / 专属扩展操作 / 删除
 */
export const LeafMoreMenuContent: React.FC<LeafMoreMenuContentProps> = ({
  idLabel,
  itemId,
  entityNoun,
  onRename,
  editAction,
  onDuplicate,
  folders,
  currentFolderId,
  onMoveToFolder,
  onCreateFolderAndMove,
  extraActions,
  onDelete,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyId = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void navigator.clipboard?.writeText(itemId).then(
      () => {
        setCopied(true);
        toast.success(`已复制${idLabel}`);
        window.setTimeout(() => setCopied(false), 1600);
      },
      () => {
        toast.error('复制失败，请手动复制');
      },
    );
  };

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={handleCopyId}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            handleCopyId(e as unknown as React.MouseEvent);
          }
        }}
        title={`点击复制完整 ${idLabel}：${itemId}`}
        className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
      >
        <span className="truncate font-mono tabular-nums">
          {idLabel}：{formatCompactId(itemId)}
        </span>
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border/80 bg-background text-muted-foreground">
          {copied ? (
            <Check size={12} className="text-primary" />
          ) : (
            <Copy size={12} className="opacity-80" />
          )}
        </span>
      </div>

      <DropdownMenuSeparator />

      <DropdownMenuItem
        onClick={onRename}
        className="cursor-pointer gap-2 text-[13px]"
      >
        <Pencil size={14} className="text-muted-foreground" />
        <span>重命名{entityNoun}</span>
      </DropdownMenuItem>

      {editAction && (
        <DropdownMenuItem
          onClick={editAction.onClick}
          className="cursor-pointer gap-2 text-[13px]"
        >
          <SquarePen size={14} className="text-muted-foreground" />
          <span>{editAction.label}</span>
        </DropdownMenuItem>
      )}

      {onDuplicate && (
        <DropdownMenuItem
          onClick={onDuplicate}
          className="cursor-pointer gap-2 text-[13px]"
        >
          <Copy size={14} className="text-muted-foreground" />
          <span>复制{entityNoun}</span>
        </DropdownMenuItem>
      )}

      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="cursor-pointer gap-2 text-[13px]">
          <FolderInput size={14} className="text-muted-foreground" />
          <span>移动到...</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-44">
          {folders.map((folder) => {
            const isCurrent = currentFolderId === folder.id;
            return (
              <DropdownMenuItem
                key={folder.id}
                disabled={isCurrent}
                onClick={() => onMoveToFolder(folder.id)}
                className="cursor-pointer gap-2 text-[13px] data-disabled:opacity-35"
              >
                <NocoFolderOpenIcon
                  size={15}
                  tinted
                  className="text-foreground/75"
                />
                <span className="truncate">{folder.name}</span>
              </DropdownMenuItem>
            );
          })}
          {folders.length > 0 && <DropdownMenuSeparator />}
          <DropdownMenuItem
            onClick={onCreateFolderAndMove}
            className="cursor-pointer gap-2 text-[13px]"
          >
            <Plus size={14} className="text-muted-foreground" />
            <span>新建文件夹</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={currentFolderId === null}
            onClick={() => onMoveToFolder(null)}
            className="cursor-pointer gap-2 text-[13px] data-disabled:opacity-35"
          >
            <Minus size={14} className="text-muted-foreground" />
            <span>移出文件夹</span>
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>

      {extraActions && extraActions.length > 0 && (
        <>
          <DropdownMenuSeparator />
          {extraActions.map((action) => (
            <DropdownMenuItem
              key={action.key}
              onClick={action.onClick}
              className="cursor-pointer gap-2 text-[13px]"
            >
              {action.icon}
              <span>{action.label}</span>
            </DropdownMenuItem>
          ))}
        </>
      )}

      <DropdownMenuSeparator />

      <DropdownMenuItem
        variant="destructive"
        onClick={onDelete}
        className="cursor-pointer gap-2 text-[13px]"
      >
        <Trash2 size={14} />
        <span>删除{entityNoun}</span>
      </DropdownMenuItem>
    </>
  );
};
