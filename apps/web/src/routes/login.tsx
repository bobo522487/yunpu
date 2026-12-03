import { createFileRoute } from '@tanstack/react-router';
import LoginPage from '@/features/auth/pages/LoginPage';
import { sanitizeRedirectPath } from '@/features/auth/redirect';

type AuthTab = 'sms' | 'wechat' | 'password';

type LoginSearch = {
  redirect?: string;
  invite?: string;
  tab?: AuthTab;
};

function parseTab(raw: unknown): AuthTab | undefined {
  if (raw === 'sms' || raw === 'wechat' || raw === 'password') {
    return raw;
  }
  return undefined;
}

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): LoginSearch => {
    const result: LoginSearch = {};
    const redirect = sanitizeRedirectPath(search.redirect);
    if (redirect) result.redirect = redirect;
    if (typeof search.invite === 'string' && search.invite.trim().length > 0) {
      result.invite = search.invite.trim();
    }
    const tab = parseTab(search.tab);
    if (tab) result.tab = tab;
    return result;
  },
  component: LoginPage,
});
