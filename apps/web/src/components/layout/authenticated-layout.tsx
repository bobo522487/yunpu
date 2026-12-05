import { type ReactNode } from 'react'
import { LayoutProvider } from '@/context/layout-provider'
import { SearchProvider } from '@/context/search-provider'
import { SidebarProvider } from '@/components/ui/sidebar'
import { ProjectShellLayout } from '@/components/layout/project-shell-layout'
import { SkipToMain } from '@/components/skip-to-main'

type AuthenticatedLayoutProps = {
  children?: ReactNode
}

/**
 * 单一业务工作台外框（ADR-0078）：
 * 彻底移除外层组织侧边栏壳，全站登录态统一使用 ProjectShellLayout + ProjectMiniRail。
 */
export function AuthenticatedLayout({ children }: AuthenticatedLayoutProps) {
  return (
    <SearchProvider>
      <LayoutProvider>
        <SidebarProvider defaultOpen={false} shortcutEnabled={false}>
          <SkipToMain />
          <ProjectShellLayout>{children}</ProjectShellLayout>
        </SidebarProvider>
      </LayoutProvider>
    </SearchProvider>
  )
}
