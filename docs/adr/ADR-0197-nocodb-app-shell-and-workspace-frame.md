# ADR-0197: NocoDB 风格工作台 App Shell 与统一四段式右侧框架

- **状态**: Accepted
- **日期**: 2026-12-26
- **相关**: ADR-0016, ADR-0022, ADR-0078, ADR-0085, ADR-0099, ADR-0174, ADR-0180, ADR-0194, ADR-0196

## 背景

云谱桌面端已经具备 `ProjectMiniRail` + `ProjectSidebar` 双栏外框（含可拖拽调宽、`⌘\` / `Ctrl+\` 收起与移动端抽屉），但在视觉层次与右侧主区组织上存在四处割裂：

1. **多层灰阶堆叠**：图标轨（`--surface-rail`）、谱文侧栏（灰底）、侧栏标题栏（`--surface-subtle`）与其他侧栏（`bg-background`）色值不统一，缺乏 NocoDB 工作台「纯白结构面 + 1px 细线切分 + 微灰画布」的清爽秩序感。
2. **图标轨偏宽、顶栏高度不齐**：图标轨宽 `75px`、桌面端顶栏为 `56px`（`md:h-14`），与谱书工作台 `48px`（`h-12`）单顶栏无法形成贯通全屏的水平基准线。
3. **侧栏收起按钮悬浮遮挡**：侧栏收起后使用 `absolute top-3 left-3` 浮出展开按钮，容易遮挡主工作区左上角标题或操作条。
4. **右侧主工作区缺乏统一骨架**：各业务页各自拼装顶栏、工具条与状态栏，后续迁移 NocoDB 紧凑视图工具条与高频交互模式缺少统一承载层。

## 决策

### 1. 外框中性表面色 Token（`packages/design-tokens/tokens.json`）

在 `default-light` 模式中升级外框中性表面色与细线边框（保留云谱青蓝主色 `oklch(0.5427 0.1035 225.72)`，小程序同步兼容 `bg` / `border` 校验）：

- 结构面纯白：`--surface-rail`、`--sidebar`、`--card` 统一为 `oklch(1.0000 0 0)`（`#ffffff`）；
- 微灰画布：`--background`、`--surface-subtle` 调整为 `oklch(0.9821 0.0014 286.38)`（`#f9f9fa`）；
- 悬浮与网格细线：`--surface-hover`、`--border-subtle` 调整为 `oklch(0.9674 0.0013 286.38)`（`#f4f4f5`）；
- 统一 1px 结构边框：`--border` 调整为 `oklch(0.9278 0.0029 286.35)`（`#e7e7e9`），`--border-strong` 为 `oklch(0.8712 0.0055 286.29)`（`#d4d4d8`）；
- 选中态底色：`--surface-active` 调整为 `oklch(0.946 0.022 220)`，保证与 `--accent-foreground` 对比度满足 WCAG AA（`>= 4.5:1`）。

### 2. 左侧双栏瘦身与全站 48px 顶栏基准线

- `ProjectMiniRail` 宽度由 `75px` 收窄至 **`56px`**（同步更新 `ProjectShellLayout` 的 `useResizable` `leftOffset: 56`），顶部家族切换区高度锁定 **`48px`**（`h-12`），底部保持极简头像菜单；
- 导航项收紧为 `44×46px`（图标 `18px` + `12px` 两字标签，守住 ADR-0099 `>= 12px` 字号底线），去掉选中态外边框，保留左侧 `2.5px` 滑动指示条与淡色选中底；
- `ProjectSidebar` 全模块统一使用 `bg-sidebar`（取消 `articles` 单独灰底），标题栏高度锁定 **`48px`**（`h-12`），与图标轨顶栏和右侧顶栏齐平。

### 3. `ProjectShellContext` 与收起按钮内嵌归位

- 新增 `ProjectShellContext`，由 `ProjectShellLayout` 向右侧主区提供 `hasBusinessSidebar`、`isSidebarOpen`、`renderSidebarExpandButton()` 与 `registerEmbeddedHeader`；
- 当右侧页面挂载 `<WorkspaceFrame>` 或 `BookWorkspaceTopBar` 时，业务侧栏收起态的展开按钮（`data-testid="nc-sidebar-toggle-btn"`）自动内嵌到 `48px` 顶部栏最左侧；仅在未挂载内嵌顶栏的极简页面上保留左上角悬浮兜底按钮。

### 4. 统一四段式右侧工作区骨架（`<WorkspaceFrame>`）

新增 `apps/web/src/components/layout/workspace-frame.tsx`，提供 NocoDB 风格纵向四段切分：

1. **顶部轻量面包屑栏（`48px`）**：自动内嵌侧栏展开按钮 + 面包屑/标题 + 可选中部搜索 + 右侧主/次操作；
2. **视图专属工具栏（`40px`，可选）**：纯白底 + `1px` 底线，配套 `WorkspaceToolbarButton`（`28px` 高、`12px` 字号、无边框幽灵态 + `--surface-hover` 悬浮底）；
3. **主内容区（`flex-1 min-h-0`）**：支持独立纵向滚动（列表/设置页）或独占全高画布（世系图、谱文编辑器）；
4. **底部状态汇总条（`32px`，可选）**：承载记录总数、状态提示或辅助快捷说明。

### 5. 首批页面接入范围

- 全站 5 个核心工作台（`首页`、`世系`、`谱文`、`谱书`、`设置`）统一对齐到 `56px` 图标轨、`48px` 顶栏基准线与纯白细线外框；
- `世系（LineagePage）`、`谱文（ArticlesPage）` 与 `设置（ProjectSettingsPage）` 率先接入 `<WorkspaceFrame>`；
- `谱书（BookWorkspaceTopBar）` 保留 ADR-0196 的 `48px` 单顶栏专注模式，仅对齐纯白细线边框并接入收起态侧栏展开按钮。

## 影响与后续

- 所有 Web 与小程序设计令牌产物通过 `pnpm tokens:check` 校验一致；
- 后续步骤（全量组件紧凑密度覆写、10 色低饱和胶囊标签、以及 `census` 标杆页四项高频交互模式）将直接复用本 ADR 建立的外框 Token 与 `<WorkspaceFrame>` / `<WorkspaceToolbarButton>` 底座。
