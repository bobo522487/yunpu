import { createFileRoute, redirect } from '@tanstack/react-router';
import RegisterPage from '@/features/auth/pages/RegisterPage';
import {
  parseInviteSearch,
  sanitizeRedirectPath,
} from '@/features/auth/redirect';

type RegisterSearch = {
  invite?: string;
  redirect?: string;
};

export const Route = createFileRoute('/register')({
  validateSearch: (search: Record<string, unknown>): RegisterSearch => {
    const result: RegisterSearch = parseInviteSearch(search);
    const redirectPath = sanitizeRedirectPath(search.redirect);
    if (redirectPath) result.redirect = redirectPath;
    return result;
  },
  beforeLoad: ({ search }) => {
    throw redirect({
      to: '/login',
      search: {
        ...(search.invite ? { invite: search.invite } : {}),
        ...(search.redirect ? { redirect: search.redirect } : {}),
      },
      replace: true,
    });
  },
  component: RegisterPage,
});
