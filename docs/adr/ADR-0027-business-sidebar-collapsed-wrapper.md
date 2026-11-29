---
status: accepted
---

# ADR-0027: 业务侧栏折叠态在桌面常驻挂载，用 inert 与 aria-hidden 隐藏

2026-11-29，三层侧边栏方案要求业务侧栏折叠后仍保留滚动位置与手风琴展开态。当前 `apps/web/src/components/layout/project-shell-layout.tsx:194` 是条件挂载，`apps/web/src/components/layout/project-shell-layout.test.tsx:224` 断言折叠后 sidebar `not.toBeInTheDocument()`。决定改变桌面端的生命周期，但不动移动端抽屉状态隔离。

## Decision

1. 桌面端只要 `hasBusinessSidebar && isDesktop`，业务侧栏 wrapper 就常驻；折叠态用 `width: 0`、`opacity: 0`、`pointer-events-none`，并同时加 `inert` 与 `aria-hidden="true"`；展开时移除这两个属性。
2. 移动端继续使用局部 `drawerOpen`，不写 `isProjectSidebarCollapsed`；`project-shell-layout.test.tsx:305-351` 的隔离断言保持不变。
3. 折叠断言从 `not.toBeInTheDocument()` 改为 `not.toBeVisible()`，并新增「隐藏态无焦点泄漏」测试。ADR-0024 / ADR-0025 的 1px 线、整数像素与 `role="separator"` 契约不受影响。

## Considered Options

- 保留条件挂载，只把滚动位置与展开态存进 store：否决。会把目录内部状态拆散到多处，且用户要的是「回来还在原处」，不是重建。
- 只加 `inert`，不加 `aria-hidden`：否决。屏幕阅读器仍会朗读隐藏目录。
- 用 `display: none`：否决。React 状态虽在，但无法做宽度过渡。

## Consequences

- `project-shell-layout.tsx:194` 与 `project-shell-layout.test.tsx:224` 必须同步修改，否则测试红。
- 隐藏态必须同时满足不可聚焦、不可读、可动画；漏掉 `aria-hidden` 会造成读屏回归。
