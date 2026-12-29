import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { AuthenticatedLayout } from '@/components/layout/authenticated-layout'

vi.mock('@/components/layout/project-shell-layout', () => ({
  ProjectShellLayout: ({ children }: { children?: ReactNode }) => (
    <div data-testid='mock-project-shell'>{children}</div>
  ),
}))

vi.mock('@/context/search-provider', () => ({
  SearchProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
}))

describe('AuthenticatedLayout 单一业务工作台外框（ADR-0078）', () => {
  it('挂载 SkipToMain 与 ProjectShellLayout，且不再渲染旧组织侧栏', async () => {
    const screen = await render(
      <AuthenticatedLayout>
        <div data-testid='workspace-child'>工作台内容</div>
      </AuthenticatedLayout>
    )

    await expect
      .element(screen.getByRole('link', { name: 'Skip to Main' }))
      .toBeInTheDocument()
    await expect
      .element(screen.getByTestId('mock-project-shell'))
      .toBeInTheDocument()
    await expect
      .element(screen.getByTestId('workspace-child'))
      .toHaveTextContent('工作台内容')

    expect(document.querySelector('[data-testid="nc-org-sidebar"]')).toBeNull()
    expect(
      document.querySelector('[data-testid="nc-org-sidebar-separator"]')
    ).toBeNull()
  })
})
