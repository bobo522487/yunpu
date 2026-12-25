import { createFileRoute, redirect } from '@tanstack/react-router'

/**
 * 兼容旧独立设置路由 `/projects/$projectId/books/$bookId/settings`：
 * 静默重定向到一体化谱书工作台并自动打开全局「谱书设置」编辑视图（ADR-0188）。
 */
export const Route = createFileRoute(
  '/_authenticated/projects/$projectId/books/$bookId/settings',
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/projects/$projectId/books',
      params: { projectId: params.projectId },
      search: { book: params.bookId, mode: 'edit', target: 'global' },
      replace: true,
    })
  },
  component: () => null,
})
