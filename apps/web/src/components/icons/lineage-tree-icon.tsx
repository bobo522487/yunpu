import type { SVGProps } from 'react'

export interface LineageTreeIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string
  strokeWidth?: number | string
}

/**
 * 云谱品牌与世系「上 1 下 3」节点图标（源自 Lucide Network 描边方框几何语言，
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
      viewBox='0 0 24 24'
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
      <rect x='10' y='2' width='4' height='4' rx='1' />
      <rect x='2' y='17' width='4' height='4' rx='1' />
      <rect x='10' y='17' width='4' height='4' rx='1' />
      <rect x='18' y='17' width='4' height='4' rx='1' />
      <path d='M12 6v11' />
      <path d='M4 17v-4a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v4' />
    </svg>
  )
}
