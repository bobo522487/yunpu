import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  GitFork,
  ListOrdered,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  TableProperties,
} from 'lucide-react';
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
    id: 'toc',
    title: '目录',
    items: [{ section: 'toc', label: '目录', icon: 'toc' }],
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

function renderItemIcon(icon: FamilyOutlineItem['icon']) {
  switch (icon) {
    case 'toc':
      return <ListOrdered size={13} />;
    case 'index':
      return <Search size={13} />;
    case 'tree':
      return <GitFork size={13} />;
    case 'table':
      return <TableProperties size={13} />;
    default:
      return <BookOpen size={13} />;
  }
}

/**
 * 家族设置左侧常驻结构大纲（ADR-0191）：
 * 视觉与交互完全对齐谱书工作台 BookContentChecklist（顶栏全局参数齿轮 + 收起按钮 + 可折叠结构分组）。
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

  const toggleGroup = (id: string) =>
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  const isGlobalActive = activeSection === 'global';

  if (collapsed) {
    return (
      <div
        data-testid="family-settings-outline-collapsed"
        className="flex flex-col items-center py-2.5 gap-2 h-full min-h-0 bg-background border-r border-border/80"
      >
        {onToggleCollapse && (
          <button
            type="button"
            data-testid="family-outline-expand-btn"
            onClick={onToggleCollapse}
            title="展开目录"
            aria-label="展开目录"
            className="yp-touch-target h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:text-foreground hover:bg-accent'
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
      className="flex flex-col h-full min-h-0 bg-background border-r border-border/80"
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
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:text-foreground hover:bg-accent'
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
              className="yp-touch-target h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeftClose size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-3">
        {FAMILY_OUTLINE_GROUPS.map((group) => {
          const isCollapsed = Boolean(collapsedGroups[group.id]);
          return (
            <section
              key={group.id}
              data-testid={`family-outline-group-${group.id}`}
              className="rounded-xl border border-border/70 bg-card/60 overflow-hidden"
            >
              <div className="px-2.5 py-2 flex items-center justify-between gap-2 bg-[var(--surface-subtle)]/60">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="flex items-center gap-1.5 min-w-0 text-left cursor-pointer"
                >
                  {isCollapsed ? (
                    <ChevronRight
                      size={14}
                      className="text-muted-foreground shrink-0"
                    />
                  ) : (
                    <ChevronDown
                      size={14}
                      className="text-muted-foreground shrink-0"
                    />
                  )}
                  <span className="text-[12px] font-semibold text-foreground">
                    {group.title}
                  </span>
                  {group.items.length > 1 && (
                    <span className="text-[12px] text-muted-foreground tabular-nums">
                      ({group.items.length})
                    </span>
                  )}
                </button>
              </div>
              {!isCollapsed && (
                <div className="p-1.5 space-y-0.5">
                  {group.items.map((item) => {
                    const isActive = activeSection === item.section;
                    return (
                      <button
                        key={item.section}
                        type="button"
                        data-testid={`family-outline-item-${item.section}`}
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => onSelectSection(item.section)}
                        className={`w-full flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-transparent hover:border-border/80 hover:bg-muted/45'
                        }`}
                      >
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-background border border-border/70 text-primary">
                          {renderItemIcon(item.icon)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
