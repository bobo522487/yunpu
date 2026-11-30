import { createFileRoute, redirect } from '@tanstack/react-router'

/** /account 仅作为入口，replace 跳转到默认子页。 */
export const Route = createFileRoute('/_authenticated/account/')({
  beforeLoad: () => {
    throw redirect({ to: '/account/profile', replace: true })
  },
})
