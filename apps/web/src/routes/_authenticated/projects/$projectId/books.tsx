import { useCallback } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  parseBookWorkspaceSearch,
  type BookWorkspaceSearch,
} from '@/features/books/domain/bookWorkspaceStep'
import BooksPage from '@/features/books/pages/BooksPage'

export const Route = createFileRoute('/_authenticated/projects/$projectId/books')({
  validateSearch: (search: Record<string, unknown>): BookWorkspaceSearch =>
    parseBookWorkspaceSearch(search),
  component: BooksRouteComponent,
})

function BooksRouteComponent() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const handleSearchChange = useCallback(
    (next: BookWorkspaceSearch, options?: { replace?: boolean }) => {
      void navigate({
        search: (prev) => ({ ...prev, ...next }),
        replace: options?.replace,
      })
    },
    [navigate],
  )
  return <BooksPage search={search} onSearchChange={handleSearchChange} />
}
