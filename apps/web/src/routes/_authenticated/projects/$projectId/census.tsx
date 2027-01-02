import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated/projects/$projectId/census')({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/projects/$projectId/settings',
      params: { projectId: params.projectId },
      search: { section: 'requests', tab: 'invites' },
    });
  },
});
