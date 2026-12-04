import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthenticatedLayout } from '@/components/layout/authenticated-layout'
import { useAuthStore } from '@/features/auth/useAuthStore'

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: ({ location }) => {
    const { status } = useAuthStore.getState()

    if (status === 'anonymous') {
      throw redirect({
        to: '/login',
        search: { redirect: location.href },
        replace: true,
      })
    }
  },
  component: AuthGate,
})

function AuthGate() {
  const status = useAuthStore((s) => s.status)

  if (status === 'loading') {
    return (
      <div className='flex h-screen items-center justify-center text-sm text-muted-foreground'>
        正在检查登录状态...
      </div>
    )
  }

  return <AuthenticatedLayout />
}
