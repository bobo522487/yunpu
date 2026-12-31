import { useCallback, useMemo, useState } from 'react'
import { useQueries, useQueryClient } from '@tanstack/react-query'
import { useLocation } from '@tanstack/react-router'
import { resolveProjectCapabilities } from '@yunpu/shared'
import { toast } from 'sonner'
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

export type ScopedUpdateItem = LatestUpdateItem & {
  sourceProjectId: string
  sourceProjectName: string
}

export interface UpdatesScope {
  scopedProjectId: string
  isFamilyScope: boolean
}

export function parseUpdatesScopeFromPathname(pathname: string): UpdatesScope {
  const segments = pathname.split('/').filter(Boolean)
  const scopedProjectId =
    segments[0] === 'projects' && segments[1] ? segments[1] : ''
  return {
    scopedProjectId,
    isFamilyScope: Boolean(scopedProjectId),
  }
}

export interface UpdatesFeedSourceEntry {
  projectId: string
  projectName: string
  unreadCount?: number
  latestUpdates?: readonly LatestUpdateItem[]
}

export function mergeAndSortUpdatesFeed(
  entries: readonly UpdatesFeedSourceEntry[]
): {
  items: ScopedUpdateItem[]
  unreadCount: number
  projectIdsWithUnread: string[]
} {
  const merged: ScopedUpdateItem[] = []
  let unreadCount = 0
  const projectIdsWithUnread: string[] = []

  for (const entry of entries) {
    const projUnread = entry.unreadCount ?? 0
    if (projUnread > 0) {
      unreadCount += projUnread
      projectIdsWithUnread.push(entry.projectId)
    }

    for (const item of entry.latestUpdates ?? []) {
      merged.push({
        ...item,
        sourceProjectId: entry.projectId,
        sourceProjectName: entry.projectName,
      })
    }
  }

  merged.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
    const aTime = new Date(a.occurredAt).getTime() || 0
    const bTime = new Date(b.occurredAt).getTime() || 0
    return bTime - aTime
  })

  return {
    items: merged,
    unreadCount,
    projectIdsWithUnread,
  }
}

export function formatUpdateTime(
  item: LatestUpdateItem,
  now: Date = new Date()
): string {
  if (typeof item.daysUntil === 'number') {
    if (item.daysUntil === 0) return '今天'
    if (item.daysUntil === 1) return '明天'
    return `${item.daysUntil} 天后`
  }
  if (!item.occurredAt) return ''
  const date = new Date(item.occurredAt)
  if (Number.isNaN(date.getTime())) return ''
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

/**
 * 全局/家族动态铃铛数据聚合钩子（ADR-0227 Candidate 05）：
 * 封装路由作用域解析、多家族 `useQueries` 并发拉取、置顶+时间排序、未读汇总与已读游标推进。
 */
export function useUpdatesFeed() {
  const queryClient = useQueryClient()
  const pathname = useLocation({ select: (location) => location.pathname })
  const { scopedProjectId, isFamilyScope } =
    parseUpdatesScopeFromPathname(pathname)

  const [markingRead, setMarkingRead] = useState(false)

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
      const entries: UpdatesFeedSourceEntry[] = []
      results.forEach((query, idx) => {
        const proj = targetProjects[idx]
        const data = query.data
        if (!proj || !data) return
        entries.push({
          projectId: proj.id,
          projectName: proj.name,
          unreadCount: data.unreadCount,
          latestUpdates: data.latestUpdates,
        })
      })

      const aggregated = mergeAndSortUpdatesFeed(entries)

      return {
        ...aggregated,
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

  const advanceReadCursors = useCallback(
    async (projectIds: string[]) => {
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
    },
    [markingRead, queryClient]
  )

  const markAllRead = useCallback(() => {
    const ids =
      projectIdsWithUnread.length > 0
        ? projectIdsWithUnread
        : targetProjects.map((p) => p.id)
    void advanceReadCursors(ids)
  }, [advanceReadCursors, projectIdsWithUnread, targetProjects])

  const refetch = useCallback(() => {
    if (!isFamilyScope) {
      void visibleProjectsQuery.refetch()
    }
    refetchAll()
  }, [isFamilyScope, visibleProjectsQuery, refetchAll])

  return {
    scopedProjectId,
    isFamilyScope,
    activeProject,
    canAccessSettings,
    targetProjects,
    items,
    unreadCount,
    projectIdsWithUnread,
    isLoading,
    isError,
    isFetching,
    firstError,
    markingRead,
    advanceReadCursors,
    markAllRead,
    refetch,
  }
}
