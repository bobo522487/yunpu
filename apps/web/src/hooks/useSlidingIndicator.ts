import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

export type SlidingIndicatorState = {
  y: number
  height: number
  animated: boolean
}

export const RAIL_ICON_INDICATOR_HEIGHT = 22

type UseSlidingIndicatorOptions = {
  containerRef: RefObject<HTMLElement | null>
  activeKey: string
}

/**
 * 图标导航条滑动书签指示器：只测量 DOM，不参与布局决策。
 * 首屏不动画；之后入口切换与尺寸变化触发入场动画，滚动跟随不动画。
 * 当导航项采用「图标盒 + 标签」分离布局（存在 [data-slot="rail-icon"]）时，
 * 指示条固定 22px 高度并垂直居中对齐图标盒（参照 NocoDB nc-rail-pill）。
 */
export function useSlidingIndicator({
  containerRef,
  activeKey,
}: UseSlidingIndicatorOptions): SlidingIndicatorState {
  const [indicator, setIndicator] = useState<SlidingIndicatorState>({
    y: 0,
    height: 0,
    animated: false,
  })
  const hasMountedRef = useRef(false)
  const lastGeometryRef = useRef<{ y: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    const selector = `[data-nav-key="${CSS.escape(activeKey)}"]`
    const measure = (allowAnimation: boolean) => {
      const target = container.querySelector<HTMLElement>(selector)
      if (!target) return

      const containerRect = container.getBoundingClientRect()
      const iconBox = target.querySelector<HTMLElement>('[data-slot="rail-icon"]')

      let y: number
      let height: number

      if (iconBox) {
        const iconRect = iconBox.getBoundingClientRect()
        height = RAIL_ICON_INDICATOR_HEIGHT
        y = Math.round(
          iconRect.top -
            containerRect.top +
            container.scrollTop +
            (iconRect.height - height) / 2
        )
      } else {
        const targetRect = target.getBoundingClientRect()
        y = Math.round(targetRect.top - containerRect.top + container.scrollTop)
        height = Math.round(targetRect.height)
      }

      const last = lastGeometryRef.current

      if (!allowAnimation && last && last.y === y && last.height === height) {
        return
      }

      lastGeometryRef.current = { y, height }
      setIndicator({
        y,
        height,
        animated: allowAnimation && hasMountedRef.current,
      })
      hasMountedRef.current = true
    }

    measure(true)

    const observer = new ResizeObserver(() => measure(false))
    observer.observe(container)
    container
      .querySelectorAll<HTMLElement>('[data-nav-key]')
      .forEach((element) => observer.observe(element))

    const handleScroll = () => measure(false)
    container.addEventListener('scroll', handleScroll, { passive: true })

    return () => {
      observer.disconnect()
      container.removeEventListener('scroll', handleScroll)
    }
  }, [containerRef, activeKey])

  return indicator
}
