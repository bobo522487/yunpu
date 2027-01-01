import React, { forwardRef, useState, useEffect, useRef } from 'react';
import { isImeComposingEvent } from '../../../../lib/ime';
import { cn } from '../../../../lib/utils';
import {
  Copy,
  File,
  MoreHorizontal,
  Pencil,
  Plus,
  SquarePen,
  Trash2,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  NocoFolderIcon,
  NocoFolderOpenIcon,
} from '@/components/icons/nocodb-tree-icons';
import { type FlattenedItem } from '../types';

export interface TreeExtraMenuItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
}

export interface TreeMenuRenderHelpers {
  startEditing: () => void;
  closeMenu: () => void;
}

export interface TreeItemProps
  extends Omit<React.HTMLAttributes<HTMLLIElement>, 'onClick'> {
  childCount?: number;
  clone?: boolean;
  collapsed?: boolean;
  depth: number;
  level?: number;
  disableInteraction?: boolean;
  disableSelection?: boolean;
  ghost?: boolean;
  handleProps?: Record<string, unknown>;
  indicator?: boolean;
  indentationWidth: number;
  item: FlattenedItem;
  onCollapse?: (id: string) => void;
  onEdit?: (id: string) => void;
  editLabel?: string;
  onRemove?: (id: string) => void;
  onRename?: (id: string, name: string) => void;
  onAdd?: (id: string) => void;
  onDuplicate?: (id: string) => void;
  renderIcon?: (item: FlattenedItem) => React.ReactNode;
  renderTrailing?: (item: FlattenedItem) => React.ReactNode;
  hideTrailingOnHover?: boolean;
  renderAfterRow?: (item: FlattenedItem) => React.ReactNode;
  rowTestId?: string;
  allowFolderActive?: boolean;
  renderActions?: (item: FlattenedItem, helpers?: TreeMenuRenderHelpers) => React.ReactNode;
  renderMenuContent?: (
    item: FlattenedItem,
    helpers: TreeMenuRenderHelpers,
  ) => React.ReactNode;
  alwaysShowActions?: boolean;
  extraMenuItems?: TreeExtraMenuItem[];
  activeId?: string | null;
  onClick?: (item: FlattenedItem) => void;
  hideCollapseButton?: boolean;
  canCollapse?: boolean;
  isDropTarget?: boolean;
  suppressGhostLine?: boolean;
}

