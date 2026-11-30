import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthenticatedLayout } from '@/components/layout/authenticated-layout'
import { useAuthStore } from '@/features/auth/useAuthStore'

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: ({ location }) => {
    const { status, onboarding } = useAuthStore.getState()

    if (status === 'anonymous') {
      throw redirect({
        to: '/login',
        search: { redirect: location.href },
        replace: true,
      })
    }

    // 个人设置不需要组织上下文，onboarding 期间也允许直接访问
    const isAccountPath =
      location.pathname === '/account' ||
      location.pathname.startsWith('/account/')

    if (
      status === 'authenticated' &&
      onboarding &&
      location.pathname !== '/onboarding' &&
      !isAccountPath
    ) {
      throw redirect({ to: '/onboarding', replace: true })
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
