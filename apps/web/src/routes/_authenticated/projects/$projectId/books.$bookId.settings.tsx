import { createFileRoute, redirect } from '@tanstack/react-router'

/**
 * 兼容旧独立设置路由 `/projects/$projectId/books/$bookId/settings`：
 * 静默重定向到一体化谱书工作台并自动打开「设置版式」面板，消除双套页面维护成本。
 */
export const Route = createFileRoute(
  '/_authenticated/projects/$projectId/books/$bookId/settings',
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/projects/$projectId/books',
      params: { projectId: params.projectId },
      search: { book: params.bookId, panel: 'layout' },
      replace: true,
    })
  },
  component: () => null,
})
