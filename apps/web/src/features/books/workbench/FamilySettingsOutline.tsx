import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ListOrdered,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  TableProperties,
} from 'lucide-react';
import { StaticTree } from '@/components/common/Tree/StaticTree';
import type { FlattenedItem, TreeItem } from '@/components/common/Tree/types';
import { LineageTreeIcon } from '@/components/icons/lineage-tree-icon';
import {
  NocoFolderIcon,
  NocoFolderOpenIcon,
} from '@/components/icons/nocodb-tree-icons';
import type { BookContextualSettingsSection } from './bookStyleWorkbenchModel';

export interface FamilyOutlineItem {
  section: Exclude<BookContextualSettingsSection, 'global'>;
  label: string;
  icon: 'book' | 'toc' | 'index' | 'tree' | 'table';
}

export interface FamilyOutlineGroup {
  id: 'cover' | 'title_page' | 'toc' | 'index' | 'lineage' | 'back_cover';
  title: string;
  items: readonly FamilyOutlineItem[];
}

/**
 * 家族默认版式固定结构大纲（ADR-0191）：
 * 对齐谱书 9 槽位蓝图（ADR-0186），去除仅承载单册内容的「卷首、正文、附录」，
 * 保留 6 个版式结构槽位（封面 / 扉页 / 目录 / 索引 / 世系 / 封底）。
 */
export const FAMILY_OUTLINE_GROUPS: readonly FamilyOutlineGroup[] = [
  {
    id: 'cover',
    title: '封面',
    items: [
      { section: 'cover', label: '封面（封一）', icon: 'book' },
      { section: 'cover_inside', label: '内页（封二）', icon: 'book' },
    ],
  },
  {
    id: 'title_page',
    title: '扉页',
    items: [
      { section: 'title_page', label: '扉页（正面）', icon: 'book' },
      { section: 'copyright', label: '扉页（反面）', icon: 'book' },
    ],
  },
  {
    id: 'index',
    title: '索引',
    items: [{ section: 'index', label: '检索表', icon: 'index' }],
  },
  {
    id: 'lineage',
    title: '世系',
    items: [
      { section: 'lineage_tree', label: '世系图', icon: 'tree' },
      { section: 'lineage_table', label: '世系表', icon: 'table' },
    ],
  },
  {
    id: 'back_cover',
    title: '封底',
    items: [
      { section: 'back_cover_inside', label: '内页（封三）', icon: 'book' },
      { section: 'back_cover', label: '封底（封四）', icon: 'book' },
    ],
  },
];

export interface FamilySettingsOutlineProps {
  activeSection: BookContextualSettingsSection;
  onSelectSection: (section: BookContextualSettingsSection) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  title?: string;
  badge?: string;
}

const OUTLINE_ITEM_BY_SECTION = new Map<string, FamilyOutlineItem>(
  FAMILY_OUTLINE_GROUPS.flatMap((group) =>
    group.items.map((item) => [item.section, item] as const),
  ),
);

const GROUP_CHILD_COUNT_BY_ID = new Map<string, number>(
  FAMILY_OUTLINE_GROUPS.map((group) => [`group:${group.id}`, group.items.length]),
);

const NOOP_ITEMS_CHANGE = () => {};

function renderItemIcon(icon: FamilyOutlineItem['icon']) {
  switch (icon) {
    case 'toc':
      return <ListOrdered size={15} className="shrink-0" />;
    case 'index':
      return <Search size={15} className="shrink-0" />;
    case 'tree':
      return <LineageTreeIcon size={15} className="shrink-0" />;
    case 'table':
      return <TableProperties size={15} className="shrink-0" />;
    default:
      return <BookOpen size={15} className="shrink-0" />;
  }
}

/**
 * 家族设置左侧常驻结构大纲（ADR-0191）：
 * 与世系、谱文、谱书统一采用共享 `StaticTree`（`TreeItem`）原语（28px 行高、13px 字号、24px 缩进、Noco 文件夹图标）。
 */
