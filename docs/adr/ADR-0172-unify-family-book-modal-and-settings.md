# ADR-0172: 家族与谱书交互逻辑统一（轻量弹窗管新增/基本信息 + 独立设置页同构）

- **状态**：已采纳（2026-12-23）
- **关联**：ADR-0154、ADR-0157、ADR-0170、ADR-0171

## 背景

1. 在 ADR-0171 将「家族默认母版」与「单本谱书个性化覆写」分层后，家族与谱书在前端交互模型上出现了明显割裂：
   - **家族侧**：新建家族弹窗（`AssetEditorModal`）仍残留 3 步体例模板/详细参数向导；卡片右上角 `Info` 图标会跳转到整页表单，而 `Settings` 图标进入 50/50 实时预览工作台。
   - **谱书侧**：新建谱书使用独立页面路由 `/projects/$projectId/books/new`（且因 `books.tsx` 未渲染 `<Outlet />`，TanStack Router 将 `books.new.tsx` 挂载为其子路由导致新建页面被遮蔽无法打开）；编辑谱书信息则打开沉重的 3 栏弹窗 `BookMetaModal`，缺少与「家族设置」同构的独立「谱书设置」页。
2. 产品交互原则需要**入口与界面分开，但逻辑高度统一**：术语继续保持「家族」与「谱书」，不混用页面，但两者的心智模型完全对称。

## 决策

建立统一的 **2×2 对称交互架构**（术语保持「家族 / 谱书」不变）：

| 维度 | 新增 / 修改基本信息（轻量弹窗） | 封面扉页与体例设置（独立全页 50/50 实时预览） |
| --- | --- | --- |
| **家族** | `AssetEditorModal`（瘦身移除 3 步向导，仅保留家族基本信息）；由 Dashboard「新建家族」、家族卡片右上角 `Info` 图标、及家族设置页头「编辑家族信息」触发 | `/projects/$projectId/settings?section=settings`（`ProjectUnifiedSettingsSection`）；由家族卡片右上角 `Settings` 图标本页切换进入 |
| **谱书** | `BookBasicInfoModal`（单栏轻量弹窗：谱名、卷号、卷名、年份、修次、编者 + 折叠「更多卷册信息」+ 新建模式 4 选 1 轻量谱例选择）；由谱书目录 `+`/`新建谱书`、空态「新建谱书」、谱书卡片右上角 `Info` 图标、及谱书设置页头「编辑谱书信息」触发 | `/projects/$projectId/books/$bookId/settings`（`BookSettingsPage`）；与「家族设置」100% 同构（左 50% `封面扉页 / 体例设置` 自动保存 + 右 50% 实时双页预览与 `←`/`→` 快捷键 + 顶栏「返回编排」「编辑谱书信息」「恢复家族默认」）；由谱书卡片右上角 `Settings` 图标与编排顶栏「谱书设置」本页切换进入 |

### 路由修复（根除谱书新建遮蔽 Bug）

- 删除被遮蔽的 `apps/web/src/routes/_authenticated/projects/$projectId/books.new.tsx` 及 `BookCreatePage.tsx`。
- 将 `books.tsx` 替换为 `books.index.tsx`（`/projects/$projectId/books`），并与新路由 `books.$bookId.settings.tsx`（`/projects/$projectId/books/$bookId/settings`）平级挂载在 `$projectId` 下，彻底避免父路由无 `<Outlet />` 导致的子路由遮蔽。
- 左侧 `ProjectSidebar` 按 `pathname.split('/')[3] === 'books'` 判定，因此在「谱书编排」与「谱书设置」之间切换时左侧谱书列表保持常驻；在「谱书设置」页点击其他谱书卡片直接切换至该册的设置页。

## 影响

- 家族与谱书的新增和修改基本信息全部收口为轻量单步弹窗，消除冗长向导与重型 3 栏弹窗。
- 修复点击「新建谱书」无响应的路由遮蔽 Bug。
- 单册「谱书设置」与「家族设置」拥有完全一致的双栏实时预览体验，所有覆写存入 `book.publishingMeta` 与 `book.publishingMeta.layoutOverride`，支持一键「恢复家族默认」。
