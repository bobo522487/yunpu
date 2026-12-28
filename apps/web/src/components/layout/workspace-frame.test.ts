import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const layoutDir = resolve(__dirname)

describe('NocoDB 工作台 App Shell 与四段式右侧框架约束（ADR-0197）', () => {
  it('左侧图标轨收窄至 56px 纯白细线，品牌 Logo 为 32px，导航项图标与文字分离、设置上方有 32px 分隔线', () => {
    const railSrc = readFileSync(
      resolve(layoutDir, 'project-mini-rail.tsx'),
      'utf8'
    )
    expect(railSrc).toContain('export const PROJECT_MINI_RAIL_WIDTH = 56')
    expect(railSrc).toContain('w-[56px]')
    expect(railSrc).toContain(
      'h-12 w-full shrink-0 items-center justify-center border-b border-border'
    )
    expect(railSrc).toContain("data-testid='nc-mini-sidebar-brand-logo'")
    expect(railSrc).toContain('h-8 w-8')
    expect(railSrc).toContain("data-slot='rail-icon'")
    expect(railSrc).toContain("data-slot='rail-label'")
    expect(railSrc).toContain("data-testid='nc-mini-rail-settings-divider'")
    expect(railSrc).toContain('w-[4px] rounded-r-[3px]')
    expect(railSrc).toContain("activeOptions={{ exact: item.key === 'home' }}")
    expect(railSrc).not.toContain('md:h-14')
    expect(railSrc).not.toContain('w-[75px]')
  })

  it('二级业务侧栏全模块统一 bg-sidebar、48px 顶栏基准线并内置家族切换下拉菜单', () => {
    const sidebarSrc = readFileSync(
      resolve(layoutDir, 'project-sidebar.tsx'),
      'utf8'
    )
    expect(sidebarSrc).toContain('bg-sidebar')
    expect(sidebarSrc).toContain('h-12 shrink-0')
    expect(sidebarSrc).toContain('FamilySwitcherDropdown')
    expect(sidebarSrc).not.toContain('md:h-14')
    expect(sidebarSrc).not.toContain('isArticlesRailMatched')
  })

  it('FamilySwitcherDropdown 提供 NocoDB 风格家族 ID 复制、多家族切换与快捷操作分组', () => {
    const switcherSrc = readFileSync(
      resolve(layoutDir, 'family-switcher-dropdown.tsx'),
      'utf8'
    )
    expect(switcherSrc).toContain("data-testid='nc-family-switcher-trigger'")
    expect(switcherSrc).toContain("data-testid='nc-family-switcher-menu'")
    expect(switcherSrc).toContain("data-testid='nc-family-switcher-copy-id'")
    expect(switcherSrc).toContain('切换家族')
    expect(switcherSrc).toContain('管理 / 新建家族')
    expect(switcherSrc).toContain('重命名家族')
    expect(switcherSrc).toContain('分享与邀请')
    expect(switcherSrc).toContain('导入数据')
    expect(switcherSrc).toContain('家族设置')
    expect(switcherSrc).toContain('删除家族')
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

  it('共享树组件与谱文/世系目录遵循 NocoDB 数据目录规范并统一使用文件夹与 LineageTreeIcon', () => {
    const treeSrc = readFileSync(
      resolve(layoutDir, '../common/Tree/Tree.tsx'),
      'utf8'
    )
    const treeItemSrc = readFileSync(
      resolve(layoutDir, '../common/Tree/components/TreeItem.tsx'),
      'utf8'
    )
    const articlePanelSrc = readFileSync(
      resolve(layoutDir, '../../features/project/components/ArticleTreePanel.tsx'),
      'utf8'
    )
    const lineagePanelSrc = readFileSync(
      resolve(layoutDir, '../../features/project/components/LineageTreePanel.tsx'),
      'utf8'
    )
    const railItemsSrc = readFileSync(
      resolve(layoutDir, 'project-mini-rail-items.ts'),
      'utf8'
    )

    const moreMenuSrc = readFileSync(
      resolve(layoutDir, '../../features/project/components/TreeNodeMoreMenu.tsx'),
      'utf8'
    )

    expect(treeSrc).toContain('const indentationWidth = 24;')
    expect(treeItemSrc).toContain('h-7 pl-2 pr-1 rounded-md')
    expect(treeItemSrc).toContain('data-slot="tree-drag-ghost"')
    expect(treeItemSrc).not.toContain('data-slot="tree-folder-chevron"')
    expect(treeItemSrc).toContain('MoreHorizontal')

    expect(moreMenuSrc).toContain('全部展开')
    expect(moreMenuSrc).toContain('全部折叠')
    expect(moreMenuSrc).toContain('重命名文件夹')
    expect(moreMenuSrc).toContain('删除文件夹')
    expect(moreMenuSrc).toContain('移动到...')

    expect(articlePanelSrc).toContain('data-testid="article-tree-create-btn"')
    expect(articlePanelSrc).toContain('SidebarCreateButton')
    expect(articlePanelSrc).toContain('新建文件夹')
    expect(articlePanelSrc).toContain('谱文 ID')
    expect(articlePanelSrc).not.toContain('新建卷目')

    expect(lineagePanelSrc).toContain('data-testid="lineage-tree-create-btn"')
    expect(lineagePanelSrc).toContain('SidebarCreateButton')
    expect(lineagePanelSrc).toContain('LineageTreeIcon')
    expect(lineagePanelSrc).toContain('新建文件夹')
    expect(lineagePanelSrc).toContain('世系 ID')
    expect(lineagePanelSrc).not.toContain('新建分组')
    expect(lineagePanelSrc).not.toContain('GitFork')

    expect(railItemsSrc).toContain('LineageTreeIcon')
    expect(railItemsSrc).not.toContain('GitBranch')
  })

  it('路线图第 3 步：全站基础控件高度统一为 32px/28px、Ghost 按钮中性悬浮、Table 具备细线网格密度', () => {
    const buttonSrc = readFileSync(
      resolve(layoutDir, '../ui/button.tsx'),
      'utf8'
    )
    const inputSrc = readFileSync(
      resolve(layoutDir, '../ui/input.tsx'),
      'utf8'
    )
    const selectSrc = readFileSync(
      resolve(layoutDir, '../ui/select.tsx'),
      'utf8'
    )
    const tabsSrc = readFileSync(
      resolve(layoutDir, '../ui/tabs.tsx'),
      'utf8'
    )
    const tableSrc = readFileSync(
      resolve(layoutDir, '../ui/table.tsx'),
      'utf8'
    )

    expect(buttonSrc).toContain("default: 'h-8 px-3 py-1.5 has-[>svg]:px-2.5'")
    expect(buttonSrc).toContain("sm: 'h-7 rounded-md gap-1.5 px-2.5 text-[12px] has-[>svg]:px-2'")
    expect(buttonSrc).toContain('hover:bg-[var(--surface-hover)] hover:text-foreground')
    expect(inputSrc).toContain('flex h-8 w-full')
    expect(selectSrc).toContain('data-[size=default]:h-8 data-[size=sm]:h-7')
    expect(tabsSrc).toContain('inline-flex h-8 w-fit')
    expect(tableSrc).toContain('h-8 border-r border-border/60')
    expect(tableSrc).toContain('h-9 border-r border-border/60')
  })

  it('世系独享上 1 下 3 描边方框图标，全站品牌 Logo（WorkspaceLogoIcon、AppTitle、导轨徽标与 favicon）统一为主题色「天天族谱」印章', () => {
    const iconSrc = readFileSync(
      resolve(layoutDir, '../icons/lineage-tree-icon.tsx'),
      'utf8'
    )
    const yunpuIconsSrc = readFileSync(
      resolve(layoutDir, '../common/YunpuIcons.tsx'),
      'utf8'
    )
    const appTitleSrc = readFileSync(
      resolve(layoutDir, 'app-title.tsx'),
      'utf8'
    )
    const miniRailSrc = readFileSync(
      resolve(layoutDir, 'project-mini-rail.tsx'),
      'utf8'
    )
    const faviconLightMode = readFileSync(
      resolve(layoutDir, '../../../public/images/favicon.svg'),
      'utf8'
    )
    const faviconDarkMode = readFileSync(
      resolve(layoutDir, '../../../public/images/favicon_light.svg'),
      'utf8'
    )

    // 世系专用上 1 下 3 空心方框图标保持完整
    expect(iconSrc).toContain('M14 9v10')
    expect(iconSrc).toContain('M5 19v-4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v4')
    expect(iconSrc).not.toContain('<circle')

    // 品牌 Logo 复用堂号印章 VermilionSeal 并跟随主题色 --primary / --primary-foreground
    expect(yunpuIconsSrc).toContain('VermilionSeal')
    expect(yunpuIconsSrc).toContain('sealText="天天族谱"')
    expect(yunpuIconsSrc).toContain('sealBg="var(--primary)"')
    expect(yunpuIconsSrc).toContain('sealFg="var(--primary-foreground)"')
    expect(appTitleSrc).toContain('WorkspaceLogoIcon')
    expect(appTitleSrc).toContain('天天族谱')
    expect(miniRailSrc).toContain('WorkspaceLogoIcon')
    expect(miniRailSrc).toContain('天天族谱')

    // 浏览器 favicon 使用默认主题色的 2×2 右起竖排「天天族谱」印章
    for (const svgSrc of [faviconLightMode, faviconDarkMode]) {
      expect(svgSrc).toContain('aria-label="天天族谱"')
      expect(svgSrc).toContain('<text x="27" y="13.5">天</text>')
      expect(svgSrc).toContain('<text x="27" y="27.5">天</text>')
      expect(svgSrc).toContain('<text x="13" y="13.5">族</text>')
      expect(svgSrc).toContain('<text x="13" y="27.5">谱</text>')
    }
  })

  it('全站目录树（家族设置、个人设置、谱文图库分组与版式工作台大纲）均统一复用共享 StaticTree 原语', () => {
    const familySidebarSrc = readFileSync(
      resolve(layoutDir, '../../features/project/components/FamilyManagementSidebar.tsx'),
      'utf8'
    )
    const imageFolderSidebarSrc = readFileSync(
      resolve(layoutDir, '../../features/articles/components/ArticleImageFolderSidebar.tsx'),
      'utf8'
    )
    const outlineSrc = readFileSync(
      resolve(layoutDir, '../../features/books/workbench/FamilySettingsOutline.tsx'),
      'utf8'
    )

    for (const src of [familySidebarSrc, imageFolderSidebarSrc, outlineSrc]) {
      expect(src).toContain('StaticTree')
      expect(src).toContain('NocoFolderIcon')
    }
    expect(familySidebarSrc).not.toContain('ChevronDown')
    expect(outlineSrc).not.toContain('ChevronDown')
    expect(outlineSrc).toContain('LineageTreeIcon')
  })
})