export const FamilySettingsOutline: React.FC<FamilySettingsOutlineProps> = ({
  activeSection,
  onSelectSection,
  collapsed = false,
  onToggleCollapse,
  title = '家族设置',
  badge,
}) => {
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});

  const toggleGroup = (id: string) => {
    const groupId = id.startsWith('group:') ? id.slice('group:'.length) : id;
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const treeItems = useMemo<TreeItem[]>(
    () =>
      FAMILY_OUTLINE_GROUPS.map((group) => ({
        id: `group:${group.id}`,
        type: 'folder',
        collapsed: Boolean(collapsedGroups[group.id]),
        data: { name: group.title },
        children: group.items.map((item) => ({
          id: item.section,
          type: 'item',
          children: [],
          data: { name: item.label },
        })),
      })),
    [collapsedGroups],
  );

  const isGlobalActive = activeSection === 'global';

  if (collapsed) {
    return (
      <div
        data-testid="family-settings-outline-collapsed"
        className="flex flex-col items-center py-2.5 gap-2 h-full min-h-0 bg-sidebar border-r border-border/80"
      >
        {onToggleCollapse && (
          <button
            type="button"
            data-testid="family-outline-expand-btn"
            onClick={onToggleCollapse}
            title="展开目录"
            aria-label="展开目录"
            className="yp-touch-target h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PanelLeftOpen size={15} />
          </button>
        )}
        <button
          type="button"
          data-testid="family-global-settings-btn"
          aria-pressed={isGlobalActive}
          onClick={() => onSelectSection('global')}
          title="全局参数"
          aria-label="全局参数"
          className={`yp-touch-target h-7 w-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            isGlobalActive
              ? 'bg-[var(--surface-active)] text-primary'
              : 'text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]'
          }`}
        >
          <Settings size={14} />
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="family-settings-outline"
      className="flex flex-col h-full min-h-0 bg-sidebar border-r border-border/80 select-none"
    >
      <div className="px-2.5 py-2 border-b border-border/70 flex items-center justify-between gap-1 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[13px] font-semibold text-foreground truncate">
            {title}
          </span>
          {badge && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground shrink-0">
              {badge}
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="family-global-settings-btn"
            aria-pressed={isGlobalActive}
            onClick={() => onSelectSection('global')}
            title="全局参数"
            aria-label="全局参数"
            className={`yp-touch-target h-7 w-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              isGlobalActive
                ? 'bg-[var(--surface-active)] text-primary'
                : 'text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]'
            }`}
          >
            <Settings size={13} />
          </button>
          {onToggleCollapse && (
            <button
              type="button"
              data-testid="family-outline-collapse-btn"
              onClick={onToggleCollapse}
              title="收起目录"
              aria-label="收起目录"
              className="yp-touch-target h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeftClose size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2">
        <StaticTree
          items={treeItems}
          onItemsChange={NOOP_ITEMS_CHANGE}
          activeId={activeSection === 'global' ? null : activeSection}
          collapsible
          canHaveChildren={(item) => item.type === 'folder'}
          onCollapse={toggleGroup}
          onSelect={(item: FlattenedItem) => {
            if (item.type === 'folder') return;
            onSelectSection(String(item.id) as BookContextualSettingsSection);
          }}
          renderIcon={(item: FlattenedItem) => {
            if (item.type === 'folder') {
              return item.collapsed ? (
                <NocoFolderIcon size={16} tinted />
              ) : (
                <NocoFolderOpenIcon size={16} tinted />
              );
            }
            const entry = OUTLINE_ITEM_BY_SECTION.get(String(item.id));
            return renderItemIcon(entry?.icon ?? 'book');
          }}
          renderTrailing={(item: FlattenedItem) => {
            const count = GROUP_CHILD_COUNT_BY_ID.get(String(item.id));
            if (!count || count <= 1) return null;
            return (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {count}
              </span>
            );
          }}
          getRowTestId={(item: FlattenedItem) => {
            const id = String(item.id);
            if (id.startsWith('group:')) {
              return `family-outline-group-${id.slice('group:'.length)}`;
            }
            return `family-outline-item-${id}`;
          }}
        />
      </div>
    </div>
  );
};
