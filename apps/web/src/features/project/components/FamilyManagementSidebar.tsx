import React, { useMemo } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { FileText, Trash2, UserCheck, Users } from 'lucide-react';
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

  const primaryItems: Array<{
    key: Exclude<FamilyManagementSection, 'danger'>;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeTone?: 'muted' | 'amber';
  }> = [
    {
      key: 'info',
      label: '家族信息',
      icon: FileText,
    },
    {
      key: 'collaborators',
      label: '协作管理',
      icon: Users,
      badge: typeof memberCount === 'number' ? memberCount : undefined,
      badgeTone: 'muted',
    },
    {
      key: 'clan',
      label: '族人管理',
      icon: UserCheck,
      badge: pendingJoinCount > 0 ? pendingJoinCount : undefined,
      badgeTone: 'amber',
    },
  ];

  return (
    <nav
      aria-label="家族管理导航"
      className="flex h-full flex-col justify-between overflow-y-auto px-2.5 py-3"
    >
      <div className="space-y-1">
        {primaryItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => goToSection(item.key)}
              className={cn(
                'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                isActive
                  ? 'bg-[var(--surface-active)] font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground',
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && (
                <span
                  className={cn(
                    'shrink-0 rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums',
                    item.badgeTone === 'amber'
                      ? 'bg-amber-500/15 font-medium text-amber-700 dark:text-amber-400'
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

      {canDeleteProject && (
        <div className="mt-4 border-t border-border/70 pt-3">
          <button
            type="button"
            aria-current={activeSection === 'danger' ? 'page' : undefined}
            onClick={() => goToSection('danger')}
            className={cn(
              'flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              activeSection === 'danger'
                ? 'bg-destructive/10 font-medium text-destructive'
                : 'text-destructive/80 hover:bg-destructive/10 hover:text-destructive',
            )}
          >
            <Trash2 className="h-4 w-4 shrink-0" />
            <span className="truncate">删除家族</span>
          </button>
        </div>
      )}
    </nav>
  );
};
