import { createFileRoute } from '@tanstack/react-router'
import { BookCreatePage } from '@/features/books/components/BookCreatePage'

export const Route = createFileRoute(
  '/_authenticated/projects/$projectId/books/new',
)({
  component: BookCreatePage,
})
