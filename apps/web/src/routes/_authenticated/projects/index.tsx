import { useEffect } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import DashboardPage from '@/features/dashboard/pages/DashboardPage'
import { useVisibleProjectsQuery } from '@/features/dashboard/queries'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

export const Route = createFileRoute('/_authenticated/projects/')({
  component: ProjectsIndexRoute,
})

/**
 * `/projects` 仅保留作 0 家族冷启动引导页（ADR-0180）：
 * - 已有可见家族时直接重定向至当前家族首页（`/projects/$projectId`）；
 * - 0 家族或列表加载失败时渲染引导页 / 重试入口。
 */
function ProjectsIndexRoute() {
  const navigate = useNavigate()
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId)
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId)
  const projectsQuery = useVisibleProjectsQuery()
  const projectItems = projectsQuery.data?.items

  useEffect(() => {
    if (
      projectsQuery.isPending ||
      projectsQuery.isError ||
      !projectItems ||
      projectItems.length === 0
    ) {
      return
    }
    const target =
      projectItems.find((p) => p.id === activeProjectId)?.id ??
      projectItems[0].id
    if (target !== activeProjectId) {
      setActiveProjectId(target)
    }
    void navigate({
      to: '/projects/$projectId',
      params: { projectId: target },
      replace: true,
    })
  }, [
    projectsQuery.isPending,
    projectsQuery.isError,
    projectItems,
    activeProjectId,
    setActiveProjectId,
    navigate,
  ])

  if (
    projectsQuery.isPending ||
    (!projectsQuery.isError && projectItems && projectItems.length > 0)
  ) {
    return (
      <div className='flex h-full items-center justify-center text-sm text-muted-foreground'>
        正在进入家族首页...
      </div>
    )
  }

  return <DashboardPage />
}
