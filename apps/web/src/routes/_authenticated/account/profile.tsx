import { createFileRoute } from '@tanstack/react-router'
import { AccountProfilePage } from '@/features/account/pages/AccountProfilePage'

export const Route = createFileRoute('/_authenticated/account/profile')({
  component: AccountProfilePage,
})
