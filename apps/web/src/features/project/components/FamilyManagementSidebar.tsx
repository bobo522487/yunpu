import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  BarChart3,
  BookOpen,
  FileText,
  Inbox,
  KeyRound,
  ListOrdered,
  Lock,
  Megaphone,
  Palette,
  QrCode,
  Search,
  SlidersHorizontal,
  TableProperties,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { cn } from '@/lib/utils';
import { StaticTree } from '@/components/common/Tree/StaticTree';
import { LineageTreeIcon } from '@/components/icons/lineage-tree-icon';
import {
  NocoFolderIcon,
  NocoFolderOpenIcon,
} from '@/components/icons/nocodb-tree-icons';
import type { FlattenedItem, TreeItem } from '@/components/common/Tree/types';
import { useCensusPendingCountQuery } from '@/features/census/queries';
import {
  BOOK_STYLE_PRESETS,
  resolveBookStylePresetId,
} from '@/features/books/domain/bookLayoutPresets';
import {
  useFamilyLayoutConfigQuery,
  useProjectJoinRequestsQuery,
  useProjectMembersQuery,
  useProjectQuery,
  useVisibleProjectsQuery,
} from '../../dashboard/queries';
import {
  DEFAULT_GENERATION_FOCUS,
  GENERATION_SETTINGS_FOCUS_ITEMS,
  parseBookStylePresetId,
  parseFamilyManagementSection,
  parseGenerationSettingsFocus,
  resolveVisibleFamilyManagementSection,
  type FamilyManagementSection,
  type GenerationSettingsFocus,
} from '../familyManagementSection';

interface FamilyManagementSidebarProps {
  projectId: string;
  /** family = 一级「设置」下的纯家族管理；account = 左下角头像进入的纯个人设置（ADR-0194）。 */
  mode?: 'family' | 'account';
}

type PersonalRoutePath =
  | '/account/profile'
  | '/account/privacy'
  | '/account/security'
  | '/account/preferences';

