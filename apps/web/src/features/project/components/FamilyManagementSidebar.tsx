import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileText,
  Inbox,
  KeyRound,
  Lock,
  Megaphone,
  Palette,
  QrCode,
  SlidersHorizontal,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { cn } from '@/lib/utils';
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

interface PersonalNavItem {
  to:
    | '/account/profile'
    | '/account/privacy'
    | '/account/security'
    | '/account/preferences';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface FamilyFlatNavItem {
  key: Exclude<FamilyManagementSection, 'danger' | 'style' | 'settings'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

const PERSONAL_NAV_ITEMS: readonly PersonalNavItem[] = [
  { to: '/account/profile', label: '个人资料', icon: User },
  { to: '/account/privacy', label: '隐私设置', icon: Lock },
  { to: '/account/security', label: '账号安全', icon: KeyRound },
  { to: '/account/preferences', label: '外观与偏好', icon: Palette },
];

/**
 * 家族管理 / 个人设置业务侧边栏（ADR-0143、ADR-0157、ADR-0180、ADR-0194）：
 * - `mode="account"`：仅承载个人设置 4 项，不混入家族管理；
 * - `mode="family"`：承载纯家族管理，支持二级目录：
 *   家族信息 → 体例设置（5 套标准体例）→ 生成设置（样式 / 字体 / 检索表 / 世系图 / 世系表）。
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

  if (mode === 'account') {
    return (
      <nav
        aria-label="个人设置导航"
        className="flex h-full flex-col overflow-y-auto px-2.5 py-3"
      >
        <div className="space-y-1">
          {PERSONAL_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive
                    ? 'bg-primary/10 font-medium text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    );
  }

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
  const selectedPresetId = parseBookStylePresetId(rawSearch.preset) ?? activePresetId;
  const selectedFocus: GenerationSettingsFocus =
    parseGenerationSettingsFocus(rawSearch.focus) ?? DEFAULT_GENERATION_FOCUS;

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

  const secondaryGroups: Array<{ label: string; items: FamilyFlatNavItem[] }> = [
    {
      label: '成员与治理',
      items: [
        {
          key: 'members',
          label: '家族成员',
          icon: Users,
          badge: typeof memberCount === 'number' ? memberCount : undefined,
        },
        {
          key: 'requests',
          label: '申请管理',
          icon: Inbox,
          badge: pendingJoinCount > 0 ? pendingJoinCount : undefined,
        },
        {
          key: 'census',
          label: '采丁管理',
          icon: QrCode,
          badge: pendingCensusCount > 0 ? pendingCensusCount : undefined,
        },
      ],
    },
    {
      label: '运营与数据',
      items: [
        { key: 'announcements', label: '家族公告', icon: Megaphone },
        { key: 'stats', label: '数据统计', icon: BarChart3 },
      ],
    },
  ];

  const isInfoActive = isProjectSettingsRoute && activeFamilySection === 'info';
  const isStyleSection = isProjectSettingsRoute && activeFamilySection === 'style';
  const isSettingsSection =
    isProjectSettingsRoute && activeFamilySection === 'settings';

  return (
    <nav
      aria-label="家族设置导航"
      className="flex h-full flex-col justify-between overflow-y-auto px-2.5 py-3"
    >
      <div className="space-y-4">
        {manageableProject && (
          <>
            {/* 基础与配置（含二级目录） */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 px-2.5 pb-0.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  基础与配置
                </span>
                <span className="max-w-[110px] truncate rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                  {manageableProject.name}
                </span>
              </div>

              <button
                type="button"
                aria-current={isInfoActive ? 'page' : undefined}
                onClick={() => goToFamilySection('info')}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isInfoActive
                    ? 'bg-primary/10 font-medium text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">家族信息</span>
              </button>

              {/* 二级目录：体例设置 */}
              <div data-testid="family-nav-group-style" className="space-y-0.5">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    data-testid="family-nav-style-toggle"
                    aria-expanded={styleExpanded}
                    onClick={() => setStyleExpanded((v) => !v)}
                    className="flex h-8 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                    aria-label={styleExpanded ? '收起体例设置' : '展开体例设置'}
                  >
                    {styleExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="family-nav-style-btn"
                    onClick={() => {
                      setStyleExpanded(true);
                      goToPreset(activePresetId);
                    }}
                    className={cn(
                      'flex flex-1 min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] transition-colors cursor-pointer',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isStyleSection
                        ? 'font-medium text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">体例设置</span>
                  </button>
                </div>

                {styleExpanded && (
                  <div className="ml-6 space-y-0.5 border-l border-border/70 pl-2">
                    {BOOK_STYLE_PRESETS.map((preset) => {
                      const isCurrentFamilyPreset = preset.id === activePresetId;
                      const isSelected =
                        isStyleSection && selectedPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`family-nav-preset-${preset.id}`}
                          aria-current={isSelected ? 'page' : undefined}
                          onClick={() => goToPreset(preset.id)}
                          className={cn(
                            'flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isSelected
                              ? 'bg-primary/10 font-medium text-primary'
                              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                          )}
                        >
                          <span className="truncate">{preset.name}</span>
                          {isCurrentFamilyPreset && (
                            <span
                              data-testid={`family-nav-preset-current-${preset.id}`}
                              className="shrink-0 rounded bg-primary/12 px-1.5 py-0.5 text-[10px] font-medium leading-none text-primary"
                            >
                              当前
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 二级目录：生成设置 */}
              <div data-testid="family-nav-group-settings" className="space-y-0.5">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    data-testid="family-nav-settings-toggle"
                    aria-expanded={settingsExpanded}
                    onClick={() => setSettingsExpanded((v) => !v)}
                    className="flex h-8 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                    aria-label={settingsExpanded ? '收起生成设置' : '展开生成设置'}
                  >
                    {settingsExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="family-nav-settings-btn"
                    onClick={() => {
                      setSettingsExpanded(true);
                      goToGenerationFocus(selectedFocus);
                    }}
                    className={cn(
                      'flex flex-1 min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] transition-colors cursor-pointer',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSettingsSection
                        ? 'font-medium text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    <SlidersHorizontal
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">生成设置</span>
                  </button>
                </div>

                {settingsExpanded && (
                  <div className="ml-6 space-y-0.5 border-l border-border/70 pl-2">
                    {GENERATION_SETTINGS_FOCUS_ITEMS.map((item) => {
                      const isSelected =
                        isSettingsSection && selectedFocus === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          data-testid={`family-nav-focus-${item.key}`}
                          aria-current={isSelected ? 'page' : undefined}
                          onClick={() => goToGenerationFocus(item.key)}
                          className={cn(
                            'flex w-full items-center rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isSelected
                              ? 'bg-primary/10 font-medium text-primary'
                              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                          )}
                        >
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {secondaryGroups.map((group) => (
              <div key={group.label} className="space-y-1">
                <div className="px-2.5 pb-0.5 text-[11px] font-medium text-muted-foreground">
                  {group.label}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    isProjectSettingsRoute && activeFamilySection === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => goToFamilySection(item.key)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors cursor-pointer',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isActive
                          ? 'bg-primary/10 font-medium text-primary'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && (
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                            item.key === 'requests' || item.key === 'census'
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-muted-foreground',
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </>
        )}
      </div>

      {manageableProject && canDeleteProject && (
        <div className="mt-4 border-t border-border pt-3">
          <button
            type="button"
            aria-current={
              isProjectSettingsRoute && activeFamilySection === 'danger'
                ? 'page'
                : undefined
            }
            onClick={() => goToFamilySection('danger')}
            className={cn(
              'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isProjectSettingsRoute && activeFamilySection === 'danger'
                ? 'bg-destructive/10 font-medium text-destructive'
                : 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
            )}
          >
            <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">删除家族</span>
          </button>
        </div>
      )}
    </nav>
  );
};
