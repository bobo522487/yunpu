import { Fragment, useRef } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import { resolveProjectCapabilities } from '@yunpu/shared'
import { cn } from '@/lib/utils'
import { railItems } from './project-mini-rail-items'
import { useProjectQuery } from '@/features/dashboard/queries'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { useSlidingIndicator } from '@/hooks/useSlidingIndicator'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

export const PROJECT_MINI_RAIL_WIDTH = 56

type ProjectMiniRailProps = {
  /** 当前工作台激活的「当前家族」ID；0 家族时为空字符串。 */
  projectId: string
}

/**
 * 云谱品牌徽标（32×32px，置于 56px 迷你图标轨顶部 48px 槽位，参照 NocoDB 左上角纯品牌 Logo）。
 */
function YunpuBrandLogo() {
  return (
    <span
      data-testid='nc-mini-sidebar-brand-logo'
      className='flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs'
    >
      <svg
        width='20'
        height='20'
        viewBox='0 0 24 24'
        fill='none'
        xmlns='http://www.w3.org/2000/svg'
        aria-hidden='true'
      >
        {/* 顶部祖源节点 */}
        <circle cx='12' cy='5.5' r='2.25' fill='currentColor' />
        {/* 主干与双支世系连线 */}
        <path
          d='M12 7.75V12M12 12H6.5V15.5M12 12H17.5V15.5M12 12V16'
          stroke='currentColor'
          strokeWidth='2'
          strokeLinecap='round'
          strokeLinejoin='round'
        />
        {/* 下级三房节点 */}
        <circle cx='6.5' cy='17.75' r='2' fill='currentColor' />
        <circle cx='12' cy='18.25' r='2' fill='currentColor' />
        <circle cx='17.5' cy='17.75' r='2' fill='currentColor' />
      </svg>
    </span>
  )
}

export function ProjectMiniRail({ projectId }: ProjectMiniRailProps) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const { data: activeProject } = useProjectQuery(projectId || null)
  const navRef = useRef<HTMLElement>(null)

  const segments = pathname.split('/').filter(Boolean)
  const section =
    segments[0] === 'projects' && segments[1] ? (segments[2] ?? 'home') : ''
  const activeKey = section
  const canAccessSettings = activeProject
    ? resolveProjectCapabilities(activeProject.myRole).canAccessSettings
    : !projectId
  const visibleRailItems = railItems.filter((item) =>
    item.key === 'settings' && projectId ? canAccessSettings : true
  )

  const indicator = useSlidingIndicator({
    containerRef: navRef,
    activeKey,
  })

  const renderNavItem = (item: (typeof railItems)[number]) => {
    const Icon = item.icon
    const active = activeKey === item.key
    const disabled = item.requiresProject && !projectId
    const showSettingsDivider = item.key === 'settings'

    const content = disabled ? (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type='button'
            disabled
            aria-label={item.accessibleLabel}
            data-nav-key={item.key}
            data-testid={`nc-mini-sidebar-${item.key}`}
            className='flex w-[48px] shrink-0 cursor-not-allowed flex-col items-center justify-center gap-1 py-0.5 text-muted-foreground/40'
          >
            <span
              data-slot='rail-icon'
              className='flex h-8 w-8 items-center justify-center rounded-lg'
            >
              <Icon className='h-[18px] w-[18px]' strokeWidth={1.7} aria-hidden='true' />
            </span>
            <span data-slot='rail-label' className='text-[12px] leading-none font-medium'>
              {item.label}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side='right' sideOffset={8}>
          请先创建或加入家族
        </TooltipContent>
      </Tooltip>
    ) : (
      <Link
        to={item.to.replace(':projectId', projectId)}
        activeOptions={{ exact: item.key === 'home' }}
        title={item.accessibleLabel}
        aria-label={item.accessibleLabel}
        aria-current={active ? 'page' : undefined}
        data-nav-key={item.key}
        data-testid={`nc-mini-sidebar-${item.key}`}
        className='group relative flex w-[48px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg py-0.5 transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
      >
        <span
          data-slot='rail-icon'
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-[var(--motion-fast)]',
            active
              ? 'bg-[var(--surface-active)] text-accent-foreground'
              : 'text-muted-foreground group-hover:bg-[var(--surface-hover)] group-hover:text-foreground'
          )}
        >
          <Icon
            className='h-[18px] w-[18px]'
            strokeWidth={active ? 2 : 1.7}
            aria-hidden='true'
          />
        </span>
        <span
          data-slot='rail-label'
          className={cn(
            'text-[12px] leading-none transition-colors duration-[var(--motion-fast)]',
            active
              ? 'font-semibold text-accent-foreground'
              : 'font-medium text-muted-foreground group-hover:text-foreground'
          )}
        >
          {item.label}
        </span>
      </Link>
    )

    return (
      <Fragment key={item.key}>
        {showSettingsDivider && (
          <div
            role='separator'
            data-testid='nc-mini-rail-settings-divider'
            className='my-0.5 h-px w-8 shrink-0 bg-border'
          />
        )}
        {content}
      </Fragment>
    )
  }

  return (
    <aside
      data-testid='nc-mini-sidebar-v2'
      data-panel='mini-rail'
      className='flex h-full w-[56px] shrink-0 flex-col items-center border-r border-border bg-[var(--surface-rail)] select-none'
    >
      <div className='flex h-12 w-full shrink-0 items-center justify-center border-b border-border'>
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to={projectId ? '/projects/$projectId' : '/projects'}
              params={projectId ? { projectId } : undefined}
              activeOptions={{ exact: true }}
              activeProps={{ 'aria-current': undefined }}
              aria-label='云谱 · 返回工作台首页'
              data-testid='nc-mini-sidebar-current-family'
              className='flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 hover:bg-[var(--surface-hover)] focus-visible:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
            >
              <YunpuBrandLogo />
            </Link>
          </TooltipTrigger>
          <TooltipContent side='right' sideOffset={8}>
            云谱 · 返回工作台首页
          </TooltipContent>
        </Tooltip>
      </div>

      <nav
        ref={navRef}
        aria-label='业务工作台导航'
        data-testid='nc-mini-rail-nav'
        className='no-scrollbar relative flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto px-1 py-2.5'
      >
        {indicator.height > 0 && (
          <span
            aria-hidden='true'
            data-testid='nc-mini-rail-indicator'
            data-animated={indicator.animated}
            className='pointer-events-none absolute top-0 left-0 z-10 w-[4px] rounded-r-[3px]'
            style={{
              height: `${indicator.height}px`,
              transform: `translateY(${indicator.y}px)`,
              backgroundColor: 'var(--sidebar-indicator)',
              transitionProperty: indicator.animated
                ? 'transform, height'
                : 'none',
              transitionDuration: indicator.animated
                ? 'var(--motion-normal)'
                : '0s',
              transitionTimingFunction: 'var(--ease-motion-spring)',
            }}
          />
        )}

        <div className='flex w-full flex-col items-center gap-2'>
          {visibleRailItems.map(renderNavItem)}
        </div>
      </nav>

      <div className='flex w-full shrink-0 items-center justify-center border-t border-border py-2'>
        <ProfileDropdown />
      </div>
    </aside>
  )
}
