import { useRef } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import { resolveProjectCapabilities } from '@yunpu/shared'
import { cn } from '@/lib/utils'
import { railItems } from './project-mini-rail-items'
import { useFamilyLayoutConfigQuery, useProjectQuery } from '@/features/dashboard/queries'
import { FamilyIcon } from '@/components/common/FamilyIcon'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { useSlidingIndicator } from '@/hooks/useSlidingIndicator'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

type ProjectMiniRailProps = {
  /** 当前工作台激活的「当前家族」ID；0 家族时为空字符串。 */
  projectId: string
}

export function ProjectMiniRail({ projectId }: ProjectMiniRailProps) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const { data: activeProject } = useProjectQuery(projectId || null)
  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(projectId || null)
  const iconProject = activeProject
    ? {
        ...activeProject,
        ...(familyLayoutRecord?.layoutConfig
          ? { defaultLayoutConfig: familyLayoutRecord.layoutConfig }
          : {}),
      }
    : null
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

    if (disabled) {
      return (
        <Tooltip key={item.key}>
          <TooltipTrigger asChild>
            <button
              type='button'
              disabled
              aria-label={item.accessibleLabel}
              data-nav-key={item.key}
              data-testid={`nc-mini-sidebar-${item.key}`}
              className='flex h-14 w-[58px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-lg border border-transparent font-semibold text-muted-foreground/40 cursor-not-allowed'
            >
              <Icon className='h-[25px] w-[25px]' strokeWidth={1.7} aria-hidden='true' />
              <span className='text-xs leading-none tracking-[0.02em]'>
                {item.label}
              </span>
            </button>
          </TooltipTrigger>
          <TooltipContent side='right' sideOffset={8}>
            请先创建或加入家族
          </TooltipContent>
        </Tooltip>
      )
    }

    const url = item.to.replace(':projectId', projectId)

    return (
      <Link
        key={item.key}
        to={url}
        title={item.accessibleLabel}
        aria-label={item.accessibleLabel}
        aria-current={active ? 'page' : undefined}
        data-nav-key={item.key}
        data-testid={`nc-mini-sidebar-${item.key}`}
        className={cn(
          'relative flex h-14 w-[58px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-lg border font-semibold transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          active
            ? 'border-primary/20 bg-[var(--surface-active)] text-accent-foreground'
            : 'border-transparent text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground'
        )}
      >
        <Icon
          className='h-[25px] w-[25px]'
          strokeWidth={active ? 2.1 : 1.7}
          aria-hidden='true'
        />
        <span className='text-xs leading-none tracking-[0.02em]'>
          {item.label}
        </span>
      </Link>
    )
  }

  return (
    <aside
      data-testid='nc-mini-sidebar-v2'
      data-panel='mini-rail'
      className='flex h-full w-[75px] shrink-0 flex-col items-center border-r border-border bg-[var(--surface-rail)] select-none'
    >
      <div className='flex h-12 w-full shrink-0 items-center justify-center border-b border-border md:h-14'>
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to={projectId ? '/projects/$projectId' : '/projects'}
              params={projectId ? { projectId } : undefined}
              aria-label={
                activeProject?.name
                  ? `当前家族：${activeProject.name}，点击返回家族首页切换`
                  : '云谱 · 选择或创建家族'
              }
              data-testid='nc-mini-sidebar-current-family'
              className='flex h-10 w-10 items-center justify-center rounded-lg border border-transparent transition-colors duration-150 cursor-pointer hover:bg-[var(--surface-hover)] focus-visible:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
            >
              <FamilyIcon project={iconProject} size='md' />
            </Link>
          </TooltipTrigger>
          <TooltipContent side='right' sideOffset={8}>
            {activeProject?.name
              ? `当前家族：${activeProject.name}（点击回首页切换）`
              : '选择或创建家族'}
          </TooltipContent>
        </Tooltip>
      </div>

      <nav
        ref={navRef}
        aria-label='业务工作台导航'
        data-testid='nc-mini-rail-nav'
        className='no-scrollbar relative flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto px-2 py-2.5'
      >
        {indicator.height > 0 && (
          <span
            aria-hidden='true'
            data-testid='nc-mini-rail-indicator'
            data-animated={indicator.animated}
            className='pointer-events-none absolute top-0 left-0 z-10 w-[2.5px] rounded-r-sm'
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

      <div className='flex w-full shrink-0 items-center justify-center border-t border-border py-2.5'>
        <ProfileDropdown />
      </div>
    </aside>
  )
}
