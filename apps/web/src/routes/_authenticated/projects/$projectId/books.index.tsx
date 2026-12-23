import { useCallback } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { BookWorkspace } from '@/features/books/components/BookWorkspace'
import {
  parseBookWorkspaceSearch,
  type BookWorkspaceSearch,
} from '@/features/books/domain/bookWorkspaceStep'

export const Route = createFileRoute(
  '/_authenticated/projects/$projectId/books/',
)({
  validateSearch: (search: Record<string, unknown>): BookWorkspaceSearch =>
    parseBookWorkspaceSearch(search),
  component: BooksIndexRouteComponent,
})

function BooksIndexRouteComponent() {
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
  return <BookWorkspace search={search} onSearchChange={handleSearchChange} />
}
