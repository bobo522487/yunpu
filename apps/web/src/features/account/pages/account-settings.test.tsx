import '@/styles/index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { SidebarProvider } from '@/components/ui/sidebar'
import { LayoutProvider } from '@/context/layout-provider'
import { ThemeProvider } from '@/context/theme-provider'
import { useAuthStore } from '@/features/auth/useAuthStore'
import { AccountSettingsLayout } from '@/features/account/layouts/AccountSettingsLayout'
import { clearCookies } from '@/test-utils/cookies'
import { useWorkspaceStore } from '@/store/useWorkspaceStore'
import { usePreferencesStore } from '@/store/usePreferencesStore'
import { getCookie } from '@/lib/cookies'
import { Route as AccountIndexRoute } from '@/routes/_authenticated/account/index'
import { AccountPreferencesPage } from './AccountPreferencesPage'
import { AccountProfilePage } from './AccountProfilePage'
import { AccountSecurityPage } from './AccountSecurityPage'

const mocks = vi.hoisted(() => ({
  account: null as {
    id: string;
    email: string;
    name: string;
    profile?: {
      sex?: 'male' | 'female' | 'other' | 'unknown' | null;
      birthDate?: string | null;
    } | null;
  } | null,
  pending: false,
  error: null as Error | null,
  refetch: vi.fn(),
  updateAccount: vi.fn(),
  changePassword: vi.fn(),
  setUserName: vi.fn(),
  currentOrgId: vi.fn(),
  orgQuery: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/features/dashboard/queries', () => ({
  useAccountQuery: () => ({
    data: mocks.account,
    isPending: mocks.pending,
    error: mocks.error,
    refetch: mocks.refetch,
  }),
  dashboardKeys: { account: () => ['account'] },
}))

vi.mock('@/features/dashboard/api', () => ({
  updateAccountRequest: mocks.updateAccount,
  unbindAccountWechatRequest: vi.fn(),
  changePasswordRequest: mocks.changePassword,
}))

vi.mock('sonner', () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}))

