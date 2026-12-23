import { createFileRoute } from '@tanstack/react-router'
import { BookSettingsPage } from '@/features/books/components/BookSettingsPage'

export const Route = createFileRoute(
  '/_authenticated/projects/$projectId/books/$bookId/settings',
)({
  component: BookSettingsRouteComponent,
})

function BookSettingsRouteComponent() {
  const { bookId } = Route.useParams()
  return <BookSettingsPage bookId={bookId} />
}
