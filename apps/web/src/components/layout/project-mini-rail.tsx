import { resolveProjectCapabilities } from '@yunpu/shared'
import { useRef } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import {
  BookOpenText,
  FolderKanban,
  GitBranch,
  LibraryBig,
  QrCode,
  Settings2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useProjectQuery } from '@/features/dashboard/queries'
import { useCensusPendingCountQuery } from '@/features/census/queries'
import { FamilyIcon } from '@/components/common/FamilyIcon'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { useSlidingIndicator } from '@/hooks/useSlidingIndicator'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

export const railItems = [
  {
    key: 'projects',
    label: '家族',
    accessibleLabel: '家族',
    to: '/projects',
    icon: FolderKanban,
    requiresProject: false,
  },
  {
    key: 'census',
    label: '采丁',
    accessibleLabel: '采丁',
    to: '/projects/:projectId/census',
    icon: QrCode,
    requiresProject: true,
  },
  {
    key: 'lineage',
    label: '谱系',
    accessibleLabel: '谱系',
    to: '/projects/:projectId/lineage',
    icon: GitBranch,
    requiresProject: true,
  },
  {
    key: 'articles',
    label: '谱文',
    accessibleLabel: '谱文',
    to: '/projects/:projectId/articles',
    icon: BookOpenText,
    requiresProject: true,
  },
  {
    key: 'books',
    label: '谱书',
    accessibleLabel: '谱书',
    to: '/projects/:projectId/books',
    icon: LibraryBig,
    requiresProject: true,
  },
  {
    key: 'settings',
    label: '设置',
    accessibleLabel: '家族设置',
    to: '/projects/:projectId/settings',
    icon: Settings2,
    requiresProject: true,
  },
] as const

type ProjectMiniRailProps = {
  /** 当前工作台激活的「当前家族」ID；0 家族时为空字符串。 */
  projectId: string
}

export function ProjectMiniRail({ projectId }: ProjectMiniRailProps) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const { data: activeProject } = useProjectQuery(projectId || null)
  const navRef = useRef<HTMLElement>(null)

  const segments = pathname.split('/').filter(Boolean)
  const isProjectsList = pathname === '/projects' || pathname === '/projects/'
  const section =
    segments[0] === 'projects' && segments[1] ? (segments[2] ?? 'lineage') : ''
  const activeKey = isProjectsList ? 'projects' : section

  const indicator = useSlidingIndicator({
    containerRef: navRef,
    activeKey,
  })

  const capabilities = resolveProjectCapabilities(activeProject?.myRole)
  const showWriteEntries = !capabilities.isViewer
  const { data: censusPending } = useCensusPendingCountQuery(
    projectId,
    Boolean(projectId) && Boolean(activeProject) && showWriteEntries
  )
  const censusPendingCount = censusPending?.pendingCount ?? 0

  const primaryItems = railItems
    .slice(0, -1)
    .filter((item) => item.key !== 'census' || showWriteEntries)
  const settingsItem = railItems[railItems.length - 1]
  const showSettingsItem = showWriteEntries

  const renderNavItem = (item: (typeof railItems)[number]) => {
    const Icon = item.icon
    const active = activeKey === item.key
    const disabled = item.requiresProject && !projectId
    const badgeCount = item.key === 'census' ? censusPendingCount : 0
    const badgeText = badgeCount > 99 ? '99+' : String(badgeCount)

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

    const url = item.requiresProject
      ? item.to.replace(':projectId', projectId)
      : item.to

    return (
      <Link
        key={item.key}
        to={url}
        title={
          badgeCount > 0
            ? `${item.accessibleLabel}（${badgeCount} 条待审核）`
            : item.accessibleLabel
        }
        aria-label={
          badgeCount > 0
            ? `${item.accessibleLabel}，${badgeCount} 条待审核`
            : item.accessibleLabel
        }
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
        {badgeCount > 0 && (
          <span
            data-testid='nc-mini-sidebar-census-badge'
            className='absolute top-1 right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground shadow-xs'
          >
            {badgeText}
          </span>
        )}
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
              to='/projects'
              aria-label={
                activeProject?.name
                  ? `当前家族：${activeProject.name}，点击切换`
                  : '云谱 · 选择或创建家族'
              }
              data-testid='nc-mini-sidebar-current-family'
              className='flex h-10 w-10 items-center justify-center rounded-lg border border-transparent transition-colors duration-150 hover:bg-[var(--surface-hover)] focus-visible:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
            >
              <FamilyIcon project={activeProject} size='md' />
            </Link>
          </TooltipTrigger>
          <TooltipContent side='right' sideOffset={8}>
            {activeProject?.name
              ? `当前家族：${activeProject.name}（点击切换）`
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
          {primaryItems.map(renderNavItem)}
        </div>

        {showSettingsItem && (
          <div className='mt-auto flex w-full flex-col items-center gap-2 pt-3'>
            {renderNavItem(settingsItem)}
          </div>
        )}
      </nav>

      <div className='flex w-full shrink-0 items-center justify-center border-t border-border py-2.5'>
        <ProfileDropdown />
      </div>
    </aside>
  )
}
