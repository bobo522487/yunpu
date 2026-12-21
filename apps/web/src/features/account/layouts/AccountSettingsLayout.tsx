import { Outlet, useLocation } from '@tanstack/react-router';

const ACCOUNT_PAGE_TITLES: Record<string, string> = {
  '/account/profile': '个人资料',
  '/account/privacy': '隐私设置',
  '/account/security': '账号安全',
  '/account/preferences': '外观与偏好',
};

/**
 * 统一「我的设置」个人设置内容画布（ADR-0030 + ADR-0143）：
 * 导航已统一收敛至左侧业务侧边栏（ProjectSidebar -> FamilyManagementSidebar），
 * 主内容区与家族管理采用完全一致的滚动容器与页头节奏。
 */
export function AccountSettingsLayout() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const pageTitle = ACCOUNT_PAGE_TITLES[pathname] ?? '我的设置';

  return (
    <div className="flex-1 h-full overflow-y-auto bg-background">
      <div className="mx-auto max-w-3xl px-6 py-8 md:px-10">
        <header className="mb-7 border-b border-border pb-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              {pageTitle}
            </h1>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              个人设置
            </span>
          </div>
        </header>

        <Outlet />
      </div>
    </div>
  );
}
