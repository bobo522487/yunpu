import { Link, Outlet } from '@tanstack/react-router'
import { cn } from '@/lib/utils'

const navItems = [
  { to: '/account/profile', label: '个人资料' },
  { to: '/account/privacy', label: '隐私设置' },
  { to: '/account/security', label: '账号安全' },
  { to: '/account/preferences', label: '外观与偏好' },
] as const

/**
 * 个人设置的共享骨架：标题 + 作用域副标题 + 导航 + 内容出口。
 * 桌面端左侧 200px 纵向导航，移动端退化为顶部横向可滚动 Tab。
 */
export function AccountSettingsLayout() {
  return (
    <div className='mx-auto w-full max-w-5xl px-4 py-7 md:px-6'>
      <header className='mb-6'>
        <h1 className='yp-h1 text-foreground'>个人设置</h1>
        <p className='mt-1 text-[14px] text-muted-foreground'>
          管理你的个人账号资料、隐私可见范围、登录安全与界面外观偏好。
        </p>
      </header>

      <div className='flex flex-col gap-6 md:flex-row md:gap-8'>
        <nav
          aria-label='个人设置导航'
          className='no-scrollbar -mx-4 flex min-h-11 flex-row gap-1 overflow-x-auto px-4 md:mx-0 md:w-[200px] md:shrink-0 md:flex-col md:gap-0.5 md:overflow-visible md:px-0'
        >
          {navItems.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              activeProps={{ 'aria-current': 'page' }}
              className={cn(
                'shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-[14px] text-muted-foreground outline-none transition-colors',
                'hover:bg-accent hover:text-foreground',
                'focus-visible:ring-2 focus-visible:ring-ring/50',
                'data-[status=active]:bg-accent data-[status=active]:text-foreground'
              )}
            >
              {label}
            </Link>
          ))}
        </nav>

        <div className='min-w-0 flex-1 md:max-w-2xl'>
          <Outlet />
        </div>
      </div>
    </div>
  )
}
