import type { SVGProps } from 'react'

export interface LineageTreeIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string
  strokeWidth?: number | string
}

/**
 * 云谱品牌与世系「上 1 下 3」空心节点图标（严格延续 Lucide Network 的 6×6 空心圆角方框比例，
 * 兼容 LucideIcon 的 size / strokeWidth / className 接口）。
 */
export function LineageTreeIcon({
  size = 18,
  strokeWidth = 2,
  className,
  ...props
}: LineageTreeIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 28 28'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      xmlns='http://www.w3.org/2000/svg'
      aria-hidden='true'
      className={className}
      {...props}
    >
      <rect x='11' y='3' width='6' height='6' rx='1' />
      <rect x='2' y='19' width='6' height='6' rx='1' />
      <rect x='11' y='19' width='6' height='6' rx='1' />
      <rect x='20' y='19' width='6' height='6' rx='1' />
      <path d='M14 9v10' />
      <path d='M5 19v-4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v4' />
    </svg>
  )
}