interface PersonalNavItem {
  to: PersonalRoutePath;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const PERSONAL_NAV_ITEMS: readonly PersonalNavItem[] = [
  { to: '/account/profile', label: '个人资料', icon: User },
  { to: '/account/privacy', label: '隐私设置', icon: Lock },
  { to: '/account/security', label: '账号安全', icon: KeyRound },
  { to: '/account/preferences', label: '外观与偏好', icon: Palette },
];

const NOOP_ITEMS_CHANGE = () => {};

/**
 * 家族管理 / 个人设置业务侧边栏（ADR-0143、ADR-0157、ADR-0180、ADR-0194）：
 * 与世系、谱文、谱书统一采用共享 `StaticTree`（`TreeItem`）目录树原语（28px 行高、13px 字号、24px 缩进）：
 * - `mode="account"`：仅承载个人设置 4 项；
 * - `mode="family"`：保留「基础与配置 / 成员与治理 / 运营与数据」轻量分组与底部危险区，
 *   其中「体例设置」与「生成设置」为可折叠文件夹节点，点击整行展开/收起。
 */
export const FamilyManagementSidebar: React.FC<
  FamilyManagementSidebarProps
> = ({ projectId, mode = 'family' }) => {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const rawSearch = useLocation({
    select: (location) =>
      (location.search as Record<string, unknown> | undefined) ?? {},
  });

  const [styleExpanded, setStyleExpanded] = useState(true);
  const [settingsExpanded, setSettingsExpanded] = useState(true);

  const activeProjectQuery = useProjectQuery(
    mode === 'family' ? projectId || null : null,
  );
  const activeCanManage = resolveProjectCapabilities(
    activeProjectQuery.data?.myRole,
  ).canAccessSettings;
  const visibleProjectsQuery = useVisibleProjectsQuery({
    enabled:
      mode === 'family' &&
      (!projectId || (!activeProjectQuery.isPending && !activeCanManage)),
  });

  const manageableProject = useMemo(() => {
    if (mode !== 'family') return null;
    const active = activeProjectQuery.data;
    if (active && resolveProjectCapabilities(active.myRole).canAccessSettings) {
      return { id: active.id, name: active.name, myRole: active.myRole };
    }
    const items = visibleProjectsQuery.data?.items ?? [];
    const fallback = items.find(
      (p) => resolveProjectCapabilities(p.myRole).canAccessSettings,
    );
    return fallback
      ? { id: fallback.id, name: fallback.name, myRole: fallback.myRole }
      : null;
  }, [mode, activeProjectQuery.data, visibleProjectsQuery.data?.items]);

  const targetProjectId = manageableProject?.id ?? '';
  const access = useMemo(
    () => resolveProjectCapabilities(manageableProject?.myRole),
    [manageableProject?.myRole],
  );
  const { canAccessSettings, canManageMembers, canDeleteProject } = access;

  const layoutQuery = useFamilyLayoutConfigQuery(
    mode === 'family' && targetProjectId && canAccessSettings
      ? targetProjectId
      : null,
  );
  const membersQuery = useProjectMembersQuery(targetProjectId, {
    enabled: mode === 'family' && Boolean(targetProjectId) && canAccessSettings,
  });
  const joinRequestsQuery = useProjectJoinRequestsQuery(targetProjectId, {
    enabled: mode === 'family' && Boolean(targetProjectId) && canManageMembers,
  });
  const censusPendingQuery = useCensusPendingCountQuery(
    targetProjectId,
    mode === 'family' && Boolean(targetProjectId) && canAccessSettings,
  );

  const personalTreeItems = useMemo<TreeItem[]>(
    () =>
      PERSONAL_NAV_ITEMS.map((item) => ({
        id: item.to,
        type: 'item',
        children: [],
        data: { name: item.label },
      })),
    [],
  );

  const memberCount = membersQuery.data?.items?.length;
  const pendingJoinCount = canManageMembers
    ? (joinRequestsQuery.data?.items?.length ?? 0)
    : 0;
  const pendingCensusCount = censusPendingQuery.data?.pendingCount ?? 0;

  const isProjectSettingsRoute =
    Boolean(targetProjectId) &&
    pathname === `/projects/${targetProjectId}/settings`;

  const activeFamilySection = resolveVisibleFamilyManagementSection(
    parseFamilyManagementSection(rawSearch.section),
    canDeleteProject,
  );
  const activePresetId = layoutQuery.data?.layoutConfig
    ? resolveBookStylePresetId(layoutQuery.data.layoutConfig)
    : 'modern_horizontal';
  const selectedPresetId =
    parseBookStylePresetId(rawSearch.preset) ?? activePresetId;
  const selectedFocus: GenerationSettingsFocus =
    parseGenerationSettingsFocus(rawSearch.focus) ?? DEFAULT_GENERATION_FOCUS;

  const basicTreeItems = useMemo<TreeItem[]>(
    () => [
      {
        id: 'info',
        type: 'item',
        children: [],
        data: { name: '家族信息' },
      },
      {
        id: 'style',
        type: 'folder',
        collapsed: !styleExpanded,
        data: { name: '体例设置' },
        children: BOOK_STYLE_PRESETS.map((preset) => ({
          id: `preset:${preset.id}`,
          type: 'item',
          children: [],
          data: { name: preset.name },
        })),
      },
      {
        id: 'settings',
        type: 'folder',
        collapsed: !settingsExpanded,
        data: { name: '生成设置' },
        children: GENERATION_SETTINGS_FOCUS_ITEMS.map((item) => ({
          id: `focus:${item.key}`,
          type: 'item',
          children: [],
          data: { name: item.label },
        })),
      },
    ],
    [styleExpanded, settingsExpanded],
  );

  const governanceTreeItems = useMemo<TreeItem[]>(
    () => [
      { id: 'members', type: 'item', children: [], data: { name: '家族成员' } },
      {
        id: 'requests',
        type: 'item',
        children: [],
        data: { name: '申请管理' },
      },
      { id: 'census', type: 'item', children: [], data: { name: '采丁管理' } },
    ],
    [],
  );

  const opsTreeItems = useMemo<TreeItem[]>(
    () => [
      {
        id: 'announcements',
        type: 'item',
        children: [],
        data: { name: '家族公告' },
      },
      { id: 'stats', type: 'item', children: [], data: { name: '数据统计' } },
    ],
    [],
  );

  if (mode === 'account') {
    return (
      <nav
        aria-label="个人设置导航"
        className="flex h-full flex-col overflow-y-auto px-2 py-2"
      >
        <StaticTree
          items={personalTreeItems}
          onItemsChange={NOOP_ITEMS_CHANGE}
          activeId={pathname}
          onSelect={(item) => {
            void navigate({ to: String(item.id) as PersonalRoutePath });
          }}
          getRowTestId={(item) =>
            `account-nav-${String(item.id).replace('/account/', '')}`
          }
          renderIcon={(item) => {
            const matched = PERSONAL_NAV_ITEMS.find(
              (nav) => nav.to === String(item.id),
            );
            const Icon = matched?.icon ?? User;
            return <Icon size={15} className="shrink-0" />;
          }}
        />
      </nav>
    );
  }

  const goToFamilySection = (section: FamilyManagementSection) => {
    if (!targetProjectId) return;
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId: targetProjectId },
      search: section === 'info' ? {} : { section },
    });
  };

  const goToPreset = (presetId: (typeof BOOK_STYLE_PRESETS)[number]['id']) => {
    if (!targetProjectId) return;
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId: targetProjectId },
      search: { section: 'style', preset: presetId },
    });
  };

  const goToGenerationFocus = (focus: GenerationSettingsFocus) => {
    if (!targetProjectId) return;
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId: targetProjectId },
      search: { section: 'settings', focus },
    });
  };

  const activeBasicId = !isProjectSettingsRoute
    ? null
    : activeFamilySection === 'info'
      ? 'info'
      : activeFamilySection === 'style'
        ? `preset:${selectedPresetId}`
        : activeFamilySection === 'settings'
          ? `focus:${selectedFocus}`
          : null;

  const activeSecondaryId = isProjectSettingsRoute ? activeFamilySection : null;

  const handleSelectBasicNode = (item: FlattenedItem) => {
    const id = String(item.id);
    if (id === 'info') {
      goToFamilySection('info');
      return;
    }
    if (id.startsWith('preset:')) {
      const presetId = id.slice(
        'preset:'.length,
      ) as (typeof BOOK_STYLE_PRESETS)[number]['id'];
      goToPreset(presetId);
      return;
    }
    if (id.startsWith('focus:')) {
      const focus = id.slice('focus:'.length) as GenerationSettingsFocus;
      goToGenerationFocus(focus);
    }
  };

  const handleToggleBasicFolder = (id: string) => {
    if (id === 'style') {
      setStyleExpanded((v) => !v);
    } else if (id === 'settings') {
      setSettingsExpanded((v) => !v);
    }
  };

  const renderBasicIcon = (item: FlattenedItem) => {
    if (item.type === 'folder') {
      return item.collapsed ? (
        <NocoFolderIcon size={16} tinted />
      ) : (
        <NocoFolderOpenIcon size={16} tinted />
      );
    }
    const id = String(item.id);
    if (id === 'info') return <FileText size={15} className="shrink-0" />;
    if (id.startsWith('preset:')) {
      return <BookOpen size={15} className="shrink-0" />;
    }
    if (id.startsWith('focus:')) {
      const focusKey = id.slice('focus:'.length);
      if (
        focusKey === 'cover' ||
        focusKey === 'cover_inside' ||
        focusKey === 'title_page' ||
        focusKey === 'copyright' ||
        focusKey === 'back_cover_inside' ||
        focusKey === 'back_cover'
      ) {
        return <BookOpen size={15} className="shrink-0" />;
      }
      if (focusKey === 'toc') {
        return <ListOrdered size={15} className="shrink-0" />;
      }
      if (focusKey === 'index') {
        return <Search size={15} className="shrink-0" />;
      }
      if (focusKey === 'lineage_tree') {
        return <LineageTreeIcon size={15} className="shrink-0" />;
      }
      if (focusKey === 'lineage_table') {
        return <TableProperties size={15} className="shrink-0" />;
      }
    }
    return <SlidersHorizontal size={15} className="shrink-0" />;
  };

  const renderBasicTrailing = (item: FlattenedItem) => {
    const id = String(item.id);
    if (!id.startsWith('preset:')) return null;
    const presetId = id.slice('preset:'.length);
    if (presetId !== activePresetId) return null;
    return (
      <span
        data-testid={`family-nav-preset-current-${presetId}`}
        className="shrink-0 rounded bg-[var(--surface-active)] px-1.5 py-0.5 text-[12px] font-medium leading-none text-accent-foreground"
      >
        当前
      </span>
    );
  };

  const getBasicRowTestId = (item: FlattenedItem) => {
    const id = String(item.id);
    if (id === 'style') return 'family-nav-group-style';
    if (id === 'settings') return 'family-nav-group-settings';
    if (id.startsWith('preset:')) {
      return `family-nav-preset-${id.slice('preset:'.length)}`;
    }
    if (id.startsWith('focus:')) {
      return `family-nav-focus-${id.slice('focus:'.length)}`;
    }
    return `family-nav-${id}`;
  };

  const renderSecondaryIcon = (item: FlattenedItem) => {
    switch (String(item.id)) {
      case 'members':
        return <Users size={15} className="shrink-0" />;
      case 'requests':
        return <Inbox size={15} className="shrink-0" />;
      case 'census':
        return <QrCode size={15} className="shrink-0" />;
      case 'announcements':
        return <Megaphone size={15} className="shrink-0" />;
      case 'stats':
        return <BarChart3 size={15} className="shrink-0" />;
      default:
        return <FileText size={15} className="shrink-0" />;
    }
  };

  const renderGovernanceTrailing = (item: FlattenedItem) => {
    const id = String(item.id);
    const badge =
      id === 'members'
        ? typeof memberCount === 'number'
          ? memberCount
          : undefined
        : id === 'requests'
          ? pendingJoinCount > 0
            ? pendingJoinCount
            : undefined
          : id === 'census'
            ? pendingCensusCount > 0
              ? pendingCensusCount
              : undefined
            : undefined;
    if (typeof badge !== 'number') return null;
    return (
      <span
        className={cn(
          'shrink-0 rounded-full px-1.5 py-0.5 text-[12px] font-semibold leading-none tabular-nums',
          id === 'requests' || id === 'census'
            ? 'bg-primary text-primary-foreground'
            : 'bg-muted text-muted-foreground',
        )}
      >
        {badge}
      </span>
    );
  };

  return (
    <nav
      aria-label="家族设置导航"
      className="flex h-full flex-col justify-between overflow-y-auto px-2 py-2"
    >
      <div className="space-y-3">
        {manageableProject && (
          <>
            <div>
              <div className="px-2 pb-1 text-[12px] font-medium text-muted-foreground">
                基础与配置
              </div>
              <StaticTree
                items={basicTreeItems}
                onItemsChange={NOOP_ITEMS_CHANGE}
                activeId={activeBasicId}
                collapsible
                canHaveChildren={(item) => item.type === 'folder'}
                onCollapse={handleToggleBasicFolder}
                onSelect={handleSelectBasicNode}
                renderIcon={renderBasicIcon}
                renderTrailing={renderBasicTrailing}
                getRowTestId={getBasicRowTestId}
              />
            </div>

            <div>
              <div className="px-2 pb-1 text-[12px] font-medium text-muted-foreground">
                成员与治理
              </div>
              <StaticTree
                items={governanceTreeItems}
                onItemsChange={NOOP_ITEMS_CHANGE}
                activeId={activeSecondaryId}
                onSelect={(item) =>
                  goToFamilySection(String(item.id) as FamilyManagementSection)
                }
                renderIcon={renderSecondaryIcon}
                renderTrailing={renderGovernanceTrailing}
                getRowTestId={(item) => `family-nav-${String(item.id)}`}
              />
            </div>

            <div>
              <div className="px-2 pb-1 text-[12px] font-medium text-muted-foreground">
                运营与数据
              </div>
              <StaticTree
                items={opsTreeItems}
                onItemsChange={NOOP_ITEMS_CHANGE}
                activeId={activeSecondaryId}
                onSelect={(item) =>
                  goToFamilySection(String(item.id) as FamilyManagementSection)
                }
                renderIcon={renderSecondaryIcon}
                getRowTestId={(item) => `family-nav-${String(item.id)}`}
              />
            </div>
          </>
        )}
      </div>

      {manageableProject && canDeleteProject && (
        <div className="mt-3 border-t border-border pt-2">
          <button
            type="button"
            data-testid="family-nav-danger"
            aria-current={
              isProjectSettingsRoute && activeFamilySection === 'danger'
                ? 'page'
                : undefined
            }
            onClick={() => goToFamilySection('danger')}
            className={cn(
              'flex h-7 w-full items-center gap-2 rounded-md pl-2 pr-1 text-left text-[13px] leading-[18px] transition-colors duration-150 cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isProjectSettingsRoute && activeFamilySection === 'danger'
                ? 'bg-destructive/10 font-semibold text-destructive'
                : 'font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
            )}
          >
            <Trash2 size={15} className="shrink-0" aria-hidden="true" />
            <span className="truncate">删除家族</span>
          </button>
        </div>
      )}
    </nav>
  );
};
