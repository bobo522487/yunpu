import { createFileRoute } from '@tanstack/react-router'
import { AccountPrivacyPage } from '@/features/account/pages/AccountPrivacyPage'

export const Route = createFileRoute('/_authenticated/account/privacy')({
  component: AccountPrivacyPage,
})
