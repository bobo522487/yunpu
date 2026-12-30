import { createFileRoute } from '@tanstack/react-router'
import RegisterPage from '@/features/auth/pages/RegisterPage'
import { parseInviteSearch, sanitizeRedirectPath } from '@/features/auth/redirect'

type RegisterSearch = {
  invite?: string
  redirect?: string
}

export const Route = createFileRoute('/register')({
  validateSearch: (search: Record<string, unknown>): RegisterSearch => {
    const result: RegisterSearch = parseInviteSearch(search)
    const redirect = sanitizeRedirectPath(search.redirect)
    if (redirect) result.redirect = redirect
    return result
  },
  component: RegisterPage,
})
