import { useMemo } from 'react';
import { Link, Outlet } from '@tanstack/react-router';
import { resolveProjectCapabilities } from '@yunpu/shared';
import { cn } from '@/lib/utils';
import { useVisibleProjectsQuery } from '@/features/dashboard/queries';
import type { FamilyManagementSection } from '@/features/project/familyManagementSection';

const personalNavItems = [
  { to: '/account/profile', label: '个人资料' },
  { to: '/account/privacy', label: '隐私设置' },
  { to: '/account/security', label: '账号安全' },
  { to: '/account/preferences', label: '外观与偏好' },
] as const;

const familyNavItems: ReadonlyArray<{
  section: FamilyManagementSection;
  label: string;
  ownerOnly?: boolean;
}> = [
  { section: 'info', label: '家族信息' },
  { section: 'members', label: '家族成员' },
  { section: 'requests', label: '申请管理' },
  { section: 'collaborators', label: '协作管理' },
  { section: 'announcements', label: '家族公告' },
  { section: 'stats', label: '数据统计' },
  { section: 'danger', label: '删除家族', ownerOnly: true },
];

/**
 * 统一「我的设置」共享骨架（ADR-0030 + ADR-0143 §1）：
 * 左侧固定呈现「个人设置」（无家族时亦独立可用），当存在可管理的家族时在下方呈现「家族管理」7 大分区直达入口，
 * 与微信小程序「我的」页保持一致的双区块心智结构。
 */
export function AccountSettingsLayout() {
  const projectsQuery = useVisibleProjectsQuery();

  const manageableProject = useMemo(() => {
    const items = projectsQuery.data?.items ?? [];
    return (
      items.find((p) => resolveProjectCapabilities(p.myRole).canAccessSettings) ??
      null
    );
  }, [projectsQuery.data?.items]);

  const canDeleteManageable = manageableProject
    ? resolveProjectCapabilities(manageableProject.myRole).canDeleteProject
    : false;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-7 md:px-6">
      <header className="mb-6">
        <h1 className="yp-h1 text-foreground">我的设置</h1>
        <p className="mt-1 text-[14px] text-muted-foreground">
          统一管理个人资料、隐私与账号安全，以及当前家族的管理配置。
        </p>
      </header>

      <div className="flex flex-col gap-6 md:flex-row md:gap-8">
        <nav
          aria-label="我的设置导航"
          className="no-scrollbar -mx-4 flex flex-col gap-4 overflow-x-auto px-4 md:mx-0 md:w-[216px] md:shrink-0 md:overflow-visible md:px-0"
        >
          <div className="flex flex-row gap-1 md:flex-col md:gap-0.5">
            <div className="hidden px-3 pb-1 text-[11px] font-medium text-muted-foreground md:block">
              个人设置
            </div>
            {personalNavItems.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                activeProps={{ 'aria-current': 'page' }}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-[14px] text-muted-foreground outline-none transition-colors',
                  'hover:bg-accent hover:text-foreground',
                  'focus-visible:ring-2 focus-visible:ring-ring/50',
                  'data-[status=active]:bg-primary/10 data-[status=active]:font-medium data-[status=active]:text-primary',
                )}
              >
                {label}
              </Link>
            ))}
          </div>

          {manageableProject && (
            <div className="hidden border-t border-border pt-3 md:flex md:flex-col md:gap-0.5">
              <div className="flex items-center justify-between gap-2 px-3 pb-1">
                <span className="text-[11px] font-medium text-muted-foreground">
                  家族管理
                </span>
                <span className="max-w-[110px] truncate text-[11px] text-muted-foreground">
                  {manageableProject.name}
                </span>
              </div>
              {familyNavItems
                .filter((item) => !item.ownerOnly || canDeleteManageable)
                .map(({ section, label, ownerOnly }) => (
                  <Link
                    key={section}
                    to="/projects/$projectId/settings"
                    params={{ projectId: manageableProject.id }}
                    search={section === 'info' ? {} : { section }}
                    className={cn(
                      'shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-[14px] outline-none transition-colors',
                      'focus-visible:ring-2 focus-visible:ring-ring/50',
                      ownerOnly
                        ? 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {label}
                  </Link>
                ))}
            </div>
          )}
        </nav>

        <div className="min-w-0 flex-1 md:max-w-2xl">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
