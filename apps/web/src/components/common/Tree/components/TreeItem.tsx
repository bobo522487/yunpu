
import React, { forwardRef, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { isImeComposingEvent } from '../../../../lib/ime';
import { cn } from '../../../../lib/utils';
import {
  ChevronRight,
  Copy,
  File,
  Folder,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Plus,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { computeTreeMenuPosition, type TreeMenuPosition } from '../treeMenuPosition';
import { type FlattenedItem } from '../types';

export interface TreeExtraMenuItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
}

export interface TreeItemProps extends Omit<React.HTMLAttributes<HTMLLIElement>, 'onClick'> {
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
  renderActions?: (item: FlattenedItem) => React.ReactNode;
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
      indicator,
      collapsed,
      onCollapse,
      onEdit,
      editLabel,
      onRemove,
      onRename,
      onAdd,
      onDuplicate,
      renderIcon,
      renderActions,
      alwaysShowActions,
      extraMenuItems,
      style,
      item,
      activeId,
      onClick,
      hideCollapseButton,
      canCollapse,
      isDropTarget,
      suppressGhostLine,
      ...props
    },
    ref
  ) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editName, setEditName] = useState(item.data?.name || '');
    const isImeComposingRef = useRef(false);

    const startEditing = () => {
        isImeComposingRef.current = false;
        setEditName(item.data?.name || '');
        setIsEditing(true);
    };

    const cancelEditing = () => {
        isImeComposingRef.current = false;
        setEditName(item.data?.name || '');
        setIsEditing(false);
    };
    const inputRef = useRef<HTMLInputElement>(null);

