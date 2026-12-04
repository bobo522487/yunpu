import { useArticleStore } from '@/store/useArticleStore'
import { useBookStore } from '@/store/useBookStore'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { useVisibleProjectsQuery } from '@/features/dashboard/queries'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { Outlet, useLocation } from '@tanstack/react-router'
import {
  BUSINESS_SIDEBAR_DEFAULT_WIDTH,
  BUSINESS_SIDEBAR_MAX_WIDTH,
  BUSINESS_SIDEBAR_MIN_WIDTH,
  usePreferencesStore,
} from '@/store/usePreferencesStore'
import { BarChart3, PanelLeftClose, PanelLeftOpen, Printer } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useResizable } from '@/hooks/useResizable'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { AppHeader } from './app-header'
import { ProjectMiniRail } from './project-mini-rail'
import { ProjectSidebar } from './project-sidebar'

const LineageStatsModal = lazy(() =>
  import('@/features/lineage/components/LineageStatsModal').then((module) => ({
    default: module.LineageStatsModal,
  }))
)

const BUSINESS_SIDEBAR_ID = 'project-business-sidebar'

type ProjectShellLayoutProps = {
  children?: ReactNode
}

const desktopQuery = '(min-width: 768px)'

function subscribeToDesktop(callback: () => void) {
  if (typeof window === 'undefined') return () => {}
  const media = window.matchMedia(desktopQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function getDesktopSnapshot() {
  return (
    typeof window !== 'undefined' && window.matchMedia(desktopQuery).matches
  )
}

export function ProjectShellLayout({ children }: ProjectShellLayoutProps) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const segments = pathname.split('/').filter(Boolean)
  const urlProjectId = segments[0] === 'projects' && segments[1] ? segments[1] : ''
  const storedProjectId = useWorkspaceStore((s) => s.activeProjectId)
  const visibleProjectsQuery = useVisibleProjectsQuery({ enabled: !urlProjectId })
  const visibleItems = visibleProjectsQuery.data?.items ?? []
  const projectId =
    urlProjectId ||
    (storedProjectId &&
    (visibleItems.length === 0 || visibleItems.some((item) => item.id === storedProjectId))
      ? storedProjectId
      : (visibleItems[0]?.id ?? ''))
  const section = urlProjectId ? (segments[2] ?? '') : ''
  const hasBusinessSidebar =
    Boolean(urlProjectId) &&
    (section === 'lineage' || section === 'articles' || section === 'books')
  const showStats = Boolean(urlProjectId) && section === 'lineage'
  const articleViewMode = useArticleStore((s) => s.viewMode)
  const setArticleViewMode = useArticleStore((s) => s.setViewMode)
  const articlePrintHandler = useArticleStore((s) => s.printHandler)
  const bookViewMode = useBookStore((s) => s.viewMode)
  const setBookViewMode = useBookStore((s) => s.setViewMode)

  const headerCenter =
    section === 'articles' || section === 'books' ? (
      <div
        role='tablist'
        aria-label='编辑与预览切换'
        className='inline-flex items-center rounded-lg border border-border bg-[var(--surface-subtle)] p-0.5'
      >
        <button
          type='button'
          role='tab'
          aria-selected={
            (section === 'articles' ? articleViewMode : bookViewMode) === 'edit'
          }
          onClick={() =>
            section === 'articles'
              ? setArticleViewMode('edit')
              : setBookViewMode('edit')
          }
          className={cn(
            'h-7 px-3.5 rounded-md text-[12px] font-medium transition-all cursor-pointer',
            (section === 'articles' ? articleViewMode : bookViewMode) === 'edit'
              ? 'bg-background text-primary shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          编辑
        </button>
        <button
          type='button'
          role='tab'
          aria-selected={
            (section === 'articles' ? articleViewMode : bookViewMode) ===
            'preview'
          }
          onClick={() =>
            section === 'articles'
              ? setArticleViewMode('preview')
              : setBookViewMode('preview')
          }
          className={cn(
            'h-7 px-3.5 rounded-md text-[12px] font-medium transition-all cursor-pointer',
            (section === 'articles' ? articleViewMode : bookViewMode) ===
              'preview'
              ? 'bg-background text-primary shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          预览
        </button>
      </div>
    ) : undefined

  const isDesktop = useSyncExternalStore(
    subscribeToDesktop,
    getDesktopSnapshot,
    () => true
  )
  const isCollapsed = usePreferencesStore((s) => s.isProjectSidebarCollapsed)
  const toggleProjectSidebar = usePreferencesStore(
    (s) => s.toggleProjectSidebar
  )
  const businessSidebarWidth = usePreferencesStore(
    (s) => s.businessSidebarWidth
  )
  const setBusinessSidebarWidth = usePreferencesStore(
    (s) => s.setBusinessSidebarWidth
  )
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const { width, setWidth, isResizing, startResizing } = useResizable({
    initialWidth: businessSidebarWidth,
    minWidth: BUSINESS_SIDEBAR_MIN_WIDTH,
    maxWidth: BUSINESS_SIDEBAR_MAX_WIDTH,
    edge: 'left',
    leftOffset: 75,
    onWidthChange: setBusinessSidebarWidth,
  })

  const isSidebarOpen = isDesktop ? !isCollapsed : drawerOpen

  const toggleBusinessSidebar = useCallback(() => {
    if (isDesktop) {
      toggleProjectSidebar()
    } else {
      setDrawerOpen((open) => !open)
    }
  }, [isDesktop, toggleProjectSidebar])

  const handleSeparatorKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const step = 16
      let next: number | null = null
      if (event.key === 'ArrowLeft') next = width - step
      else if (event.key === 'ArrowRight') next = width + step
      else if (event.key === 'Home') next = BUSINESS_SIDEBAR_MIN_WIDTH
      else if (event.key === 'End') next = BUSINESS_SIDEBAR_MAX_WIDTH
      if (next === null) return
      event.preventDefault()
      setWidth(next)
    },
    [width, setWidth]
  )

  useEffect(() => {
    if (!hasBusinessSidebar) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        (event.key === '\\' || event.code === 'Backslash')
      ) {
        event.preventDefault()
        toggleBusinessSidebar()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [hasBusinessSidebar, toggleBusinessSidebar])

  const shortcutLabel =
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
      ? '⌘\\'
      : 'Ctrl+\\'

  const ToggleIcon = isSidebarOpen ? PanelLeftClose : PanelLeftOpen
  const toggleLabel = isSidebarOpen ? '收起业务侧栏' : '展开业务侧栏'

  const headerLeading = hasBusinessSidebar ? (
    <div className='flex shrink-0 items-center gap-2'>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type='button'
            aria-label={toggleLabel}
            aria-expanded={isSidebarOpen}
            aria-controls={BUSINESS_SIDEBAR_ID}
            aria-keyshortcuts='Meta+\ Control+\'
            data-testid='nc-sidebar-toggle-btn'
            data-state={isSidebarOpen ? 'open' : 'closed'}
            onClick={toggleBusinessSidebar}
            className='flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-[var(--surface-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          >
            <ToggleIcon size={16} strokeWidth={1.5} aria-hidden='true' />
          </button>
        </TooltipTrigger>
        <TooltipContent side='bottom' align='start' sideOffset={6}>
          <span className='inline-flex items-center gap-1.5'>
            <span>{toggleLabel}</span>
            <kbd className='rounded bg-primary-foreground/15 px-1 py-0.5 font-mono text-[10px] leading-none text-primary-foreground/90'>
              {shortcutLabel}
            </kbd>
          </span>
        </TooltipContent>
      </Tooltip>
      <span aria-hidden='true' className='h-4 w-px shrink-0 bg-border' />
    </div>
  ) : null

  const headerActions = showStats ? (
    <button
      type='button'
      title='统计'
      aria-label='统计'
      onClick={() => setStatsOpen(true)}
      className='hidden h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex'
    >
      <BarChart3 size={14} />
      <span className='hidden lg:inline'>统计</span>
    </button>
  ) : section === 'articles' && articlePrintHandler ? (
    <button
      type='button'
      title='打印或另存为矢量 PDF'
      aria-label='打印'
      onClick={() => articlePrintHandler()}
      className='h-7 px-2.5 rounded-md bg-primary text-primary-foreground hover:opacity-90 text-[12px] font-medium flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap'
    >
      <Printer size={13} />
      <span>打印</span>
    </button>
  ) : null

  return (
    <div
      className={cn(
        'flex h-svh w-full overflow-hidden bg-background text-foreground',
        isResizing && 'cursor-col-resize select-none'
      )}
    >
      <ProjectMiniRail projectId={projectId} />

      {hasBusinessSidebar && isDesktop && (
        <div
          data-testid='nc-project-sidebar-collapsed-wrapper'
          data-collapsed={isCollapsed}
          aria-hidden={isCollapsed ? true : undefined}
          inert={isCollapsed}
          className={cn(
            'relative flex h-full shrink-0',
            isCollapsed
              ? 'overflow-hidden pointer-events-none'
              : 'overflow-visible'
          )}
          style={
            {
              width: isCollapsed ? '0px' : 'var(--biz-sidebar-w)',
              opacity: isCollapsed ? 0 : 1,
              transitionProperty: isResizing ? 'none' : 'width, opacity',
              transitionDuration: isResizing
                ? '0s'
                : isCollapsed
                  ? 'var(--motion-exit)'
                  : 'var(--motion-enter)',
              transitionTimingFunction: 'var(--ease-motion-out)',
              '--biz-sidebar-w': `${width}px`,
            } as CSSProperties
          }
        >
          <ProjectSidebar
            id={BUSINESS_SIDEBAR_ID}
            projectId={projectId}
            width='var(--biz-sidebar-w)'
          />
          <div
            role='separator'
            aria-orientation='vertical'
            aria-label='调整业务侧栏宽度'
            aria-controls={BUSINESS_SIDEBAR_ID}
            aria-valuenow={width}
            aria-valuemin={BUSINESS_SIDEBAR_MIN_WIDTH}
            aria-valuemax={BUSINESS_SIDEBAR_MAX_WIDTH}
            tabIndex={0}
            data-testid='nc-business-sidebar-separator'
            onMouseDown={startResizing}
            onKeyDown={handleSeparatorKeyDown}
            onDoubleClick={() =>
              setBusinessSidebarWidth(BUSINESS_SIDEBAR_DEFAULT_WIDTH)
            }
            className='group relative z-30 w-2 shrink-0 cursor-col-resize bg-transparent focus-visible:outline-none'
          >
            <span
              aria-hidden='true'
              className={cn(
                'pointer-events-none absolute inset-y-0 left-0 w-px bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-primary',
                isResizing && 'bg-primary'
              )}
            />
            {isResizing && (
              <div
                aria-hidden='true'
                data-testid='nc-business-sidebar-width-badge'
                className='pointer-events-none absolute top-2 left-1/2 z-40 -translate-x-1/2 rounded bg-foreground px-1.5 py-0.5 font-mono text-[10px] leading-none text-background tabular-nums'
              >
                {width}px
              </div>
            )}
          </div>
        </div>
      )}

      <div className='flex min-w-0 flex-1 flex-col overflow-hidden'>
        <AppHeader leading={headerLeading} center={headerCenter} actions={headerActions} />
        <main
          id='content'
          className='@container/content flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
        >
          {children ?? <Outlet />}
        </main>
      </div>

      {hasBusinessSidebar && !isDesktop && (
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent side='left' className='w-[min(84vw,320px)] gap-0 p-0'>
            <SheetTitle className='sr-only'>业务侧栏</SheetTitle>
            <SheetDescription className='sr-only'>
              当前视图的目录与导航
            </SheetDescription>
            <ProjectSidebar
              id={BUSINESS_SIDEBAR_ID}
              projectId={projectId}
              width='100%'
              inDrawer
            />
          </SheetContent>
        </Sheet>
      )}

      {showStats && (
        <Suspense fallback={null}>
          <LineageStatsModal
            open={statsOpen}
            projectId={projectId}
            onClose={() => setStatsOpen(false)}
          />
        </Suspense>
      )}
    </div>
  )
}
