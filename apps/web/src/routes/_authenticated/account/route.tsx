import { createFileRoute } from '@tanstack/react-router'
import { AccountSettingsLayout } from '@/features/account/layouts/AccountSettingsLayout'

export const Route = createFileRoute('/_authenticated/account')({
  component: AccountSettingsLayout,
})
