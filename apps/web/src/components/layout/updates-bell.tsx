import { useMemo, useState } from 'react'
import { useQueries, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import { resolveProjectCapabilities } from '@yunpu/shared'
import { Bell, CheckCheck, Megaphone, Pin, RotateCw } from 'lucide-react'
import { toast } from 'sonner'
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  fetchFamilyRemindersOverview,
  markFamilyRemindersRead,
  type LatestUpdateItem,
} from '@/features/dashboard/api'
import {
  dashboardKeys,
  useProjectQuery,
  useVisibleProjectsQuery,
} from '@/features/dashboard/queries'
import { errorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

const UPDATE_TAG_BADGE_CLASS: Record<LatestUpdateItem['tag'], string> = {
  announcement:
    'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  added:
    'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
  updated: 'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300',
  birthday:
    'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-300',
  memorial:
    'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  festival: 'border-primary/30 bg-primary/10 text-primary',
}

type ScopedUpdateItem = LatestUpdateItem & {
  sourceProjectId: string
  sourceProjectName: string
}

function formatUpdateTime(item: LatestUpdateItem): string {
  if (typeof item.daysUntil === 'number') {
    if (item.daysUntil === 0) return '今天'
    if (item.daysUntil === 1) return '明天'
    return `${item.daysUntil} 天后`
  }
  if (!item.occurredAt) return ''
  const date = new Date(item.occurredAt)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  if (diffMs >= 0 && diffMs < 60_000) return '刚刚'
  if (diffMs >= 0 && diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)} 分钟前`
  }
  if (diffMs >= 0 && diffMs < 86_400_000) {
    return `${Math.floor(diffMs / 3_600_000)} 小时前`
  }
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return y === now.getFullYear() ? `${m}-${d}` : `${y}-${m}-${d}`
}

export function UpdatesBell() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const pathname = useLocation({ select: (location) => location.pathname })

  const segments = pathname.split('/').filter(Boolean)
  const scopedProjectId =
    segments[0] === 'projects' && segments[1] ? segments[1] : ''
  const isFamilyScope = Boolean(scopedProjectId)

  const [open, setOpen] = useState(false)
  const [markingRead, setMarkingRead] = useState(false)
  const [activeAnnouncement, setActiveAnnouncement] =
    useState<ScopedUpdateItem | null>(null)

  const { data: activeProject } = useProjectQuery(scopedProjectId || null, {
    enabled: isFamilyScope,
  })
  const visibleProjectsQuery = useVisibleProjectsQuery({
    enabled: !isFamilyScope,
  })
  const visibleProjects = useMemo(
    () => visibleProjectsQuery.data?.items ?? [],
    [visibleProjectsQuery.data?.items]
  )

  const targetProjects = useMemo(() => {
    if (isFamilyScope) {
      return [
        {
          id: scopedProjectId,
          name: activeProject?.name ?? '',
        },
      ]
    }
    return visibleProjects.map((p) => ({ id: p.id, name: p.name }))
  }, [isFamilyScope, scopedProjectId, activeProject?.name, visibleProjects])

  const {
    items,
    unreadCount,
    projectIdsWithUnread,
    queriesLoading,
    isError,
    isFetching,
    firstError,
    refetchAll,
  } = useQueries({
    queries: targetProjects.map((proj) => ({
      queryKey: dashboardKeys.familyReminders(proj.id),
      queryFn: () => fetchFamilyRemindersOverview(proj.id),
      enabled: Boolean(proj.id),
      staleTime: 30_000,
    })),
    combine: (results) => {
      const merged: ScopedUpdateItem[] = []
      let unread = 0
      const unreadProjects: string[] = []

      results.forEach((query, idx) => {
        const proj = targetProjects[idx]
        const data = query.data
        if (!proj || !data) return

        const projUnread = data.unreadCount ?? 0
        if (projUnread > 0) {
          unread += projUnread
          unreadProjects.push(proj.id)
        }

        for (const item of data.latestUpdates) {
          merged.push({
            ...item,
            sourceProjectId: proj.id,
            sourceProjectName: proj.name,
          })
        }
      })

      merged.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
        const aTime = new Date(a.occurredAt).getTime() || 0
        const bTime = new Date(b.occurredAt).getTime() || 0
        return bTime - aTime
      })

      return {
        items: merged,
        unreadCount: unread,
        projectIdsWithUnread: unreadProjects,
        queriesLoading:
          targetProjects.length > 0 && results.every((q) => q.isLoading),
        isError: targetProjects.length > 0 && results.every((q) => q.isError),
        isFetching: results.some((q) => q.isFetching),
        firstError: results.find((q) => q.error)?.error,
        refetchAll: () => {
          for (const q of results) {
            void q.refetch()
          }
        },
      }
    },
  })

  const isLoading =
    (!isFamilyScope && visibleProjectsQuery.isLoading) || queriesLoading

  const canAccessSettings = activeProject
    ? resolveProjectCapabilities(activeProject.myRole).canAccessSettings
    : false

  const advanceReadCursors = async (projectIds: string[]) => {
    if (projectIds.length === 0 || markingRead) return
    setMarkingRead(true)
    try {
      await Promise.all(projectIds.map((pid) => markFamilyRemindersRead(pid)))
      await Promise.all(
        projectIds.map((pid) =>
          queryClient.invalidateQueries({
            queryKey: dashboardKeys.familyReminders(pid),
          })
        )
      )
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setMarkingRead(false)
    }
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen && projectIdsWithUnread.length > 0) {
      void advanceReadCursors(projectIdsWithUnread)
    }
  }

  const handleMarkAllRead = () => {
    const ids =
      projectIdsWithUnread.length > 0
        ? projectIdsWithUnread
        : targetProjects.map((p) => p.id)
    void advanceReadCursors(ids)
  }

  const handleRefetch = () => {
    if (!isFamilyScope) {
      void visibleProjectsQuery.refetch()
    }
    refetchAll()
  }

  const handleItemClick = (item: ScopedUpdateItem) => {
    if (item.targetKind === 'announcement') {
      setActiveAnnouncement(item)
      return
    }
    setOpen(false)
    if (item.targetKind === 'article') {
      void navigate({
        to: '/projects/$projectId/articles',
        params: { projectId: item.sourceProjectId },
        search: item.targetId ? { articleId: item.targetId } : undefined,
      })
      return
    }
    if (item.targetKind === 'book') {
      void navigate({
        to: '/projects/$projectId/books',
        params: { projectId: item.sourceProjectId },
        search: item.targetId ? { book: item.targetId } : undefined,
      })
      return
    }
    if (item.targetKind === 'person' || item.targetKind === 'calendar') {
      void navigate({
        to: '/projects/$projectId/lineage',
        params: { projectId: item.sourceProjectId },
      })
    }
  }

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount)

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type='button'
            aria-label={
              unreadCount > 0 ? `最新动态（${badgeLabel} 条未读）` : '最新动态'
            }
            data-testid='nc-mini-sidebar-updates-bell'
            onClick={() => handleOpenChange(true)}
            className='relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-[var(--motion-fast)] hover:bg-[var(--surface-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          >
            <Bell className='h-[18px] w-[18px]' strokeWidth={1.7} aria-hidden='true' />
            {unreadCount > 0 && (
              <span
                data-testid='nc-updates-bell-badge'
                className='absolute top-0.5 right-0.5 flex min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-[16px] font-semibold text-destructive-foreground tabular-nums shadow-xs'
              >
                {badgeLabel}
              </span>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side='right' sideOffset={8}>
          {isFamilyScope ? '当前家族动态' : '全部家族动态'}
        </TooltipContent>
      </Tooltip>

      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side='right'
          data-testid='updates-bell-drawer'
          className='flex w-[min(92vw,420px)] flex-col gap-0 p-0'
        >
          <SheetHeader className='border-b border-border px-5 py-4'>
            <div className='flex items-center justify-between gap-2 pr-6'>
              <div className='flex min-w-0 items-center gap-2'>
                <Bell className='h-4 w-4 shrink-0 text-primary' aria-hidden='true' />
                <SheetTitle className='truncate text-base font-semibold'>
                  最新动态
                </SheetTitle>
                {unreadCount > 0 && (
                  <span className='shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive tabular-nums'>
                    {badgeLabel}
                  </span>
                )}
              </div>
              <div className='flex shrink-0 items-center gap-1'>
                {targetProjects.length > 0 && (
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    data-testid='updates-bell-mark-all-read'
                    disabled={markingRead}
                    onClick={handleMarkAllRead}
                    className='h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground'
                  >
                    <CheckCheck className='h-3.5 w-3.5' aria-hidden='true' />
                    <span>全部已读</span>
                  </Button>
                )}
                {isFamilyScope && canAccessSettings && (
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    asChild
                    className='h-7 px-2 text-xs text-muted-foreground hover:text-primary'
                    onClick={() => setOpen(false)}
                  >
                    <Link
                      to='/projects/$projectId/settings'
                      params={{ projectId: scopedProjectId }}
                      search={{ section: 'announcements' }}
                    >
                      公告管理
                    </Link>
                  </Button>
                )}
              </div>
            </div>
            <SheetDescription className='sr-only'>
              {isFamilyScope ? '当前家族最新动态列表' : '已加入家族最新动态汇总'}
            </SheetDescription>
          </SheetHeader>

          <div className='min-h-0 flex-1 overflow-y-auto px-5 py-3'>
            {isLoading ? (
              <div className='space-y-2.5 py-2'>
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className='h-16 animate-pulse rounded-xl bg-muted/40'
                  />
                ))}
              </div>
            ) : isError ? (
              <div className='my-6 space-y-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-center'>
                <p className='text-sm font-medium text-destructive'>
                  动态加载失败
                </p>
                {firstError && (
                  <p className='text-xs text-muted-foreground'>
                    {errorMessage(firstError)}
                  </p>
                )}
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={isFetching}
                  onClick={handleRefetch}
                >
                  <RotateCw
                    className={cn(
                      'mr-1.5 h-3.5 w-3.5',
                      isFetching && 'animate-spin'
                    )}
                    aria-hidden='true'
                  />
                  重新加载
                </Button>
              </div>
            ) : items.length === 0 ? (
              <div className='my-10 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-8 text-center'>
                <p className='text-sm text-muted-foreground'>暂无动态</p>
              </div>
            ) : (
              <div className='divide-y divide-border/60'>
                {items.map((item) => {
                  const timeLabel = formatUpdateTime(item)
                  const detailText =
                    item.summary || item.announcementContent || ''
                  return (
                    <button
                      key={`${item.sourceProjectId}:${item.id}`}
                      type='button'
                      data-testid='updates-bell-item'
                      onClick={() => handleItemClick(item)}
                      className='flex w-full cursor-pointer items-start justify-between gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                    >
                      <div className='min-w-0 flex-1 space-y-1'>
                        <div className='flex flex-wrap items-center gap-1.5'>
                          {item.isUnread && (
                            <span
                              aria-label='未读'
                              className='h-1.5 w-1.5 shrink-0 rounded-full bg-destructive'
                            />
                          )}
                          <span
                            className={cn(
                              'inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[11px] leading-none font-medium',
                              UPDATE_TAG_BADGE_CLASS[item.tag]
                            )}
                          >
                            {item.tagLabel}
                          </span>
                          {item.isPinned && (
                            <span className='inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300'>
                              <Pin className='h-3 w-3' aria-hidden='true' />
                              置顶
                            </span>
                          )}
                          {!isFamilyScope && item.sourceProjectName && (
                            <span className='max-w-[120px] shrink-0 truncate rounded bg-muted px-1.5 py-0.5 text-[11px] leading-none text-muted-foreground'>
                              {item.sourceProjectName}
                            </span>
                          )}
                        </div>
                        <p className='truncate text-sm font-medium text-foreground'>
                          {item.title}
                        </p>
                        {detailText && (
                          <p className='line-clamp-2 text-xs leading-relaxed text-muted-foreground'>
                            {detailText}
                          </p>
                        )}
                      </div>
                      {timeLabel && (
                        <span className='shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums'>
                          {timeLabel}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <ModalShell
        open={Boolean(activeAnnouncement)}
        onClose={() => setActiveAnnouncement(null)}
        size='md'
        zIndexClass='z-[100]'
        ariaLabel={activeAnnouncement?.title ?? '家族公告'}
      >
        {activeAnnouncement && (
          <>
            <ModalHeader
              title={activeAnnouncement.title}
              subtitle={
                <span className='inline-flex items-center gap-2'>
                  {!isFamilyScope && activeAnnouncement.sourceProjectName && (
                    <span>{activeAnnouncement.sourceProjectName}</span>
                  )}
                  {activeAnnouncement.isPinned && (
                    <span className='inline-flex items-center gap-0.5 font-medium text-amber-700 dark:text-amber-300'>
                      <Pin className='h-3 w-3' aria-hidden='true' />
                      置顶
                    </span>
                  )}
                  {formatUpdateTime(activeAnnouncement) && (
                    <span>{formatUpdateTime(activeAnnouncement)}</span>
                  )}
                </span>
              }
              icon={<Megaphone className='h-4 w-4 text-primary' aria-hidden='true' />}
              onClose={() => setActiveAnnouncement(null)}
            />
            <ModalBody>
              <p className='text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground'>
                {activeAnnouncement.announcementContent?.trim() ||
                  activeAnnouncement.summary ||
                  '暂无公告正文'}
              </p>
            </ModalBody>
            <ModalFooter>
              {isFamilyScope && canAccessSettings && (
                <Button
                  variant='outline'
                  size='sm'
                  asChild
                  onClick={() => {
                    setActiveAnnouncement(null)
                    setOpen(false)
                  }}
                >
                  <Link
                    to='/projects/$projectId/settings'
                    params={{ projectId: activeAnnouncement.sourceProjectId }}
                    search={{ section: 'announcements' }}
                  >
                    公告管理
                  </Link>
                </Button>
              )}
              <Button
                type='button'
                size='sm'
                onClick={() => setActiveAnnouncement(null)}
              >
                关闭
              </Button>
            </ModalFooter>
          </>
        )}
      </ModalShell>
    </>
  )
}
