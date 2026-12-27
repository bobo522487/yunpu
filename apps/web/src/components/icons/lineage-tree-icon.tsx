import type { SVGProps } from 'react'

export interface LineageTreeIconProps extends SVGProps<SVGSVGElement> {
  size?: number | string
  strokeWidth?: number | string
}

/**
 * 云谱三分支世系树图标（源自品牌 Logo 徽标，兼容 LucideIcon 的 size / strokeWidth / className 接口）。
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
      xmlns='http://www.w3.org/2000/svg'
      aria-hidden='true'
      className={className}
      {...props}
    >
      {/* 顶部祖源节点 */}
      <circle cx='12' cy='5.5' r='2.25' fill='currentColor' />
      {/* 主干与三支世系连线 */}
      <path
        d='M12 7.75V12M12 12H6.5V15.5M12 12H17.5V15.5M12 12V16'
        stroke='currentColor'
        strokeWidth={strokeWidth}
        strokeLinecap='round'
        strokeLinejoin='round'
      />
      {/* 下级三房节点 */}
      <circle cx='6.5' cy='17.75' r='2' fill='currentColor' />
      <circle cx='12' cy='18.25' r='2' fill='currentColor' />
      <circle cx='17.5' cy='17.75' r='2' fill='currentColor' />
    </svg>
  )
}
