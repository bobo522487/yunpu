import '@/styles/index.css'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import AuthPreviewStage from './AuthPreviewStage'

const PREVIEW_IMAGES = [
  '/images/auth/preview-lineage.webp',
  '/images/auth/preview-article.webp',
  '/images/auth/preview-book.webp',
]

function previewImages() {
  return Array.from(
    document.querySelectorAll<HTMLImageElement>('img[src^="/images/auth/"]')
  )
}

function activePreviewSrc(): string | null | undefined {
  return previewImages()
    .find((img) => getComputedStyle(img).opacity === '1')
    ?.getAttribute('src')
}

describe('AuthPreviewStage 左侧预览截图', () => {
  beforeEach(async () => {
    await page.viewport(1440, 900)
  })

  it('三张处理后的截图均能加载，默认激活世系', async () => {
    await render(<AuthPreviewStage />)

    expect(previewImages().map((img) => img.getAttribute('src'))).toEqual(
      PREVIEW_IMAGES
    )
    await vi.waitFor(() => {
      for (const img of previewImages()) {
        expect(img.complete).toBe(true)
        expect(img.naturalWidth).toBeGreaterThan(0)
      }
    })
    await vi.waitFor(() => {
      expect(activePreviewSrc()).toBe(PREVIEW_IMAGES[0])
    })
  })

  it('点击与方向键切换标签时，激活的截图随之切换', async () => {
    const screen = await render(<AuthPreviewStage />)

    await userEvent.click(screen.getByRole('tab', { name: '谱书' }))
    await expect
      .element(screen.getByRole('tab', { name: '谱书' }))
      .toHaveAttribute('aria-selected', 'true')
    await vi.waitFor(() => {
      expect(activePreviewSrc()).toBe(PREVIEW_IMAGES[2])
    })

    await userEvent.keyboard('{ArrowLeft}')
    await expect
      .element(screen.getByRole('tab', { name: '谱文' }))
      .toHaveAttribute('aria-selected', 'true')
    await vi.waitFor(() => {
      expect(activePreviewSrc()).toBe(PREVIEW_IMAGES[1])
    })
  })
})
