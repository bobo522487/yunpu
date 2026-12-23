import React, { useMemo } from 'react';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import {
  BarChart3,
  BookOpen,
  FileText,
  Inbox,
  KeyRound,
  Lock,
  Megaphone,
  Palette,
  QrCode,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { cn } from '@/lib/utils';
import { useCensusPendingCountQuery } from '@/features/census/queries';
import {
  useProjectJoinRequestsQuery,
  useProjectMembersQuery,
  useProjectQuery,
  useVisibleProjectsQuery,
} from '../../dashboard/queries';
import {
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
  type FamilyManagementSection,
} from '../familyManagementSection';

interface FamilyManagementSidebarProps {
  projectId: string;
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

interface FamilyNavItem {
  key: Exclude<FamilyManagementSection, 'danger'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface FamilyNavGroup {
  label: string;
  items: FamilyNavItem[];
}

const PERSONAL_NAV_ITEMS: readonly PersonalNavItem[] = [
  { to: '/account/profile', label: '个人资料', icon: User },
  { to: '/account/privacy', label: '隐私设置', icon: Lock },
  { to: '/account/security', label: '账号安全', icon: KeyRound },
  { to: '/account/preferences', label: '外观与偏好', icon: Palette },
];

/**
 * 统一「我的设置」业务侧边栏（ADR-0143、ADR-0157、ADR-0180）：
 * - 上段固定展示「个人设置」，无家族时亦可用；
 * - 下段在存在可管理家族（owner/editor）时展示「家族管理」三语义分组 + 底部危险区（仅 owner 可见）；
 * - 采丁管理（ADR-0180）归口至「入族与审批」分组下，与申请管理并列。
 */
export const FamilyManagementSidebar: React.FC<
  FamilyManagementSidebarProps
> = ({ projectId }) => {
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const rawSection = useLocation({
    select: (location) =>
      (location.search as Record<string, unknown> | undefined)?.section,
  });

  const activeProjectQuery = useProjectQuery(projectId || null);
  const activeCanManage = resolveProjectCapabilities(
    activeProjectQuery.data?.myRole,
  ).canAccessSettings;
  const visibleProjectsQuery = useVisibleProjectsQuery({
    enabled: !projectId || (!activeProjectQuery.isPending && !activeCanManage),
  });

  const manageableProject = useMemo(() => {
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
  }, [activeProjectQuery.data, visibleProjectsQuery.data?.items]);

  const targetProjectId = manageableProject?.id ?? '';
  const access = useMemo(
    () => resolveProjectCapabilities(manageableProject?.myRole),
    [manageableProject?.myRole],
  );
  const { canAccessSettings, canManageMembers, canDeleteProject } = access;

  const membersQuery = useProjectMembersQuery(targetProjectId, {
    enabled: Boolean(targetProjectId) && canAccessSettings,
  });
  const joinRequestsQuery = useProjectJoinRequestsQuery(targetProjectId, {
    enabled: Boolean(targetProjectId) && canManageMembers,
  });
  const censusPendingQuery = useCensusPendingCountQuery(
    targetProjectId,
    Boolean(targetProjectId) && canAccessSettings,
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
    parseFamilyManagementSection(rawSection),
    canDeleteProject,
  );

  const goToFamilySection = (section: FamilyManagementSection) => {
    if (!targetProjectId) return;
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId: targetProjectId },
      search: section === 'info' ? {} : { section },
    });
  };

  const familyGroups: FamilyNavGroup[] = [
    {
      label: '基础与成员',
      items: [
        { key: 'info', label: '家族信息', icon: FileText },
        { key: 'settings', label: '家族设置', icon: BookOpen },
        {
          key: 'members',
          label: '家族成员',
          icon: Users,
          badge: typeof memberCount === 'number' ? memberCount : undefined,
        },
      ],
    },
    {
      label: '入族与审批',
      items: [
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

  return (
    <nav
      aria-label="我的设置导航"
      className="flex h-full flex-col justify-between overflow-y-auto px-2.5 py-3"
    >
      <div className="space-y-4">
        {/* 个人设置（始终可见） */}
        <div className="space-y-1">
          <div className="px-2.5 pb-0.5 text-[11px] font-medium text-muted-foreground">
            个人设置
          </div>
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

        {/* 家族管理 */}
        {manageableProject && (
          <div className="space-y-4 border-t border-border pt-4">
            <div className="flex items-center justify-between gap-2 px-2.5">
              <span className="text-[11px] font-semibold text-foreground">
                家族管理
              </span>
              <span className="max-w-[120px] truncate rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                {manageableProject.name}
              </span>
            </div>

            {familyGroups.map((group) => (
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
          </div>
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
