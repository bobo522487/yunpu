import {
  createContext,
  useContext,
  useEffect,
  type ReactNode,
} from 'react'

export interface ProjectShellContextValue {
  hasBusinessSidebar: boolean
  isSidebarOpen: boolean
  toggleBusinessSidebar: () => void
  shortcutLabel: string
  /** 业务侧栏收起态（或移动端未展开态）时渲染内嵌展开按钮；展开态返回 null。 */
  renderCollapsedSidebarToggle: () => ReactNode
  /** 通知外框当前页面已挂载内嵌顶栏，避免外框重复渲染左上角悬浮按钮。 */
  registerEmbeddedHeader: () => () => void
}

const ProjectShellContext = createContext<ProjectShellContextValue | null>(null)

export const ProjectShellProvider = ProjectShellContext.Provider

export function useProjectShell(): ProjectShellContextValue | null {
  return useContext(ProjectShellContext)
}

/**
 * 在自带 48px 顶栏的组件（如 WorkspaceFrame、BookWorkspaceTopBar）中调用，
 * 自动向 ProjectShellLayout 注册内嵌顶栏，并返回收起态侧栏展开按钮节点。
 */
export function useEmbeddedSidebarToggle(enabled = true): ReactNode {
  const shell = useProjectShell()
  const registerEmbeddedHeader = shell?.registerEmbeddedHeader

  useEffect(() => {
    if (!enabled || !registerEmbeddedHeader) return
    return registerEmbeddedHeader()
  }, [enabled, registerEmbeddedHeader])

  if (!enabled || !shell || !shell.hasBusinessSidebar || shell.isSidebarOpen) {
    return null
  }
  return shell.renderCollapsedSidebarToggle()
}
