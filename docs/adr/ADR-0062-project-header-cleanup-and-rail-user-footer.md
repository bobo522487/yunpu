# ADR-0062: 家族项目页头去噪与图标导航条底部用户入口统一

- **状态**: 已采纳
- **日期**: 2026-12-04
- **涉及范围**: `apps/web/src/components/layout/`、`apps/web/src/components/profile-dropdown.tsx`、`docs/glossary.md`

## 背景

在家族项目工作台（`ProjectShellLayout`）中，顶部页头（`AppHeader`）右上角仍挂载了全局「搜索」「明暗主题切换」与「用户头像」，导致：

1. **编辑页头视觉噪音偏高**：谱系、谱文、谱书页面顶部已承载面包屑与居中 `[ 编辑 | 预览 ]` 切换，右上角再堆叠三个全局控件与业务操作无关；
2. **用户入口与组织空间不一致**：组织空间（`AppSidebar`）将当前账号入口放在左侧栏最下方（`SidebarFooter` + `NavUser`），而家族项目却放在右上角，心智割裂。

## 决策

1. **家族项目页头去噪**：`AppHeader` 新增 `showGlobalControls?: boolean`（默认 `true`，保持组织空间页头兼容）；`ProjectShellLayout` 传入 `showGlobalControls={false}`，移除家族项目页头右上角的搜索（`Search`）、明暗切换（`ThemeSwitch`）与用户菜单（`ProfileDropdown`），右上角仅保留页面业务动作（如谱系统计按钮）。
2. **用户入口下沉至图标导航条最下方**：在 `ProjectMiniRail` 底部增加独立的 `border-t` 页脚区域，挂载 `<ProfileDropdown side="right" align="end" sideOffset={8} />`（点击向右侧弹出，展示当前用户名称、手机号/邮箱、个人设置与退出登录），与组织侧栏最下方的用户布局保持一致。
