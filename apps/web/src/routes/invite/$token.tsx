import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/features/auth/useAuthStore'
import { acceptInvite } from '@/features/dashboard/api'
import { invalidateVisibleProjects } from '@/features/dashboard/queries'
import { errorMessage } from '@/lib/api'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'

export const Route = createFileRoute('/invite/$token')({
  beforeLoad: ({ params }) => {
    const { status } = useAuthStore.getState()
    if (status === 'anonymous') {
      throw redirect({
        to: '/login',
        search: { invite: params.token },
        replace: true,
      })
    }
  },
  component: InviteAcceptRoute,
})

function InviteAcceptRoute() {
  const { token } = Route.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const setActiveProjectId = useWorkspaceStore((s) => s.setActiveProjectId)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void acceptInvite(token)
      .then(async (res) => {
        if (!active) return
        await invalidateVisibleProjects(queryClient)
        if (res.status === 'pending_approval') {
          toast.info('已提交加入申请，请等待家族所有者审批')
          void navigate({ to: '/projects', replace: true })
          return
        }
        setActiveProjectId(res.projectId)
        toast.success(
          res.projectName ? `已加入家族「${res.projectName}」` : '已加入家族',
        )
        void navigate({
          to: '/projects/$projectId/lineage',
          params: { projectId: res.projectId },
          replace: true,
        })
      })
      .catch((err) => {
        if (!active) return
        setError(errorMessage(err))
      })
    return () => {
      active = false
    }
  }, [token, navigate, queryClient, setActiveProjectId])

  if (error) {
    return (
      <div className='flex h-screen flex-col items-center justify-center gap-4 px-6 text-center'>
        <p className='text-sm text-destructive'>{error}</p>
        <Button
          type='button'
          variant='outline'
          onClick={() => void navigate({ to: '/projects', replace: true })}
        >
          返回家族列表
        </Button>
      </div>
    )
  }

  return (
    <div className='flex h-screen items-center justify-center text-sm text-muted-foreground'>
      正在接受家族邀请...
    </div>
  )
}