function createTestRouter(initialPath: string) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const accountRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'account',
    component: AccountSettingsLayout,
  })
  const profileRoute = createRoute({
    getParentRoute: () => accountRoute,
    path: 'profile',
    component: AccountProfilePage,
  })
  const securityRoute = createRoute({
    getParentRoute: () => accountRoute,
    path: 'security',
    component: AccountSecurityPage,
  })
  const preferencesRoute = createRoute({
    getParentRoute: () => accountRoute,
    path: 'preferences',
    component: AccountPreferencesPage,
  })

  return createRouter({
    routeTree: rootRoute.addChildren([
      accountRoute.addChildren([profileRoute, securityRoute, preferencesRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    defaultPreload: false,
  })
}

async function renderSettings(initialPath = '/account/profile') {
  const router = createTestRouter(initialPath)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const screen = await render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <LayoutProvider>
          <SidebarProvider
            defaultOpen={getCookie('sidebar_state') !== 'false'}
          >
            <RouterProvider router={router} />
          </SidebarProvider>
        </LayoutProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
  return { screen, router, client }
}

describe('个人设置 /account/*', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    clearCookies()
    mocks.account = {
      id: 'u1',
      email: 'zhangsan@example.com',
      name: '张三',
      profile: { sex: 'male', birthDate: '1990-05-12' },
    }
    mocks.pending = false
    mocks.error = null

    useWorkspaceStore.setState({ activeProjectId: '' })
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'u1', email: 'zhangsan@example.com', name: '张三' },
      setUserName: mocks.setUserName,
    })
    usePreferencesStore.setState({
      themeMode: 'system',
      isDarkMode: false,
      theme: 'default',
      businessSidebarWidth: 252,
    })
    document.documentElement.classList.remove('light', 'dark')
    delete document.documentElement.dataset.preset
    await page.viewport(1280, 800)
  })

  it('/account 索引路由 replace 重定向到 /account/profile', () => {
    const beforeLoad = AccountIndexRoute.options.beforeLoad
    expect(typeof beforeLoad).toBe('function')

    let thrown: unknown
    try {
      ;(beforeLoad as (...args: unknown[]) => void)()
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeDefined()
    const options = (thrown as { options?: { to?: string; replace?: boolean } })
      .options
    expect(options?.to).toBe('/account/profile')
    expect(options?.replace).toBe(true)
  })

  it('桌面左侧纵向导航含三个入口，当前项标记 aria-current', async () => {
    const { screen } = await renderSettings()

    await expect
      .element(screen.getByRole('heading', { name: '个人设置' }))
      .toBeInTheDocument()
    await expect
      .element(
        screen.getByText('管理你的个人账号资料、登录安全与界面外观偏好。')
      )
      .toBeInTheDocument()

    const nav = screen.getByRole('navigation', { name: '个人设置导航' })
    const links = nav.getByRole('link').all()
    expect(links).toHaveLength(3)
    await expect
      .element(links[0]!)
      .toHaveAttribute('href', '/account/profile')
    await expect
      .element(links[1]!)
      .toHaveAttribute('href', '/account/security')
    await expect
      .element(links[2]!)
      .toHaveAttribute('href', '/account/preferences')
    await expect.element(links[0]!).toHaveAttribute('aria-current', 'page')
    await expect
      .element(links[1]!)
      .not.toHaveAttribute('aria-current')
    await expect
      .element(links[2]!)
      .not.toHaveAttribute('aria-current')

    expect(getComputedStyle(nav.element()).flexDirection).toBe('column')
    expect(nav.element().getBoundingClientRect().width).toBe(200)
  })

  it('点击导航在三个子页之间切换，aria-current 跟随', async () => {
    const { screen, router } = await renderSettings()

    await expect.element(screen.getByText('重要资料')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: '账号安全' }))
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/account/security')
    })
    await expect
      .element(screen.getByRole('button', { name: '修改密码' }))
      .toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: '外观与偏好' }))
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/account/preferences')
    })
    await expect
      .element(screen.getByRole('radiogroup', { name: '主题模式' }))
      .toBeInTheDocument()

    const links = screen
      .getByRole('navigation', { name: '个人设置导航' })
      .getByRole('link')
      .all()
    await expect.element(links[2]!).toHaveAttribute('aria-current', 'page')
  })

  it('窄屏导航为顶部横向可滚动 Tab', async () => {
    await page.viewport(390, 844)
    const { screen } = await renderSettings()

    const nav = screen.getByRole('navigation', { name: '个人设置导航' })
    expect(getComputedStyle(nav.element()).flexDirection).toBe('row')
    expect(nav.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(
      44
    )
    expect(nav.element().classList.contains('no-scrollbar')).toBe(true)
  })

  it('无组织态仅凭账号查询即可保存个人资料，并同步用户名与缓存', async () => {
    const updatedAccount = {
      id: 'u1',
      email: 'zhangsan@example.com',
      name: '李四',
      profile: { sex: 'male' as const, birthDate: '1990-05-12' },
    }
    mocks.updateAccount.mockResolvedValue(updatedAccount)
    const { screen, client } = await renderSettings()

    const nameInput = screen.getByLabelText(/姓名/)
    await expect
      .element(screen.getByRole('button', { name: '保存个人资料' }))
      .toBeDisabled()

    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, '李四')
    const saveButton = screen.getByRole('button', { name: '保存个人资料' })
    await expect.element(saveButton).toBeEnabled()
    await userEvent.click(saveButton)

    await vi.waitFor(() => {
      expect(mocks.updateAccount).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '李四',
          profile: expect.objectContaining({
            sex: 'male',
            birthDate: '1990-05-12',
          }),
        })
      )
      expect(mocks.setUserName).toHaveBeenCalledWith('李四')
      expect(mocks.toastSuccess).toHaveBeenCalledWith('已保存个人资料')
      expect(client.getQueryData(['account'])).toEqual(updatedAccount)
    })
    expect(mocks.currentOrgId).not.toHaveBeenCalled()
    expect(mocks.orgQuery).not.toHaveBeenCalled()
  })

  it('账号查询加载中与失败态分别显示骨架和重试', async () => {
    mocks.pending = true
    const loading = await renderSettings()
    expect(
      document.querySelector('[aria-busy="true"][aria-label="加载中"]')
    ).not.toBeNull()
    await loading.screen.unmount()

    mocks.pending = false
    mocks.error = new Error('接口暂时不可用')
    const failed = await renderSettings()
    await expect
      .element(failed.screen.getByText('接口暂时不可用'))
      .toBeInTheDocument()
    await expect
      .element(failed.screen.getByRole('button', { name: '重试' }))
      .toBeInTheDocument()
  })

  it('新密码不足 8 位时紧贴输入框报错且不提交', async () => {
    const { screen } = await renderSettings('/account/security')

    await userEvent.type(screen.getByPlaceholder('当前密码'), 'oldpass')
    await userEvent.type(
      screen.getByPlaceholder('新密码（至少 8 个字符）'),
      'short'
    )

    await expect
      .element(screen.getByText('新密码至少需要 8 个字符'))
      .toBeInTheDocument()
    await expect
      .element(screen.getByRole('button', { name: '修改密码' }))
      .toBeDisabled()
    expect(mocks.changePassword).not.toHaveBeenCalled()
  })

  it('修改密码成功后清空输入并提示', async () => {
    mocks.changePassword.mockResolvedValue({ changed: true })
    const { screen } = await renderSettings('/account/security')

    await userEvent.type(screen.getByPlaceholder('当前密码'), 'oldpass')
    await userEvent.type(
      screen.getByPlaceholder('新密码（至少 8 个字符）'),
      'newpass123'
    )
    await userEvent.click(screen.getByRole('button', { name: '修改密码' }))

    await vi.waitFor(() => {
      expect(mocks.changePassword).toHaveBeenCalledWith('oldpass', 'newpass123')
      expect(mocks.toastSuccess).toHaveBeenCalledWith('密码已修改')
    })
    await expect
      .element(screen.getByPlaceholder('当前密码'))
      .toHaveValue('')
    await expect
      .element(screen.getByPlaceholder('新密码（至少 8 个字符）'))
      .toHaveValue('')
  })
})
