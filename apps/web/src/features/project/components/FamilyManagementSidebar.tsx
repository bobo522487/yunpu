import React, { useMemo } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  BarChart3,
  FileText,
  Inbox,
  Megaphone,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { cn } from '@/lib/utils';
import {
  useProjectJoinRequestsQuery,
  useProjectMembersQuery,
  useProjectQuery,
} from '../../dashboard/queries';
import {
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
  type FamilyManagementSection,
} from '../familyManagementSection';

interface FamilyManagementSidebarProps {
  projectId: string;
}

interface SidebarNavItem {
  key: Exclude<FamilyManagementSection, 'danger'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface SidebarNavGroup {
  label: string;
  items: SidebarNavItem[];
}

/**
 * 家族管理左侧三段式扁平导航（ADR-0143 §2、ADR-0085 语义令牌）：
 * - 基础与成员：家族信息、家族成员
 * - 入族与协作：申请管理（待审批角标）、协作管理
 * - 运营与数据：家族公告、数据统计
 * - 底部危险区：删除家族（仅族长可见）
 */
export const FamilyManagementSidebar: React.FC<
  FamilyManagementSidebarProps
> = ({ projectId }) => {
  const navigate = useNavigate();
  const rawSection = useLocation({
    select: (location) =>
      (location.search as Record<string, unknown> | undefined)?.section,
  });

  const projectQuery = useProjectQuery(projectId);
  const access = useMemo(
    () => resolveProjectCapabilities(projectQuery.data?.myRole),
    [projectQuery.data?.myRole],
  );
  const { canManageMembers, canDeleteProject } = access;

  const membersQuery = useProjectMembersQuery(projectId);
  const joinRequestsQuery = useProjectJoinRequestsQuery(projectId, {
    enabled: canManageMembers,
  });

  const memberCount = membersQuery.data?.items?.length;
  const pendingJoinCount = canManageMembers
    ? (joinRequestsQuery.data?.items?.length ?? 0)
    : 0;

  const activeSection = resolveVisibleFamilyManagementSection(
    parseFamilyManagementSection(rawSection),
    canDeleteProject,
  );

  const goToSection = (section: FamilyManagementSection) => {
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId },
      search: section === 'info' ? {} : { section },
    });
  };

  const groups: SidebarNavGroup[] = [
    {
      label: '基础与成员',
      items: [
        { key: 'info', label: '家族信息', icon: FileText },
        {
          key: 'members',
          label: '家族成员',
          icon: Users,
          badge: typeof memberCount === 'number' ? memberCount : undefined,
        },
      ],
    },
    {
      label: '入族与协作',
      items: [
        {
          key: 'requests',
          label: '申请管理',
          icon: Inbox,
          badge: pendingJoinCount > 0 ? pendingJoinCount : undefined,
        },
        { key: 'collaborators', label: '协作管理', icon: ShieldCheck },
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
      aria-label="家族管理导航"
      className="flex h-full flex-col justify-between overflow-y-auto px-2.5 py-3"
    >
      <div className="space-y-4">
        {groups.map((group) => (
          <div key={group.label} className="space-y-1">
            <div className="px-2.5 pb-0.5 text-[11px] font-medium text-muted-foreground">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => goToSection(item.key)}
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
                        item.key === 'requests'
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

      {canDeleteProject && (
        <div className="mt-4 border-t border-border pt-3">
          <button
            type="button"
            aria-current={activeSection === 'danger' ? 'page' : undefined}
            onClick={() => goToSection('danger')}
            className={cn(
              'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              activeSection === 'danger'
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
