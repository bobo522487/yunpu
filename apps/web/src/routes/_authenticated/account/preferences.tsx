import { createFileRoute } from '@tanstack/react-router'
import { AccountPreferencesPage } from '@/features/account/pages/AccountPreferencesPage'

export const Route = createFileRoute('/_authenticated/account/preferences')({
  component: AccountPreferencesPage,
})