const DEFAULT_TREE_MENU_WIDTH = 148;

    // Menu State
    const [showMenu, setShowMenu] = useState(false);
    const [menuPos, setMenuPos] = useState<TreeMenuPosition>({
        top: 0,
        left: 0,
        maxHeight: 320,
        side: 'bottom',
    });
    const menuTriggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const menuItemCount =
        Number(Boolean(onEdit)) +
        Number(Boolean(onRename)) +
        (extraMenuItems?.length ?? 0) +
        Number(Boolean(onDuplicate)) +
        Number(Boolean(onRemove));
    const estimatedMenuHeight = Math.max(40, menuItemCount * 32 + 10);

    useEffect(() => {
        if (isEditing && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [isEditing]);

    // Close menu on click outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                menuRef.current &&
                !menuRef.current.contains(event.target as Node) &&
                menuTriggerRef.current &&
                !menuTriggerRef.current.contains(event.target as Node)
            ) {
                setShowMenu(false);
            }
        };

        const handleScroll = (event: Event) => {
            if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
                return;
            }
            if (showMenu) setShowMenu(false);
        };

        const handleResize = () => {
            if (showMenu) setShowMenu(false);
        };

        if (showMenu) {
            document.addEventListener('mousedown', handleClickOutside);
            window.addEventListener('scroll', handleScroll, true);
            window.addEventListener('resize', handleResize);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('scroll', handleScroll, true);
            window.removeEventListener('resize', handleResize);
        };
    }, [showMenu]);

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

    useLayoutEffect(() => {
        if (!showMenu || !menuTriggerRef.current || !menuRef.current) return;
        const menuEl = menuRef.current;
        const triggerRect = menuTriggerRef.current.getBoundingClientRect();
        const menuRect = menuEl.getBoundingClientRect();
        const measuredHeight = Math.max(menuEl.scrollHeight, menuRect.height);
        const nextPos = computeTreeMenuPosition({
            triggerRect,
            menuWidth: menuRect.width || DEFAULT_TREE_MENU_WIDTH,
            menuHeight: measuredHeight || estimatedMenuHeight,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
        });
        setMenuPos((prev) =>
            prev.left === nextPos.left &&
            prev.top === nextPos.top &&
            prev.bottom === nextPos.bottom &&
            prev.maxHeight === nextPos.maxHeight &&
            prev.side === nextPos.side
                ? prev
                : nextPos
        );
    }, [showMenu, estimatedMenuHeight]);

    const handleMenuOpen = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (menuTriggerRef.current) {
            if (!showMenu) {
                const triggerRect = menuTriggerRef.current.getBoundingClientRect();
                setMenuPos(
                    computeTreeMenuPosition({
                        triggerRect,
                        menuWidth: DEFAULT_TREE_MENU_WIDTH,
                        menuHeight: estimatedMenuHeight,
                        viewportWidth: window.innerWidth,
                        viewportHeight: window.innerHeight,
                    })
                );
            }
            setShowMenu(!showMenu);
        }
    };

    // --- Ghost / Indicator State ---
    const isClone = clone;
    const isSelected = activeId === item.id;
    const level = levelProp ?? depth + 1;
    const hasChildren = Boolean(childCount || item.children?.length);
    const treeA11y = isClone
      ? { 'aria-hidden': true }
      : {
          role: 'treeitem' as const,
          'data-tree-item-id': item.id,
          'aria-level': level,
          'aria-expanded': hasChildren ? !collapsed : undefined,
          'aria-selected': isSelected,
        };

    if (ghost) {
      if (suppressGhostLine) {
        return (
          <li
            ref={ref}
            {...treeA11y}
            className="list-none my-0.5 opacity-30"
            style={{
              ...style,
              paddingLeft: depth * indentationWidth,
            }}
            {...props}
          >
            <div className="h-7 rounded-md border border-dashed border-border bg-muted/40" />
          </li>
        );
      }
      return (
        <li
          ref={ref}
          {...treeA11y}
          className="list-none fade-in relative"
          style={{
            ...style,
            marginBottom: -1,
            paddingLeft: depth * indentationWidth,
          }}
          {...props}
        >
           <div className="relative py-1 z-50">
               <div className="h-[2px] w-full bg-primary rounded-full shadow-[0_0_4px_rgba(var(--primary),0.6)]" />
               <div className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 border-2 border-primary bg-background rounded-full" />
           </div>
        </li>
      );
    }

    return (
      <li
        ref={ref}
        {...treeA11y}
        className={cn(
            "list-none my-0.5",
            disableSelection && "select-none",
            disableInteraction && "pointer-events-none"
        )}
        style={{
          ...style,
          paddingLeft: clone ? undefined : depth * indentationWidth,
        }}
        {...props}
      >
        <div
            data-slot="tree-row"
            data-active={isSelected && !isClone ? 'true' : undefined}
            data-drop-target={isDropTarget ? 'true' : undefined}
            className={cn(
                "group relative flex items-center gap-1.5 h-7 pl-2 pr-1 rounded-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                isDropTarget
                  ? "bg-primary/12 ring-1 ring-primary/45 text-primary font-semibold"
                  : isSelected && !isClone
                    ? "bg-[var(--surface-active)] text-primary font-semibold"
                    : "hover:bg-[var(--surface-hover)] text-foreground/85 font-medium hover:text-foreground",
                isClone && "bg-card border border-border shadow-xl opacity-90"
            )}
            onClick={() => {
                onClick?.(item);
            }}
            {...(!disableInteraction && !isEditing ? handleProps : {})}
        >
            {/* Folder/Node Icon Slot (NocoDB style: 24x24 slot; folder icon cross-fades to chevron on row hover) */}
            {!hideCollapseButton && canCollapse && onCollapse ? (
              <button
                type="button"
                data-slot="tree-collapse-trigger"
                aria-label={collapsed ? '展开目录' : '收起目录'}
                title={collapsed ? '展开目录' : '收起目录'}
                onClick={(e) => {
                  e.stopPropagation();
                  onCollapse(item.id as string);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="relative flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground/75 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              >
                <span
                  data-slot="tree-folder-icon"
                  className="absolute inset-0 flex items-center justify-center opacity-100 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0"
                >
                  {renderIcon
                    ? renderIcon(item)
                    : collapsed
                      ? <Folder size={15} />
                      : <FolderOpen size={15} />}
                </span>
                <span
                  data-slot="tree-folder-chevron"
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
                >
                  <ChevronRight
                    size={15}
                    className={cn(
                      "transition-transform duration-200",
                      !collapsed && "rotate-90"
                    )}
                  />
                </span>
              </button>
            ) : (
              <div
                data-slot="tree-leaf-icon"
                className="flex h-6 w-6 shrink-0 items-center justify-center text-muted-foreground group-data-[active=true]:text-primary"
              >
                {renderIcon ? renderIcon(item) : (childCount ? <Folder size={15} /> : <File size={15} />)}
              </div>
            )}

            {/* Label / Edit Mode */}
            <div className="min-w-0 flex-1 truncate text-[13px] leading-[18px] select-none" onDoubleClick={() => !disableInteraction && onRename && startEditing()}>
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
                        className="w-full bg-card border border-input rounded-sm px-1 text-[13px] h-6 transition-all duration-150 focus:outline-none focus:border-primary focus:shadow-[var(--shadow-field-focus)]"
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()} // Prevent drag on input
                    />
                ) : (
                    <span title={item.data?.name || String(item.id)}>
                      {item.data?.name || item.id}
                    </span>
                )}
            </div>

            {/* Drop-into-folder indicator badge */}
            {isDropTarget && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-primary text-primary-foreground text-[10px] font-medium leading-none shrink-0">
                移入
              </span>
            )}

            {/* Actions (Hover-revealed 24x24 buttons matching NocoDB Data sidebar) */}
            {!isClone && !disableInteraction && !isDropTarget && (
                <div className={cn(
                    "ml-auto flex shrink-0 items-center gap-0.5 transition-opacity duration-150",
                    alwaysShowActions || showMenu ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                )}>
                    {renderActions ? renderActions(item) : (
                        <>
                            {onAdd && (
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); onAdd(item.id as string); }}
                                    onPointerDown={(e) => e.stopPropagation()} // Prevent drag
                                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 transition-colors"
                                    title="新建"
                                >
                                    <Plus size={15} />
                                </button>
                            )}

                            {(onEdit || onRename || onRemove || onDuplicate || (extraMenuItems && extraMenuItems.length > 0)) && (
                                <>
                                    <button
                                        type="button"
                                        ref={menuTriggerRef}
                                        onClick={handleMenuOpen}
                                        onPointerDown={(e) => e.stopPropagation()} // Prevent drag
                                        className={cn(
                                            "flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 transition-colors",
                                            showMenu && "bg-black/5 text-foreground dark:bg-white/10"
                                        )}
                                        title="更多操作"
                                    >
                                        <MoreHorizontal size={15} />
                                    </button>

                                    {showMenu && createPortal(
                                        <div
                                            ref={menuRef}
                                            data-side={menuPos.side}
                                            className={cn(
                                                "fixed z-[9999] w-36 overflow-y-auto bg-popover text-popover-foreground border border-border rounded-lg shadow-[var(--shadow-popover)] p-1 animate-in fade-in zoom-in-95 duration-100 flex flex-col",
                                                menuPos.side === 'top' ? 'origin-bottom-left' : 'origin-top-left'
                                            )}
                                            style={{
                                                left: menuPos.left,
                                                maxHeight: menuPos.maxHeight,
                                                ...(menuPos.top !== undefined ? { top: menuPos.top } : {}),
                                                ...(menuPos.bottom !== undefined ? { bottom: menuPos.bottom } : {}),
                                            }}
                                            onMouseDown={(e) => e.stopPropagation()} // Prevent drag/click outside during interaction
                                        >
                                            {onEdit && (
                                                <button
                                                    type="button"
                                                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] font-medium hover:bg-[var(--surface-hover)] text-left w-full transition-colors cursor-pointer"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setShowMenu(false);
                                                        onEdit(item.id as string);
                                                    }}
                                                >
                                                    <SquarePen size={13} className="text-muted-foreground" />
                                                    {editLabel || '编辑世系'}
                                                </button>
                                            )}
                                            {onRename && (
                                                <button
                                                    type="button"
                                                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] font-medium hover:bg-[var(--surface-hover)] text-left w-full transition-colors cursor-pointer"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setShowMenu(false);
                                                        startEditing();
                                                    }}
                                                >
                                                    <Pencil size={13} className="text-muted-foreground" />
                                                    重命名
                                                </button>
                                            )}
                                            {extraMenuItems?.map((menuItem) => (
                                                <button
                                                    key={menuItem.key}
                                                    type="button"
                                                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] font-medium hover:bg-[var(--surface-hover)] text-left w-full transition-colors cursor-pointer"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setShowMenu(false);
                                                        menuItem.onClick();
                                                    }}
                                                >
                                                    {menuItem.icon}
                                                    {menuItem.label}
                                                </button>
                                            ))}
                                            {onDuplicate && (
                                                <button
                                                    type="button"
                                                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] font-medium hover:bg-[var(--surface-hover)] text-left w-full transition-colors cursor-pointer"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setShowMenu(false);
                                                        onDuplicate(item.id as string);
                                                    }}
                                                >
                                                    <Copy size={13} className="text-muted-foreground" />
                                                    复制
                                                </button>
                                            )}
                                            {onRemove && (
                                                <button
                                                    type="button"
                                                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] font-medium hover:bg-destructive/10 text-destructive text-left w-full transition-colors cursor-pointer"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setShowMenu(false);
                                                        onRemove(item.id as string);
                                                    }}
                                                >
                                                    <Trash2 size={13} />
                                                    删除
                                                </button>
                                            )}
                                        </div>,
                                        document.body
                                    )}
                                </>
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
      </li>
    );
  }
);
