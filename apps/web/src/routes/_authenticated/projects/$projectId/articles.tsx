import { createFileRoute } from '@tanstack/react-router'
import ArticlesPage from '@/features/articles/pages/ArticlesPage'

export interface ArticlesRouteSearch {
  articleId?: string
  fromBook?: string
  fromNode?: string
}

export const Route = createFileRoute('/_authenticated/projects/$projectId/articles')({
  validateSearch: (search: Record<string, unknown>): ArticlesRouteSearch => ({
    articleId:
      typeof search.articleId === 'string' && search.articleId.trim()
        ? search.articleId.trim()
        : undefined,
    fromBook:
      typeof search.fromBook === 'string' && search.fromBook.trim()
        ? search.fromBook.trim()
        : undefined,
    fromNode:
      typeof search.fromNode === 'string' && search.fromNode.trim()
        ? search.fromNode.trim()
        : undefined,
  }),
  component: ArticlesPage,
})
