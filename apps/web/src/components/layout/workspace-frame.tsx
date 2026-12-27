import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useEmbeddedSidebarToggle } from './project-shell-context'

export interface WorkspaceBreadcrumbItem {
  label: string
  to?: string
  params?: Record<string, string>
  onClick?: () => void
  icon?: ReactNode
  /** 自定义渲染内容（例如末级文档快切下拉菜单） */
  render?: ReactNode
}

export interface WorkspaceFrameProps {
  /** 顶部 48px 面包屑路径；末项自动高亮为当前视图标题。 */
  breadcrumbs?: readonly WorkspaceBreadcrumbItem[]
  /** 顶部左侧自定义内容（置于内嵌侧栏展开按钮之后、面包屑之前）。 */
  headerLeading?: ReactNode
  /** 顶部中部可选区域（例如视图内搜索框或轻量状态胶囊）。 */
  headerCenter?: ReactNode
  /** 顶部右侧操作区（主/次操作按钮）。 */
  headerActions?: ReactNode
  /** 是否隐藏顶部 48px 面包屑栏（默认显示）。 */
  hideHeader?: boolean
  /** 视图专属工具栏（40px）左侧：轻量幽灵按钮组（筛选/分组/排序/视图切换等）。 */
  toolbarLeading?: ReactNode
  /** 视图专属工具栏（40px）右侧：辅助图标按钮或统计。 */
  toolbarTrailing?: ReactNode
  /** 底部状态汇总条（32px）左侧内容。 */
  footerLeading?: ReactNode
  /** 底部状态汇总条（32px）右侧内容。 */
  footerTrailing?: ReactNode
  /**
   * 主内容区是否作为独立纵向滚动容器：
   * - true（默认）：适合列表、表单、设置等文档流页面；
   * - false：适合世系画布、谱文编辑器等内部自带滚动/缩放容器的全高工作区。
   */
  scrollable?: boolean
  /** 主内容区附加样式类。 */
  contentClassName?: string
  /** 外层容器附加样式类。 */
  className?: string
  children: ReactNode
}

export interface WorkspaceToolbarButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean
}

/**
 * NocoDB 风格视图工具栏幽灵按钮：28px 高度、12px 字号、无边框、悬浮浅灰底。
 */
export function WorkspaceToolbarButton({
  active = false,
  className,
  type = 'button',
  ...props
}: WorkspaceToolbarButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45',
        active
          ? 'bg-[var(--surface-active)] text-accent-foreground'
          : 'text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground',
        className
      )}
      {...props}
    />
  )
}

/**
 * 右侧主工作区统一四段式外框（ADR-0197）：
 * 1. 顶部轻量面包屑栏（48px，与左侧图标轨/二级侧栏顶栏严格齐平）
 * 2. 视图专属工具栏（40px，可选，幽灵按钮）
 * 3. 可独立滚动或独占画布的主内容区（flex-1 min-h-0）
 * 4. 可选底部状态汇总条（32px）
 */
export function WorkspaceFrame({
  breadcrumbs,
  headerLeading,
  headerCenter,
  headerActions,
  hideHeader = false,
  toolbarLeading,
  toolbarTrailing,
  footerLeading,
  footerTrailing,
  scrollable = true,
  contentClassName,
  className,
  children,
}: WorkspaceFrameProps) {
  const sidebarToggle = useEmbeddedSidebarToggle(!hideHeader)
  const hasToolbar = Boolean(toolbarLeading || toolbarTrailing)
  const hasFooter = Boolean(footerLeading || footerTrailing)

  return (
    <div
      data-slot='workspace-frame'
      className={cn(
        'flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background text-foreground',
        className
      )}
    >
      {!hideHeader && (
        <header
          data-slot='workspace-frame-header'
          data-testid='workspace-frame-header'
          className='flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 select-none'
        >
          <div className='flex min-w-0 items-center gap-2'>
            {sidebarToggle}
            {headerLeading}
            {breadcrumbs && breadcrumbs.length > 0 && (
              <nav
                aria-label='当前位置'
                data-testid='nc-project-topbar-breadcrumb'
                className='flex min-w-0 items-center gap-1 text-[13px]'
              >
                {breadcrumbs.map((item, idx) => {
                  const isLast = idx === breadcrumbs.length - 1
                  return (
                    <span
                      key={`${item.label}-${idx}`}
                      className='flex min-w-0 items-center gap-1'
                    >
                      {idx > 0 && (
                        <ChevronRight
                          size={13}
                          className='shrink-0 text-muted-foreground/60'
                          aria-hidden='true'
                        />
                      )}
                      {item.render ? (
                        item.render
                      ) : item.to && !isLast ? (
                        <Link
                          to={
                            item.params
                              ? Object.entries(item.params).reduce(
                                  (acc, [key, value]) =>
                                    acc.replace(`$${key}`, encodeURIComponent(value)),
                                  item.to
                                )
                              : item.to
                          }
                          className='inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground'
                        >
                          {item.icon}
                          <span className='truncate'>{item.label}</span>
                        </Link>
                      ) : item.onClick && !isLast ? (
                        <button
                          type='button'
                          onClick={item.onClick}
                          className='inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground'
                        >
                          {item.icon}
                          <span className='truncate'>{item.label}</span>
                        </button>
                      ) : (
                        <span
                          className={cn(
                            'inline-flex min-w-0 items-center gap-1.5 px-1 py-0.5',
                            isLast
                              ? 'font-semibold text-foreground'
                              : 'text-muted-foreground'
                          )}
                        >
                          {item.icon}
                          <span className='truncate'>{item.label}</span>
                        </span>
                      )}
                    </span>
                  )
                })}
              </nav>
            )}
          </div>

          {headerCenter && (
            <div className='hidden min-w-0 flex-1 items-center justify-center md:flex'>
              {headerCenter}
            </div>
          )}

          {headerActions && (
            <div className='flex shrink-0 items-center gap-1.5'>
              {headerActions}
            </div>
          )}
        </header>
      )}

      {hasToolbar && (
        <div
          role='toolbar'
          aria-label='视图工具栏'
          data-slot='workspace-frame-toolbar'
          data-testid='workspace-frame-toolbar'
          className='flex h-10 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-border bg-card px-3 select-none'
        >
          <div className='flex min-w-0 items-center gap-1'>
            {toolbarLeading}
          </div>
          {toolbarTrailing && (
            <div className='flex shrink-0 items-center gap-1'>
              {toolbarTrailing}
            </div>
          )}
        </div>
      )}

      <div
        data-slot='workspace-frame-content'
        data-testid='workspace-frame-content'
        className={cn(
          'relative min-h-0 min-w-0 flex-1',
          scrollable ? 'overflow-y-auto' : 'flex flex-col overflow-hidden',
          contentClassName
        )}
      >
        {children}
      </div>

      {hasFooter && (
        <footer
          data-slot='workspace-frame-footer'
          data-testid='workspace-frame-footer'
          className='flex h-8 shrink-0 items-center justify-between gap-3 border-t border-border bg-card px-3 text-[12px] text-muted-foreground select-none'
        >
          <div className='flex min-w-0 items-center gap-2.5'>
            {footerLeading}
          </div>
          {footerTrailing && (
            <div className='flex shrink-0 items-center gap-2.5'>
              {footerTrailing}
            </div>
          )}
        </footer>
      )}
    </div>
  )
}
