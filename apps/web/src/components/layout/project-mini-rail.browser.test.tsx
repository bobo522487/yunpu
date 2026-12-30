import { useRef, useState, type ReactNode } from 'react'
import '@/styles/index.css'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { ProjectMiniRail } from './project-mini-rail'
import {
  RAIL_ICON_INDICATOR_HEIGHT,
  useSlidingIndicator,
} from '@/hooks/useSlidingIndicator'
import { contrast, setTheme, THEME_MATRIX } from '@/test/contrast'

const mocks = vi.hoisted(() => ({ pathname: '/projects/p1/lineage' }))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual,
    useLocation: ({
      select,
    }: {
      select?: (loc: { pathname: string }) => unknown
    } = {}) =>
      select
        ? select({ pathname: mocks.pathname })
        : { pathname: mocks.pathname },
    Link: ({
      to,
      children,
      className,
      activeOptions: _activeOptions,
      activeProps: _activeProps,
      ...rest
    }: {
      to: string
      children: ReactNode
      className?: string
      activeOptions?: unknown
      activeProps?: unknown
    } & Record<string, unknown>) => (
      <a href={to} className={className} {...rest}>
        {children}
      </a>
    ),
  }
})

vi.mock('@/features/dashboard/queries', () => ({
  useProjectQuery: () => ({ data: { id: 'p1', myRole: 'owner' } }),
  useFamilyLayoutConfigQuery: () => ({ data: null }),
}))

vi.mock('@/features/census/queries', () => ({
  useCensusPendingCountQuery: () => ({ data: { pendingCount: 0 } }),
}))

vi.mock('./updates-bell', () => ({
  UpdatesBell: () => (
    <button type='button' data-testid='nc-mini-sidebar-updates-bell'>
      动态
    </button>
  ),
}))

vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}))

function IndicatorHarness() {
  const [activeKey, setActiveKey] = useState('first')
  const containerRef = useRef<HTMLElement>(null)
  const indicator = useSlidingIndicator({ containerRef, activeKey })
  const keys = ['first', 'second']

  return (
    <div>
      <nav ref={containerRef} data-testid='harness-nav' className='relative'>
        {keys.map((key) => (
          <button key={key} data-nav-key={key} type='button'>
            {key}
          </button>
        ))}
      </nav>
      <button type='button' onClick={() => setActiveKey('second')}>
        切换
      </button>
      <span
        data-testid='harness-indicator'
        data-animated={indicator.animated}
        style={{
          height: indicator.height,
          transform: `translateY(${indicator.y}px)`,
          transitionDuration: indicator.animated
            ? 'var(--motion-enter)'
            : '0s',
        }}
      />
    </div>
  )
}

describe('图标导航条滑动书签指示器（Seam A/D）', () => {
  beforeEach(() => {
    mocks.pathname = '/projects/p1/lineage'
  })

  afterEach(() => setTheme('default', false))

  it.each(THEME_MATRIX)(
    '首屏不动画，22px 指示器居中对齐图标盒，图标与文字分离且四主题对比达标（$name）',
    async ({ preset, dark }) => {
      setTheme(preset, dark)
      const screen = await render(<ProjectMiniRail projectId='p1' />)

      const active = screen.getByTestId('nc-mini-sidebar-lineage')
      await expect.element(active).toHaveAttribute('aria-current', 'page')
      expect(
        document.querySelector('[data-testid="nc-mini-sidebar-home"]')
      ).toBeNull()
      const articles = screen.getByTestId('nc-mini-sidebar-articles')
      expect(articles.element().getAttribute('aria-current')).toBeNull()
      expect(
        document.querySelector('[data-testid="nc-mini-sidebar-updates-bell"]')
      ).not.toBeNull()

      const settingsDivider = document.querySelector(
        '[data-testid="nc-mini-rail-settings-divider"]'
      )
      expect(settingsDivider).not.toBeNull()

      const indicator = document.querySelector(
        '[data-testid="nc-mini-rail-indicator"]'
      )!
      expect(indicator).not.toBeNull()
      expect(indicator.getAttribute('aria-hidden')).toBe('true')
      expect(getComputedStyle(indicator).transitionDuration).toBe('0s')

      const activeIcon = active.element().querySelector('[data-slot="rail-icon"]')!
      const activeLabel = active.element().querySelector('[data-slot="rail-label"]')!
      const iconRect = activeIcon.getBoundingClientRect()
      const indicatorRect = indicator.getBoundingClientRect()

      expect(indicatorRect.height).toBeCloseTo(RAIL_ICON_INDICATOR_HEIGHT, 0)
      expect(indicatorRect.top + indicatorRect.height / 2).toBeCloseTo(
        iconRect.top + iconRect.height / 2,
        0
      )

      const rail = document.querySelector('[data-testid="nc-mini-sidebar-v2"]')!
      const railBg = getComputedStyle(rail).backgroundColor
      const indicatorStyle = getComputedStyle(indicator)
      const activeIconStyle = getComputedStyle(activeIcon)
      const activeLabelStyle = getComputedStyle(activeLabel)

      expect(activeIconStyle.backgroundColor).not.toBe('rgba(0, 0, 0, 0)')
      expect(activeLabelStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)')
      expect(
        contrast(indicatorStyle.backgroundColor, railBg)
      ).toBeGreaterThanOrEqual(3)
      expect(
        contrast(activeIconStyle.color, activeIconStyle.backgroundColor)
      ).toBeGreaterThanOrEqual(4.5)
      expect(
        contrast(activeLabelStyle.color, railBg)
      ).toBeGreaterThanOrEqual(4.5)
    }
  )

  it('切换当前入口后指示器启用入场动画', async () => {
    const screen = await render(<IndicatorHarness />)
    const indicator = screen.getByTestId('harness-indicator')
    await expect.element(indicator).toHaveAttribute('data-animated', 'false')

    await userEvent.click(screen.getByRole('button', { name: '切换' }))
    await expect.element(indicator).toHaveAttribute('data-animated', 'true')
    expect(getComputedStyle(indicator.element()).transitionDuration).toBe(
      '0.22s'
    )
  })
})
