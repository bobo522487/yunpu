# ADR-0180: 切换家族弹窗、侧边栏收敛与首页动态 / 个人详情菜单简化

- **状态**: Accepted
- **日期**: 2026-12-23
- **关联**: ADR-0139（最新动态）、ADR-0143（家族管理归口）、ADR-0174（单家族首页）、ADR-0175（谱系抽屉交互）、ADR-0178（采丁工作台简化）

## 背景与问题

在 ADR-0174 / ADR-0175 落地后，用户在日常修谱中暴露出三处交互冗余：
1. **图标侧边栏过重且切家族跳页打断心流**：侧边栏同时放了「家族 / 首页 / 谱系 / 谱文 / 谱书 / 采丁」6 项；切家族会整页跳走至 `/projects`，而「采丁」属于阶段性管理动作，与高频核心修谱 4 模块并列显得冗余。
2. **单家族首页缺少家族动态与快捷邀请**：首页下方 4 张「常用功能直达」卡片与左侧图标导航重复，反而挤掉了最能体现家族活跃度的「最新动态」；同时「邀请族人」藏在设置二级页里，首页无法一键拉族亲。
3. **谱系-个人详情抽屉视觉割裂**：抽屉顶部的 `+ 配偶 / + 子女 / + 父母` 边框卡片条占用首屏高度，与下方折叠资料卡风格冲突。

## 决策

### 1. 切换家族弹窗 + 侧边栏收敛为 4 项 + 采丁并入家族管理
- 新增 `FamilySwitcherModal` 弹窗组件：展示我的家族列表（支持搜索、高亮当前家族、一键切换）、底部提供「新建家族」（复用 `AssetEditorModal`）与「通过邀请码加入」。
- `ProjectMiniRail` 顶部当前家族图标与 `FamilyHomePage` 右上角「切换家族」按钮统一唤起 `FamilySwitcherModal`；原有 `/projects` 页面保留作为 0 家族时的冷启动引导页。
- `ProjectMiniRail` 导航项收敛为 **4 项**：`首页 / 谱系 / 谱文 / 谱书`（移除「家族」与「采丁」）。
- 在「家族管理」(`ProjectSettingsPage` / `FamilyManagementSidebar`) 的「入族与审批」分组下新增 `section: 'census'`（「采丁管理」），展示待审核采丁数量角标并内嵌 `CensusWorkspacePage`；保留 `/projects/$projectId/census` 路由兼容历史深链。

### 2. 单家族首页：移除「常用功能直达」，恢复「最新动态」与「邀请族人」
- 移除 `FamilyHomePage` 中的 `family-home-module-grid`（「常用功能直达」4 张模块卡）。
- 保留顶部家族名片与「3 步修谱进度引导卡」，下方主区恢复「最新动态」列表（调用既有 `GET /api/v1/projects/{projectId}/reminders` 的 `latestUpdates`，展示公告、人物/谱文/谱书更新、生辰忌日与节庆提醒，支持点击跳转到对应条目）。
- 首页右上角操作区新增「邀请族人」按钮（`canManageMembers` 可见），点击直接调用 `createProjectInvite` 生成链接并弹出 `InviteLinkDialog`（含二维码与一键复制）。

### 3. 谱系-个人详情：移除快捷添加卡片条，收入右上角「更多」纯文字菜单
- 移除 `PersonDetailPanel` 中的 `person-detail-quick-add-bar` 边框卡片条。
- 在右上角「更多」下拉菜单顶部加入「添加配偶」「添加子女」「添加父母」纯文字菜单项，并以分隔线与底部的「删除此人」隔开；抽屉下方的「家庭成员」折叠区保持不变。

## 影响与验证
- 更新单元测试：`project-mini-rail.test.ts`、`familyManagementSection.test.ts`、`FamilyHomePage.test.ts`、`lineageUxSimplification.test.ts`。
- 遵循 FR-009 用词规范（统一使用「谱系」），回归全量 `@yunpu/web` 单元测试、类型检查与生产构建。

## 2026-12-23 修订：切换家族弹窗改为纯净全出血书封网格
- `FamilySwitcherModal` 由单列文字行列表升级为 `2xl`（`780px`）弹窗内的 2~3 列全出血书封网格，直接复用与原 `FamilyCard` 同源的 `FrontMatterPage` 真实书封渲染。
- 卡片仅展示纯净书封（移除底部统计栏与悬停管理按钮），当前激活家族以系统语义色 `ring-2 ring-primary` 与右上角「当前」主色徽章标识，点击封面即刻切换。
