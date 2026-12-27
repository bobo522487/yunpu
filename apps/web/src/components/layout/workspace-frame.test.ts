import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const layoutDir = resolve(__dirname)

describe('NocoDB 工作台 App Shell 与四段式右侧框架约束（ADR-0197）', () => {
  it('左侧图标轨收窄至 56px 纯白细线并锁定 48px 顶部基准线', () => {
    const railSrc = readFileSync(
      resolve(layoutDir, 'project-mini-rail.tsx'),
      'utf8'
    )
    expect(railSrc).toContain('export const PROJECT_MINI_RAIL_WIDTH = 56')
    expect(railSrc).toContain('w-[56px]')
    expect(railSrc).toContain(
      'h-12 w-full shrink-0 items-center justify-center border-b border-border'
    )
    expect(railSrc).not.toContain('md:h-14')
    expect(railSrc).not.toContain('w-[75px]')
  })

  it('二级业务侧栏全模块统一 bg-sidebar 与 48px 顶栏基准线', () => {
    const sidebarSrc = readFileSync(
      resolve(layoutDir, 'project-sidebar.tsx'),
      'utf8'
    )
    expect(sidebarSrc).toContain('bg-sidebar')
    expect(sidebarSrc).toContain('h-12 shrink-0')
    expect(sidebarSrc).not.toContain('md:h-14')
    expect(sidebarSrc).not.toContain('isArticlesRailMatched')
  })

  it('ProjectShellLayout 使用 56px 偏移并通过 ProjectShellProvider 消除内嵌顶栏时的悬浮按钮', () => {
    const shellSrc = readFileSync(
      resolve(layoutDir, 'project-shell-layout.tsx'),
      'utf8'
    )
    expect(shellSrc).toContain('leftOffset: PROJECT_MINI_RAIL_WIDTH')
    expect(shellSrc).toContain('ProjectShellProvider')
    expect(shellSrc).toContain('embeddedHeaderCount === 0')
  })

  it('WorkspaceFrame 提供四段式插槽并内嵌收起态侧栏展开按钮', () => {
    const frameSrc = readFileSync(
      resolve(layoutDir, 'workspace-frame.tsx'),
      'utf8'
    )
    expect(frameSrc).toContain('useEmbeddedSidebarToggle')
    expect(frameSrc).toContain("data-testid='workspace-frame-header'")
    expect(frameSrc).toContain("data-testid='workspace-frame-toolbar'")
    expect(frameSrc).toContain("data-testid='workspace-frame-content'")
    expect(frameSrc).toContain("data-testid='workspace-frame-footer'")
    expect(frameSrc).toContain('h-12 shrink-0')
    expect(frameSrc).toContain('h-10 shrink-0')
    expect(frameSrc).toContain('h-8 shrink-0')
  })
})
