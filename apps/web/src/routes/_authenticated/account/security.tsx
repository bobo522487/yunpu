import { createFileRoute } from '@tanstack/react-router'
import { AccountSecurityPage } from '@/features/account/pages/AccountSecurityPage'

export const Route = createFileRoute('/_authenticated/account/security')({
  component: AccountSecurityPage,
})
