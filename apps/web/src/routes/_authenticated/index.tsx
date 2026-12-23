import { useEffect } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useVisibleProjectsQuery } from '@/features/dashboard/queries'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

export const Route = createFileRoute('/_authenticated/')({
  component: WorkspaceLandingRedirect,
})

/**
 * 登录后默认直达业务工作台（ADR-0078 / ADR-0174）：
 * - 有可见家族：优先恢复上次的「当前家族」，否则选中首个可见家族，直达其单家族首页（修谱总览）；
 * - 0 家族：落到「家族」空态引导页（可直接新建家族或输入邀请码加入）。
 */
function WorkspaceLandingRedirect() {
  const navigate = useNavigate()
  const activeProjectId = useWorkspaceStore((s) => s.activeProjectId)
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId)
  const projectsQuery = useVisibleProjectsQuery()

  useEffect(() => {
    if (projectsQuery.isPending) return
    const items = projectsQuery.data?.items ?? []
    if (items.length === 0) {
      if (activeProjectId) setActiveProjectId('')
      void navigate({ to: '/projects', replace: true })
      return
    }
    const target =
      items.find((p) => p.id === activeProjectId)?.id ?? items[0].id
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
    projectsQuery.data,
    activeProjectId,
    setActiveProjectId,
    navigate,
  ])

  return (
    <div className='flex h-full items-center justify-center text-sm text-muted-foreground'>
      正在进入家族首页...
    </div>
  )
}
