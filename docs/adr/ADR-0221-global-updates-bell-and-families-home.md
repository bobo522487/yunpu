# ADR-0221: 全局动态铃铛与纯家族门户（下线单家族首页）

- **状态**: 已采纳（2026-12-30）
- **关联**: 修订 ADR-0174、ADR-0180、ADR-0197、ADR-0212；延续 ADR-0139（最新动态）、ADR-0105（UI 文案克制）

## 背景

在 ADR-0197 将家族切换收口至顶栏 `FamilySwitcherDropdown`、ADR-0212 精简 `FamilyHomePage` 之后，系统仍存在三处入口冗余：

1. **双层「首页」心智重叠**：`/` 与 `/projects` 在已有家族时会强制跳转到首个家族的 `FamilyHomePage`（`/projects/$projectId/`），导致用户难以直接管理或新建多个家族；而 `FamilySwitcherDropdown` 里的「管理 / 新建家族」又另起一个 `FamilySwitcherModal` 弹窗重复渲染书封网格。
2. **「最新动态」埋在单家族首页底部**：编辑世系、谱文、谱书时无法随时查看公告与动态，必须离开当前上下文切回首页。
3. **缺少轻量已读状态**：动态流无法区分新公告/新动态与已看过的内容，也缺少「全部已读」操作。

## 决策

1. **左侧 56px Mini Icon Rail 结构调整**（`project-mini-rail.tsx` / `project-mini-rail-items.ts`）：
   - 移除 `home`（首页）图标；一级导航顺序收敛为：**世系 / 谱文 / 谱书 | 设置**（均两汉字）。
   - 左上角品牌 Logo 统一跳回 **`/projects`**（家族门户）。
   - 在左下角「个人设置」（`ProfileDropdown`）正上方新增 **「最新动态」铃铛按钮（`UpdatesBell`）**，支持未读红点/角标，点击弹出右侧抽屉/浮层展示动态，不打断当前编辑上下文。

2. **路由与门户职责单一化**：
   - **`/`**：登录态下统一重定向到 **`/projects`**。
   - **`/projects`**：取消「已有家族即强制跳转到首个家族」的重定向，作为唯一的纯 **「管理 / 新建家族」** 门户页（复用 `FrontMatterPage` 真实书封卡、角色/成员信息、新建家族向导与邀请码加入），不保留冗余的「继续修谱」聚焦条。
   - **`/projects/$projectId/`**：下线 `FamilyHomePage`，访问该路径直接重定向至 **`/projects/$projectId/lineage`**。
   - **`FamilySwitcherDropdown`**：菜单项「管理 / 新建家族」改为直接导航至 `/projects`；移除冗余的 `FamilySwitcherModal` 组件（保留 `CreateFamilyWizardModal` 向导）。

3. **最新动态铃铛作用域与已读游标（`last_read_at`）**：
   - **作用域随页面变化**：位于具体家族工作区（`/projects/$projectId/...`）时仅展示并计数当前家族动态；位于 `/`、`/projects` 或 `/account/*` 等跨家族视图时汇总全部已加入家族的动态并标注来源家族名。
   - **最小可用已读模型**：新增 `public.reminder_read_state` 表，按 `(project_id, user_id)` 维护游标时间戳 `last_read_at`（启用 RLS，仅本人读写）。
   - **未读口径**：复用 `latest-updates-composer` 现有 6 类语义标签（公告 / 新增 / 更新 / 生日 / 忌日 / 节气，置顶公告在上）。仅将 **`announcement` / `added` / `updated` 且发生时间晚于 `last_read_at`、非本人触发** 的动态计入未读红点；日历类（`birthday` / `memorial` / `festival`）不反复刷红点。打开铃铛抽屉或点击「全部已读」时推进游标。

## 后果

- 正向：多家族管理与切换路径唯一清晰；编修途中无需切路由即可查看动态；已读游标模型极简且与现有 RLS 规范一致。
- 迁移与兼容：旧路由 `/projects/$projectId/` 仍会平滑重定向至 `/projects/$projectId/lineage`，外部链接与书签不失效；小程序端既有 `/api/v1/projects/{projectId}/reminders` 调用完全向后兼容（新增字段为可选/默认值友好）。
