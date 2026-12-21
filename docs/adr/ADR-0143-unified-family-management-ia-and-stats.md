---
status: accepted
---

# ADR-0143: 三端统一的家族管理信息架构（7 大分区）、统一入口与项目级数据统计

- **日期**: 2026-12-21
- **关联**: ADR-0030、ADR-0085、ADR-0136、ADR-0139、ADR-0140、ADR-0142、`GLOSSARY.md`

## Context

此前 Web 端「家族管理」（`/projects/$projectId/settings`）将「成员邀请策略」「发送邀请」「族人申请」「族人绑定」分散在 3 个不同分区，「协作管理」与全体已入族「家族成员」混在一起，侧栏带有多余的嵌套折叠文件夹，全页容器被锁在 `max-w-3xl` 窄列中，且缺少全家族级数据统计视图；与此同时，微信小程序端「我的」页仅有家族切换与分散的审批入口，缺乏完整的家族管理体系。两端心智割裂，不利于族长与编修跨端协作。

## Decision

### 1. 三端统一范围与「我的 / 设置」统一入口

- **范围**：Web 端、微信小程序端与后端 API 三端统一重构。
- **Web 端**：保留 `/account/*` 与 `/projects/$projectId/settings` 双路由独立，守住 ADR-0030「无家族时个人设置仍独立可用」的边界；**移除左侧 Mini Rail 独立的「管理」入口**，左下角用户菜单统一命名为「我的设置」，并在 `/account/*` 与 `/projects/$projectId/settings` 启用完全一致的业务侧边栏（`ProjectSidebar` + `FamilyManagementSidebar`，标题统一为「我的设置」），上段固定展示「个人设置」、下段在存在可管理家族时展示「家族管理」7 大分区，切换无布局跳动。
- **微信小程序端**：在 `pages/me/index`（「我的」）中清晰划分为 **「个人设置」**（个人资料、隐私设置）与 **「家族管理」** 两大板块——家族管理卡片顶部提供家族切换，下方对 `owner` / `editor` 展示 7 大分区入口（`viewer` 仅见家族切换，不暴露管理项）；原有「日历与订阅」保留在下方。7 个家族管理二级页统一归入独立分包 `subpackages/family-manage/`，避免撑大主包体积。

### 2. 7 大分区职责与三段式信息架构

双端严格保持**同名、同序、同语义**，取消嵌套折叠文件夹，按 3 个语义组 + 底部危险区组织：

- **基础与成员**
  1. **`info`（家族信息）**：家族图标与档案字段（移出「成员邀请策略」，保持纯档案职责）。
  2. **`members`（家族成员）**：全体已入族账号名录（头像/姓名、角色徽章、已绑定谱系节点、加入时间），支持关键词搜索与按角色/绑定状态筛选。
- **入族与协作**
  3. **`requests`（申请管理 · 三合一工作台）**：页内提供 3 个分段 Tab——**待审批**（带待处理角标）｜**邀请入族**（生成邀请链接/分享卡 + 成员邀请策略配置）｜**已绑定认领**（账号与谱系人物绑定清单）。兼容旧 URL 参数 `?section=clan` / `clan-requests` / `clan-bindings` 自动映射到「申请管理」对应 Tab；小程序复用升级现有审批能力并保留旧路径 `pages/invite/approvals` 兼容。
  4. **`collaborators`（协作管理）**：聚焦编委权限治理（`owner` / `editor` 团队列表、角色升降、权限能力矩阵与移除成员）。
- **运营与数据**
  5. **`announcements`（家族公告）**：发布、置顶、编辑/删除家族公告，双端一致。
  6. **`stats`（数据统计）**：全家族统计看板。
- **底部危险区**
  7. **`danger`（删除家族）**：沉底并以分隔线隔离，仅 `owner` 可见，需二次确认。

### 3. 全家族数据统计聚合接口

- 新增 `GET /api/v1/projects/:projectId/stats`（允许 `owner` / `editor` 访问），后端通过单次聚合查询返回，避免前端拉取全量人物表造成卡顿：
  - **概览 KPI**：收录族人总数（`totalPersons`、在世 `livingCount`、已故 `deceasedCount`）、支系数（`lineageCount`）、已入族成员数（`memberCount`、已绑定数 `boundMemberCount`）、谱文数（`articleCount`）与谱书数（`bookCount`）；
  - **支系分布**：按支系聚合人数（`lineageDistribution`）；
  - **世代分布**：按世系代数聚合人数（`generationDistribution`）；
  - **人口结构与资料完整度**：男女/未知性别分布（`sexDistribution`）以及生年、传记、头像完整度计数（`completeness`）。

### 4. 角色权限边界（`owner` vs `editor`）

- **`owner`（族长）**：全部 7 个分区均可访问与操作。
- **`editor`（编修）**：可读写 `家族信息`、`家族公告`（后端公告写接口同步放开 `editor` 权限）；可查看 `家族成员`、`数据统计`；可按成员邀请策略处理 `申请管理`；只读查看 `协作管理`；双端均隐藏 `删除家族`。
- **`viewer`（普通族员）**：Web 访问 `/projects/$projectId/settings` 自动拦截跳回谱系画布，小程序隐藏「家族管理」7 分区入口。

### 5. 双端 UI/UX 与 ADR-0085 语义令牌约束

- 双端 100% 使用云谱 **ADR-0085 语义设计令牌**（严禁硬编码 hex），确保 `theme-default` 与 `theme-solar-dusk` 两套预设在浅色/深色模式下对比度均 ≥ 4.5:1。
- Web 端采用双档弹性容器宽度：表单/危险区（`info`、`danger`）保持 `max-w-3xl`，列表/工作台/看板（`members`、`requests`、`collaborators`、`announcements`、`stats`）放宽至 `max-w-5xl`；统一页头结构（分区标题 + 实时摘要 + 右侧主操作位）、`tabular-nums` 等宽数字、清晰空态与骨架屏。
- 小程序端统一使用 `card-paper`、紧凑分段导航条、语义状态徽章与 `.btn-primary` / `.btn-secondary`，保持与 Web 端一致的视觉层级与交互心智。

## Consequences

- 后端需新增 `GET /api/v1/projects/:projectId/stats` 接口与 OpenAPI 契约，放开家族公告写操作对 `editor` 角色的支持（与 `ADR-0139` 对齐更新），并重新生成共享契约、Web 类型与小程序路由清单。
- Web 端需重构 `familyManagementSection.ts`、`FamilyManagementSidebar.tsx`、`ProjectSettingsPage.tsx`、`AccountSettingsLayout.tsx`，拆分并新增 `ProjectMembersDirectorySection`、`ProjectRequestsWorkbenchSection`、`ProjectStatsSection` 等模块。
- 小程序端需在 `app.json` 注册 `subpackages/family-manage` 分包（含 7 个对应二级页），更新 `pages/me/index` 统一展示「个人设置 + 家族管理」，并保证与 Web 端体验一致。
