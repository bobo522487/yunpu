import React, { useMemo } from 'react';
import { applyTreeCollapse } from './treeCollapse';
import { flattenTree, removeItem, setProperty } from './utilities';
import type { FlattenedItem, TreeItem as TreeItemType } from './types';
import { TreeItem, type TreeExtraMenuItem, type TreeMenuRenderHelpers } from './components/TreeItem';

export interface StaticTreeProps {
  items: TreeItemType[];
  onItemsChange: (items: TreeItemType[]) => void;
  renderIcon?: (item: FlattenedItem) => React.ReactNode;
  renderTrailing?: (item: FlattenedItem) => React.ReactNode;
  hideTrailingOnHover?: boolean;
  renderAfterRow?: (item: FlattenedItem) => React.ReactNode;
  getRowTestId?: (item: FlattenedItem) => string | undefined;
  allowFolderActive?: boolean;
  renderActions?: (item: FlattenedItem, helpers?: TreeMenuRenderHelpers) => React.ReactNode;
  renderMenuContent?: (item: FlattenedItem, helpers: TreeMenuRenderHelpers) => React.ReactNode;
  alwaysShowActions?: boolean;
  getExtraMenuItems?: (item: FlattenedItem) => TreeExtraMenuItem[];
  activeId?: string | null;
  onCollapse?: (id: string) => void;
  onSelect?: (item: FlattenedItem) => void;
  onEdit?: (id: string) => void;
  editLabel?: string;
  canEdit?: (item: FlattenedItem) => boolean;
  onRename?: (id: string, name: string) => void;
  onRemove?: (id: string) => void;
  onAdd?: (id: string) => void;
  onDuplicate?: (id: string) => void;
  collapsible?: boolean;
  removable?: boolean;
  canHaveChildren?: (item: FlattenedItem) => boolean;
  hideCollapseButton?: boolean;
}

const indentationWidth = 24;

/** 只读树：不挂 DnD / Sortable，供素材选择器等场景使用。 */
export function StaticTree({
  items: initialItems,
  onItemsChange,
  renderIcon,
  renderTrailing,
  hideTrailingOnHover,
  renderAfterRow,
  getRowTestId,
  allowFolderActive,
  renderActions,
  renderMenuContent,
  alwaysShowActions,
  getExtraMenuItems,
  activeId: selectedId,
  onCollapse,
  onSelect,
  onEdit,
  editLabel,
  canEdit,
  onRename,
  onRemove,
  onAdd,
  onDuplicate,
  collapsible,
  removable,
  canHaveChildren,
  hideCollapseButton,
}: StaticTreeProps) {
  const flattenedItems = useMemo(
    () => flattenTree(initialItems),
    [initialItems],
  );

  const handleCollapse = (id: string) => {
    applyTreeCollapse(id, {
      collapsible,
      onCollapse,
      items: initialItems,
      onItemsChange,
    });
  };

  const handleRemoveItem = (id: string) => {
    if (onRemove) {
      onRemove(id);
    } else if (removable) {
      onItemsChange(removeItem(initialItems, id));
    }
  };

  const handleRenameItem = (id: string, name: string) => {
    if (onRename) {
      onRename(id, name);
    } else {
      onItemsChange(
        setProperty(initialItems, id, 'data', (data) => ({ ...data, name })),
      );
    }
  };

  return (
    <ul className="p-0 m-0" role="tree" aria-label="节点树">
      {flattenedItems.map((item) => {
        const showAdd = onAdd && (!canHaveChildren || canHaveChildren(item));
        const showEdit = onEdit && (!canEdit || canEdit(item));

        return (
          <TreeItem
            key={item.id}
            item={item}
            depth={item.depth}
            level={item.depth + 1}
            indentationWidth={indentationWidth}
            collapsed={Boolean(item.collapsed)}
            canCollapse={Boolean(
              collapsible &&
                (canHaveChildren
                  ? canHaveChildren(item)
                  : item.children.length > 0),
            )}
            onCollapse={handleCollapse}
            onEdit={showEdit ? onEdit : undefined}
            editLabel={editLabel}
            onRemove={removable || onRemove ? handleRemoveItem : undefined}
            onRename={onRename ? handleRenameItem : undefined}
            onAdd={showAdd ? onAdd : undefined}
            onDuplicate={onDuplicate}
            renderIcon={renderIcon}
            renderTrailing={renderTrailing}
            hideTrailingOnHover={hideTrailingOnHover}
            renderAfterRow={renderAfterRow}
            rowTestId={getRowTestId ? getRowTestId(item) : undefined}
            allowFolderActive={allowFolderActive}
            renderActions={renderActions}
            renderMenuContent={renderMenuContent}
            alwaysShowActions={alwaysShowActions}
            extraMenuItems={
              getExtraMenuItems ? getExtraMenuItems(item) : undefined
            }
            onClick={onSelect}
            activeId={selectedId}
            hideCollapseButton={hideCollapseButton}
          />
        );
      })}
    </ul>
  );
}
