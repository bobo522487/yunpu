import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import LoginPage from '@/features/auth/pages/LoginPage';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  signIn: vi.fn(),
  signInWithSms: vi.fn(),
  completeExternalAuth: vi.fn(),
  clearError: vi.fn(),
  authState: {
    status: 'anonymous' as 'anonymous' | 'authenticated',
    onboarding: false,
    error: null as string | null,
  },
  search: {} as { redirect?: string; tab?: 'sms' | 'wechat' | 'password'; invite?: string },
}));

vi.mock('@/features/auth/useAuthStore', () => ({
  useAuthStore: (
    selector: (state: {
      status: typeof mocks.authState.status;
      onboarding: boolean;
      error: string | null;
      signIn: typeof mocks.signIn;
      signInWithSms: typeof mocks.signInWithSms;
      completeExternalAuth: typeof mocks.completeExternalAuth;
      clearError: typeof mocks.clearError;
    }) => unknown,
  ) =>
    selector({
      ...mocks.authState,
      signIn: mocks.signIn,
      signInWithSms: mocks.signInWithSms,
      completeExternalAuth: mocks.completeExternalAuth,
      clearError: mocks.clearError,
    }),
}));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  const { createElement } = await import('react');
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
    useSearch: () => mocks.search,
    Link: ({
      to,
      children,
      className,
    }: {
      to: string;
      children: ReactNode;
      className?: string;
    }) => createElement('a', { href: to, className }, children),
  };
});

describe('LoginPage 统一登录注册视图与登录后跳转', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authState.status = 'anonymous';
    mocks.authState.onboarding = false;
    mocks.authState.error = null;
    mocks.search = {};
  });

  it('无显式 redirect 且非新用户时默认跳转到 /projects', async () => {
    mocks.authState.status = 'authenticated';

    await render(<LoginPage />);

    await vi.waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({ to: '/projects', replace: true }),
    );
  });

  it('显式 redirect 优先于默认落点', async () => {
    mocks.authState.status = 'authenticated';
    mocks.search = { redirect: '/members' };

    await render(<LoginPage />);

    await vi.waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({ href: '/members', replace: true }),
    );
    expect(mocks.navigate).not.toHaveBeenCalledWith({ to: '/', replace: true });
  });

  it('仅提供微信与手机验证码注册入口，保留密码登录且不展示邮箱注册', async () => {
    const screen = await render(<LoginPage />);

    await expect.element(screen.getByRole('heading', { name: '登录 / 注册天天族谱' })).toBeVisible();
    await expect.element(screen.getByRole('button', { name: '微信扫码登录 / 注册' })).toBeVisible();
    await expect.element(screen.getByText('未注册手机号验证后将自动创建账号')).toBeVisible();
    await expect.element(screen.getByRole('button', { name: '密码登录' })).toBeVisible();

    expect(document.body.textContent).not.toContain('密码注册');
    expect(document.body.textContent).not.toContain('还没有账号');

    await screen.getByRole('button', { name: '密码登录' }).click();
    await expect.element(screen.getByLabelText('手机号或邮箱')).toBeVisible();
    await expect.element(screen.getByRole('button', { name: '验证码登录 / 注册' })).toBeVisible();
  });
});