export const TreeItem = forwardRef<HTMLLIElement, TreeItemProps>(
  (
    {
      childCount,
      clone,
      depth,
      level: levelProp,
      disableSelection,
      disableInteraction,
      ghost,
      handleProps,
      indentationWidth,
      indicator: _indicator,
      collapsed,
      onCollapse,
      onEdit,
      editLabel,
      onRemove,
      onRename,
      onAdd,
      onDuplicate,
      renderIcon,
      renderTrailing,
      hideTrailingOnHover,
      renderAfterRow,
      rowTestId,
      allowFolderActive,
      renderActions,
      renderMenuContent,
      alwaysShowActions,
      extraMenuItems,
      style,
      item,
      activeId,
      onClick,
      hideCollapseButton: _hideCollapseButton,
      canCollapse,
      isDropTarget,
      suppressGhostLine: _suppressGhostLine,
      ...props
    },
    ref,
  ) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editName, setEditName] = useState(item.data?.name || '');
    const [menuOpen, setMenuOpen] = useState(false);
    const isImeComposingRef = useRef(false);
    const pendingEditFocusRef = useRef(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const startEditing = () => {
      isImeComposingRef.current = false;
      setEditName(item.data?.name || '');
      setIsEditing(true);
    };

    const startEditingFromMenu = () => {
      pendingEditFocusRef.current = true;
      setMenuOpen(false);
    };

    const cancelEditing = () => {
      isImeComposingRef.current = false;
      setEditName(item.data?.name || '');
      setIsEditing(false);
    };

    useEffect(() => {
      if (isEditing && inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, [isEditing]);

    const handleSave = () => {
      isImeComposingRef.current = false;
      if (onRename && editName.trim()) {
        onRename(item.id as string, editName);
      }
      setIsEditing(false);
    };

    const handleBlur = () => {
      if (isImeComposingRef.current) return;
      handleSave();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      // Prevent dnd-kit keyboard sensor on parent node from hijacking Space/Enter/Arrows
      e.stopPropagation();
      if (isImeComposingEvent(e, isImeComposingRef.current)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancelEditing();
      }
    };

    const isClone = clone;
    const isFolderNode = Boolean(canCollapse && onCollapse);
    const isSelected = (allowFolderActive || !isFolderNode) && activeId === item.id;
    const level = levelProp ?? depth + 1;
    const hasChildren = Boolean(childCount || item.children?.length);
    const treeA11y = isClone
      ? { 'aria-hidden': true }
      : {
          role: 'treeitem' as const,
          'data-tree-item-id': item.id,
          'aria-level': level,
          'aria-expanded': isFolderNode || hasChildren ? !collapsed : undefined,
          'aria-selected': isSelected,
        };

    // NocoDB `.nc-data-menu .ghost` full-row shaded region (28px, rounded-md, #e7e7e9, no 2px line)
    if (ghost) {
      return (
        <li
          ref={ref}
          {...treeA11y}
          data-slot="tree-drag-ghost"
          className="list-none my-0.5"
          style={{
            ...style,
            paddingLeft: depth * indentationWidth,
          }}
          {...props}
        >
          <div className="h-7 w-full rounded-md bg-border dark:bg-muted/70" />
        </li>
      );
    }

    const customMenuContent = renderMenuContent
      ? renderMenuContent(item, {
          startEditing: startEditingFromMenu,
          closeMenu: () => setMenuOpen(false),
        })
      : null;

    const hasDefaultMenu = Boolean(
      onEdit ||
        onRename ||
        onRemove ||
        onDuplicate ||
        (extraMenuItems && extraMenuItems.length > 0),
    );
    const hasMoreMenu = Boolean(customMenuContent || hasDefaultMenu);

    return (
      <li
        ref={ref}
        {...treeA11y}
        className={cn(
          'list-none my-0.5',
          disableSelection && 'select-none',
          disableInteraction && 'pointer-events-none',
        )}
        style={{
          ...style,
          paddingLeft: clone ? undefined : depth * indentationWidth,
        }}
        {...props}
      >
        <div
          data-slot="tree-row"
          data-testid={rowTestId}
          data-active={isSelected && !isClone ? 'true' : undefined}
          data-drop-target={isDropTarget ? 'true' : undefined}
          className={cn(
            'group relative flex items-center gap-2 h-7 pl-2 pr-1 rounded-md cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background',
            isDropTarget
              ? 'bg-border/90 text-foreground font-semibold dark:bg-muted/80'
              : isSelected && !isClone
                ? 'bg-[var(--surface-active)] text-primary font-semibold'
                : 'hover:bg-[var(--surface-hover)] text-foreground/85 font-medium hover:text-foreground',
            isClone && 'bg-card border border-border shadow-xl opacity-90',
          )}
          onClick={() => {
            if (isEditing) return;
            if (isFolderNode) {
              onCollapse?.(item.id as string);
              return;
            }
            onClick?.(item);
          }}
          {...(!disableInteraction && !isEditing ? handleProps : {})}
        >
          {/* Icon slot: 16×16 (`w-4 h-4`) + `gap-2` (`8px`) + `pl-2` (`8px`) = 32px -> child (`indentationWidth=24` + `pl-2=8`) aligns strictly with folder name */}
          <div
            data-slot={isFolderNode ? 'tree-folder-icon' : 'tree-leaf-icon'}
            className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center',
              isFolderNode
                ? 'text-foreground/75'
                : 'text-muted-foreground group-data-[active=true]:text-primary',
            )}
          >
            {renderIcon ? (
              renderIcon(item)
            ) : isFolderNode || childCount ? (
              collapsed ? (
                <NocoFolderIcon size={16} tinted />
              ) : (
                <NocoFolderOpenIcon size={16} tinted />
              )
            ) : (
              <File size={15} />
            )}
          </div>

          {/* Label / Inline Rename Input (folders toggle on click/dblclick; rename via menu) */}
          <div
            className="min-w-0 flex-1 truncate text-[13px] leading-[18px] select-none"
            onDoubleClick={(e) => {
              if (isFolderNode) {
                // Single clicks already toggled collapse/expand; never open rename on folder double-click
                return;
              }
              if (!disableInteraction && onRename) {
                e.stopPropagation();
                startEditing();
              }
            }}
          >
            {isEditing ? (
              <input
                ref={inputRef}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onCompositionStart={() => {
                  isImeComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  isImeComposingRef.current = false;
                }}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                className="w-full bg-card border border-input rounded-sm px-1 text-[13px] h-6 transition-colors duration-150 focus:outline-none focus:border-primary focus:shadow-[var(--shadow-field-focus)]"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              />
            ) : (
              <span title={item.data?.name || String(item.id)}>
                {item.data?.name || item.id}
              </span>
            )}
          </div>

          {/* Subtle trailing metadata (e.g. draft dot, muted page number) */}
          {!isClone && !isDropTarget && renderTrailing && (() => {
            const trailing = renderTrailing(item);
            if (!trailing) return null;
            const hasRowActions = Boolean(renderActions || onAdd || hasMoreMenu);
            return (
              <div
                className={cn(
                  'ml-auto flex shrink-0 items-center gap-1',
                  hideTrailingOnHover &&
                    hasRowActions &&
                    (alwaysShowActions || menuOpen
                      ? 'hidden'
                      : 'group-hover:hidden group-focus-within:hidden group-has-[[data-state=open]]:hidden'),
                )}
              >
                {trailing}
              </div>
            );
          })()}

          {/* Hover-revealed 24×24 actions */}
          {!isClone && !disableInteraction && !isDropTarget && (Boolean(renderActions || onAdd || hasMoreMenu)) && (
            <div
              className={cn(
                'ml-auto shrink-0 items-center gap-0.5 transition-opacity duration-150',
                hideTrailingOnHover && renderTrailing
                  ? alwaysShowActions || menuOpen
                    ? 'flex opacity-100'
                    : 'hidden group-hover:flex group-focus-within:flex has-[[data-state=open]]:flex'
                  : alwaysShowActions || menuOpen
                    ? 'flex opacity-100'
                    : 'flex opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-state=open]]:opacity-100',
              )}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {renderActions ? (
                renderActions(item, { startEditing: startEditingFromMenu, closeMenu: () => setMenuOpen(false) })
              ) : (
                <>
                  {onAdd && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAdd(item.id as string);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 transition-colors"
                      title="新建"
                    >
                      <Plus size={15} />
                    </button>
                  )}

                  {hasMoreMenu && (
                    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) => e.stopPropagation()}
                          className={cn(
                            'flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 transition-colors',
                            menuOpen &&
                              'bg-black/5 text-foreground dark:bg-white/10',
                          )}
                          title="更多操作"
                          aria-label="更多操作"
                        >
                          <MoreHorizontal size={15} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="start"
                        sideOffset={4}
                        className="min-w-48 rounded-lg"
                        onCloseAutoFocus={(e) => {
                          if (pendingEditFocusRef.current) {
                            e.preventDefault();
                            pendingEditFocusRef.current = false;
                            startEditing();
                          }
                        }}
                      >
                        {customMenuContent ?? (
                          <>
                            {onEdit && (
                              <DropdownMenuItem
                                onClick={() => onEdit(item.id as string)}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <SquarePen
                                  size={14}
                                  className="text-muted-foreground"
                                />
                                <span>{editLabel || '编辑世系'}</span>
                              </DropdownMenuItem>
                            )}
                            {onRename && (
                              <DropdownMenuItem
                                onClick={startEditingFromMenu}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <Pencil
                                  size={14}
                                  className="text-muted-foreground"
                                />
                                <span>重命名</span>
                              </DropdownMenuItem>
                            )}
                            {extraMenuItems?.map((menuItem) => (
                              <DropdownMenuItem
                                key={menuItem.key}
                                onClick={menuItem.onClick}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                {menuItem.icon}
                                <span>{menuItem.label}</span>
                              </DropdownMenuItem>
                            ))}
                            {onDuplicate && (
                              <DropdownMenuItem
                                onClick={() => onDuplicate(item.id as string)}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <Copy
                                  size={14}
                                  className="text-muted-foreground"
                                />
                                <span>复制</span>
                              </DropdownMenuItem>
                            )}
                            {onRemove && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  onClick={() => onRemove(item.id as string)}
                                  className="cursor-pointer gap-2 text-[13px]"
                                >
                                  <Trash2 size={14} />
                                  <span>删除</span>
                                </DropdownMenuItem>
                              </>
                            )}
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </>
              )}
            </div>
          )}

          {clone && childCount && childCount > 0 ? (
            <span className="ml-auto bg-primary text-primary-foreground text-[12px] font-mono tabular-nums rounded-md px-1.5 min-w-[20px] text-center">
              {childCount}
            </span>
          ) : null}
        </div>
        {!isClone && renderAfterRow ? renderAfterRow(item) : null}
      </li>
    );
  },
);
