import '@/styles/index.css'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-react'
import { SidebarProvider } from '@/components/ui/sidebar'
import { LayoutProvider } from '@/context/layout-provider'
import { ThemeProvider } from '@/context/theme-provider'
import { getCookie, setCookie } from '@/lib/cookies'
import {
  BUSINESS_SIDEBAR_DEFAULT_WIDTH,
  usePreferencesStore,
} from '@/store/usePreferencesStore'
import { clearCookies } from '@/test-utils/cookies'
import { AccountPreferencesPage } from './AccountPreferencesPage'

const mocks = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: {
    success: mocks.toastSuccess,
    error: vi.fn(),
  },
}))

async function renderPreferences(
  sidebarDefaultOpen = getCookie('sidebar_state') !== 'false'
) {
  return await render(
    <ThemeProvider>
      <LayoutProvider>
        <SidebarProvider defaultOpen={sidebarDefaultOpen}>
          <AccountPreferencesPage />
        </SidebarProvider>
      </LayoutProvider>
    </ThemeProvider>
  )
}

describe('个人设置 / 外观与偏好', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    clearCookies()
    usePreferencesStore.setState({
      themeMode: 'system',
      isDarkMode: false,
      theme: 'default',
      businessSidebarWidth: BUSINESS_SIDEBAR_DEFAULT_WIDTH,
    })
    document.documentElement.classList.remove('light', 'dark')
    delete document.documentElement.dataset.preset
    await page.viewport(1280, 800)
  })

  it('四组单选切换后立即生效，并在重新挂载后保持', async () => {
    const screen = await renderPreferences()

    // 主题模式
    await userEvent.click(screen.getByRole('radio', { name: '主题模式：深色' }))
    await vi.waitFor(() => {
      expect(usePreferencesStore.getState().themeMode).toBe('dark')
    })
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    // 配色预设
    await userEvent.click(
      screen.getByRole('radio', { name: '配色预设：暖阳暮色' })
    )
    await vi.waitFor(() => {
      expect(usePreferencesStore.getState().theme).toBe('solar-dusk')
    })
    expect(document.documentElement.dataset.preset).toBe('solar-dusk')

    // 组织侧栏样式
    await userEvent.click(
      screen.getByRole('radio', { name: '组织侧栏样式：悬浮' })
    )
    await vi.waitFor(() => expect(getCookie('layout_variant')).toBe('floating'))

    // 组织侧栏布局
    await userEvent.click(
      screen.getByRole('radio', { name: '组织侧栏布局：图标折叠' })
    )
    await vi.waitFor(() => expect(getCookie('layout_collapsible')).toBe('icon'))
    await vi.waitFor(() => expect(getCookie('sidebar_state')).toBe('false'))

    await screen.unmount()
    const again = await renderPreferences()

    await expect
      .element(again.getByRole('radio', { name: '主题模式：深色' }))
      .toHaveAttribute('data-state', 'checked')
    await expect
      .element(again.getByRole('radio', { name: '配色预设：暖阳暮色' }))
      .toHaveAttribute('data-state', 'checked')
    await expect
      .element(again.getByRole('radio', { name: '组织侧栏样式：悬浮' }))
      .toHaveAttribute('data-state', 'checked')
    await expect
      .element(again.getByRole('radio', { name: '组织侧栏布局：图标折叠' }))
      .toHaveAttribute('data-state', 'checked')
  })

  it('总重置恢复全部外观与布局偏好（含业务侧栏宽度）并提示成功', async () => {
    setCookie('sidebar_width', '320')
    const screen = await renderPreferences()
    const resetButton = screen.getByRole('button', {
      name: '重置外观与布局',
    })

    await userEvent.click(screen.getByRole('radio', { name: '主题模式：深色' }))
    await userEvent.click(
      screen.getByRole('radio', { name: '配色预设：暖阳暮色' })
    )
    await userEvent.click(
      screen.getByRole('radio', { name: '组织侧栏样式：内嵌' })
    )
    await userEvent.click(
      screen.getByRole('radio', { name: '组织侧栏布局：抽屉隐藏' })
    )

    await vi.waitFor(() => {
      expect(usePreferencesStore.getState().themeMode).toBe('dark')
      expect(getCookie('layout_variant')).toBe('inset')
      expect(getCookie('layout_collapsible')).toBe('offcanvas')
    })
    await expect.element(resetButton).toBeEnabled()

    await userEvent.click(resetButton)

    await vi.waitFor(() => {
      expect(getCookie('sidebar_state')).toBe('true')
      expect(getCookie('layout_variant')).toBe('sidebar')
      expect(getCookie('layout_collapsible')).toBe('icon')
      expect(getCookie('sidebar_width')).toBeUndefined()
      expect(usePreferencesStore.getState().themeMode).toBe('system')
      expect(usePreferencesStore.getState().theme).toBe('default')
      expect(usePreferencesStore.getState().businessSidebarWidth).toBe(
        BUSINESS_SIDEBAR_DEFAULT_WIDTH
      )
      expect(document.documentElement.dataset.preset).toBe('default')
    })
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已重置外观与布局偏好')
  })

  it('默认态下总重置按钮禁用', async () => {
    const screen = await renderPreferences()

    await expect
      .element(screen.getByRole('button', { name: '重置外观与布局' }))
      .toBeDisabled()
  })

  it('窄屏隐藏两组组织侧栏设置，主题与配色仍可见', async () => {
    await page.viewport(390, 844)
    const screen = await renderPreferences()

    // 窄屏下两组组织侧栏设置以 display:none 隐藏，因此不会出现在 ARIA 树中。
    for (const name of ['组织侧栏样式', '组织侧栏布局']) {
      const element = document.querySelector<HTMLElement>(
        `[role="radiogroup"][aria-label="${name}"]`
      )
      expect(element).not.toBeNull()
      // 祖先容器 display:none 后，子元素不会生成任何布局矩形。
      expect(element!.getClientRects()).toHaveLength(0)
    }
    await expect
      .element(screen.getByRole('radiogroup', { name: '主题模式' }))
      .toBeVisible()
    await expect
      .element(screen.getByRole('radiogroup', { name: '配色预设' }))
      .toBeVisible()
  })
})
