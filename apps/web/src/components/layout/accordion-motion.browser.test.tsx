import { useState } from 'react'
import domainCss from '@/styles/domain.css?raw'
import '@/styles/index.css'
import indexCss from '@/styles/index.css?raw'
import { contrast, setTheme, THEME_MATRIX } from '@/test/contrast'
import { afterEach, describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'

function AccordionHarness() {
  const [open, setOpen] = useState(true)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger data-testid='accordion-trigger'>
        切换分组
      </CollapsibleTrigger>
      <CollapsibleContent
        className='yp-accordion-grid'
        data-testid='accordion-content'
      >
        <div className='bg-background p-2 text-foreground'>子项</div>
      </CollapsibleContent>
    </Collapsible>
  )
}

describe('Grid accordion motion', () => {
  afterEach(() => setTheme('default', false))

  it('开合使用 0fr→1fr Grid 过渡与共享动效 token，关闭态常驻但不可见（ADR-0029）', async () => {
    await render(<AccordionHarness />)

    const trigger = page.getByTestId('accordion-trigger')
    const content = page.getByTestId('accordion-content').element()
    await expect.element(trigger).toHaveAttribute('aria-expanded', 'true')

    await trigger.element().focus()
    await userEvent.keyboard('{Enter}')
    await expect
      .element(page.getByTestId('accordion-content'))
      .toHaveAttribute('data-state', 'closed')
    await expect.element(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect.element(trigger).toHaveFocus()

    // forceMount 保留关闭态节点，退出过渡后由 visibility 隐藏
    await new Promise((resolve) => setTimeout(resolve, 250))
    await expect
      .element(page.getByTestId('accordion-content'))
      .not.toBeVisible()

    const closing = getComputedStyle(content)
    expect(closing.animationName).toBe('none')
    expect(closing.transitionProperty).toContain('grid-template-rows')
    expect(closing.transitionProperty).toContain('visibility')
    expect(indexCss).toMatch(
      /grid-template-rows var\(--motion-exit\) var\(--ease-motion-in\)/
    )
    expect(indexCss).toMatch(
      /opacity var\(--motion-fast\) var\(--ease-motion-in\)/
    )

    await userEvent.keyboard('{Enter}')
    await expect
      .element(page.getByTestId('accordion-content'))
      .toHaveAttribute('data-state', 'open')
    await expect.element(trigger).toHaveAttribute('aria-expanded', 'true')
    await expect.element(trigger).toHaveFocus()

    const opening = getComputedStyle(content)
    expect(opening.transitionProperty).toContain('grid-template-rows')
    expect(indexCss).toMatch(
      /grid-template-rows var\(--motion-enter\) var\(--ease-motion-out\)/
    )
    expect(indexCss).toMatch(
      /opacity var\(--motion-enter\) var\(--ease-motion-out\)/
    )
    expect(indexCss).toMatch(/visibility 0s linear var\(--motion-exit\)/)
    expect(indexCss).toMatch(
      /\.yp-accordion-grid\s*\{[^}]*grid-template-rows:\s*0fr[^}]*visibility:\s*hidden[^}]*\}/
    )
    expect(indexCss).toMatch(
      /\[data-state='open'\]\s*\{[^}]*grid-template-rows:\s*1fr[^}]*visibility:\s*visible[^}]*\}/
    )
    expect(indexCss).toMatch(/min\(var\(--stagger-i, 0\), 6\)\s*\*\s*24ms/)
    expect(indexCss).toMatch(
      /\.yp-stagger-item\s*\{[^}]*opacity:\s*0[^}]*transform:\s*translateY\(4px\)/
    )
    expect(indexCss).toMatch(
      /\[data-state='open'\]\s*\.yp-stagger-item\s*\{[^}]*opacity:\s*1[^}]*transform:\s*translateY\(0\)/
    )
    expect(indexCss).not.toMatch(/@keyframes slideDown|@keyframes slideUp/)
  })

  it.each(THEME_MATRIX)(
    '四主题下折叠内容文本对比度达标（$name）',
    async ({ preset, dark }) => {
      setTheme(preset, dark)
      await render(<AccordionHarness />)
      const child = page.getByText('子项').element()
      const style = getComputedStyle(child)
      expect(
        contrast(style.color, style.backgroundColor)
      ).toBeGreaterThanOrEqual(4.5)
    }
  )

  it('prefers-reduced-motion 下动画降级为 0.01ms', () => {
    expect(domainCss).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration:\s*0\.01ms\s*!important/
    )
    expect(domainCss).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*transition-duration:\s*0\.01ms\s*!important/
    )
  })
})
