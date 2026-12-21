import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Inbox,
  Link2,
  Megaphone,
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
  isClanManagementSection,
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

  const [clanFolderOpen, setClanFolderOpen] = useState(true);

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
  const isClanChildActive = isClanManagementSection(activeSection);

  const goToSection = (section: FamilyManagementSection) => {
    void navigate({
      to: '/projects/$projectId/settings',
      params: { projectId },
      search: section === 'info' ? {} : { section },
    });
  };

  const topItems: Array<{
    key: 'info' | 'collaborators';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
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
    },
  ];

  const clanChildren: Array<{
    key: 'clan-requests' | 'clan-bindings';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      key: 'clan-requests',
      label: '族人申请',
      icon: Inbox,
      badge: pendingJoinCount > 0 ? pendingJoinCount : undefined,
    },
    {
      key: 'clan-bindings',
      label: '族人绑定',
      icon: Link2,
    },
  ];

  return (
    <nav
      aria-label="家族管理导航"
      className="flex h-full flex-col justify-between overflow-y-auto px-2.5 py-3"
    >
      <div className="space-y-1">
        {topItems.map((item) => {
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
                <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[11px] leading-none tabular-nums text-muted-foreground">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        {/* 文件夹：族人管理（下挂 族人申请 / 族人绑定） */}
        <div className="space-y-0.5 pt-0.5">
          <button
            type="button"
            aria-expanded={clanFolderOpen}
            aria-controls="family-management-clan-folder"
            onClick={() => setClanFolderOpen((open) => !open)}
            className={cn(
              'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              isClanChildActive && !clanFolderOpen
                ? 'bg-[var(--surface-active)] font-medium text-foreground'
                : 'text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground',
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {clanFolderOpen ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
              )}
              {clanFolderOpen ? (
                <FolderOpen className="h-4 w-4 shrink-0" />
              ) : (
                <Folder className="h-4 w-4 shrink-0" />
              )}
              <span className="truncate">族人管理</span>
            </span>
            {!clanFolderOpen && pendingJoinCount > 0 && (
              <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-amber-700 dark:text-amber-400">
                {pendingJoinCount}
              </span>
            )}
          </button>

          {clanFolderOpen && (
            <div
              id="family-management-clan-folder"
              className="ml-3.5 space-y-0.5 border-l border-border/70 pl-2"
            >
              {clanChildren.map((child) => {
                const Icon = child.icon;
                const isActive = activeSection === child.key;
                return (
                  <button
                    key={child.key}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => goToSection(child.key)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      isActive
                        ? 'bg-[var(--surface-active)] font-medium text-foreground'
                        : 'text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{child.label}</span>
                    </span>
                    {typeof child.badge === 'number' && (
                      <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-amber-700 dark:text-amber-400">
                        {child.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {canDeleteProject && (
        <div className="mt-4 space-y-1 border-t border-border/70 pt-3">
          <button
            type="button"
            aria-current={activeSection === 'announcements' ? 'page' : undefined}
            onClick={() => goToSection('announcements')}
            className={cn(
              'flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              activeSection === 'announcements'
                ? 'bg-[var(--surface-active)] font-medium text-foreground'
                : 'text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground',
            )}
          >
            <Megaphone className="h-4 w-4 shrink-0" />
            <span className="truncate">家族公告</span>
          </button>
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
