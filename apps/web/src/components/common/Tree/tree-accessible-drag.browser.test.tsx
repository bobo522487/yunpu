import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { userEvent } from 'vitest/browser'
import { Tree } from './Tree'
import type { TreeItem as TreeItemType } from './types'

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

function makeItems(): TreeItemType[] {
  return [
    { id: 'a', children: [], data: { name: '甲节点' } },
    { id: 'b', children: [], data: { name: '乙节点' } },
    {
      id: 'p',
      children: [{ id: 'p1', children: [], data: { name: '子项' } }],
      collapsed: false,
      data: { name: '父节点' },
    },
    {
      id: 'q',
      children: [{ id: 'q1', children: [], data: { name: '隐藏子项' } }],
      collapsed: true,
      data: { name: '折叠节点' },
    },
  ]
}

function TreeHarness({ activeId }: { activeId?: string | null }) {
  const [items, setItems] = useState(makeItems)
  return (
    <div>
      <Tree
        items={items}
        onItemsChange={setItems}
        activeId={activeId}
        collapsible
      />
      <output data-testid='tree-order'>
        {items.map((item) => item.data?.name ?? item.id).join(',')}
      </output>
    </div>
  )
}

function dragHandle(id: string) {
  const handle = document.querySelector(
    `[data-tree-item-id="${id}"] [role="button"]`
  )
  if (!(handle instanceof HTMLElement)) {
    throw new Error(`missing drag handle for ${id}`)
  }
  return handle
}

async function trackLiveRegion() {
  await vi.waitFor(() => {
    expect(document.querySelector('[role="status"]')).not.toBeNull()
  })
  const region = document.querySelector('[role="status"]')!
  const texts = [region.textContent ?? '']
  const observer = new MutationObserver(() => {
    const text = region.textContent ?? ''
    if (texts[texts.length - 1] !== text) {
      texts.push(text)
    }
  })
  observer.observe(region, { characterData: true, childList: true, subtree: true })
  return { texts, stop: () => observer.disconnect() }
}

function mockReducedMotion(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === reducedMotionQuery ? matches : false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList
  )
}

describe('Tree 可访问拖拽', () => {
  afterEach(() => vi.restoreAllMocks())

  it('提供 tree / treeitem 语义、层级、展开状态与选中态', async () => {
    await render(<TreeHarness activeId='b' />)

    expect(document.querySelector('[role="tree"]')).not.toBeNull()
    const node = (id: string) =>
      document.querySelector(`[data-tree-item-id="${id}"]`)

    expect(node('a')?.getAttribute('role')).toBe('treeitem')
    expect(node('a')?.getAttribute('aria-level')).toBe('1')
    expect(node('a')?.hasAttribute('aria-expanded')).toBe(false)
    expect(node('a')?.getAttribute('aria-selected')).toBe('false')

    expect(node('b')?.getAttribute('aria-selected')).toBe('true')

    expect(node('p')?.getAttribute('aria-expanded')).toBe('true')
    expect(node('p1')?.getAttribute('aria-level')).toBe('2')

    expect(node('q')?.getAttribute('aria-expanded')).toBe('false')
  })

  it('键盘拖拽真实改变顺序并播报中文', async () => {
    await render(<TreeHarness />)
    const live = await trackLiveRegion()

    dragHandle('a').focus()
    await userEvent.keyboard(' ')
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard(' ')

    await vi.waitFor(() => {
      expect(
        document.querySelector('[data-testid="tree-order"]')?.textContent
      ).toContain('乙节点,甲节点')
    })
    expect(live.texts.some((text) => /已拿起「甲节点」/.test(text))).toBe(true)
    expect(live.texts.some((text) => /乙节点/.test(text))).toBe(true)
    expect(
      live.texts.some((text) =>
        /已将「甲节点」移动到「乙节点」位置/.test(text)
      )
    ).toBe(true)
    live.stop()
  })

  it('取消拖拽时播报中文', async () => {
    await render(<TreeHarness />)
    const live = await trackLiveRegion()

    dragHandle('a').focus()
    await userEvent.keyboard(' ')
    await userEvent.keyboard('{Escape}')

    await vi.waitFor(() => {
      expect(live.texts.some((text) => /已取消移动「甲节点」/.test(text))).toBe(
        true
      )
    })
    live.stop()
  })

  it('默认渲染 DragOverlay', async () => {
    mockReducedMotion(false)
    await render(<TreeHarness />)

    dragHandle('a').focus()
    await userEvent.keyboard(' ')

    await vi.waitFor(() => {
      expect(document.querySelector('.tree-drag-overlay')).not.toBeNull()
    })
  })

  it('prefers-reduced-motion 下不渲染 DragOverlay 但仍可键盘排序', async () => {
    mockReducedMotion(true)
    await render(<TreeHarness />)
    const live = await trackLiveRegion()

    dragHandle('a').focus()
    await userEvent.keyboard(' ')

    await vi.waitFor(() => {
      expect(live.texts.some((text) => /已拿起「甲节点」/.test(text))).toBe(true)
    })
    expect(document.querySelector('.tree-drag-overlay')).toBeNull()

    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard(' ')
    await vi.waitFor(() => {
      expect(
        document.querySelector('[data-testid="tree-order"]')?.textContent
      ).toContain('乙节点,甲节点')
    })
    live.stop()
  })
})
