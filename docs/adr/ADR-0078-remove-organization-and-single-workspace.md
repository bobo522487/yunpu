# ADR-0078: 彻底移除组织层（Organization）、单表三角色与单一业务工作台

- **状态**: 已采纳
- **日期**: 2026-12-04
- **关联**: 替代 ADR-0076 中「一人一组织（Better Auth Organization）」设计；保留 ADR-0076 的显式四动作、统一脱敏、软删除、审计留痕及 ADR-0077 的预留手机号短信核验人物绑定；同步更新 `GLOSSARY.md`

## 背景

ADR-0076 虽然取消了用户侧的「多组织切换」，但仍在底层保留了「一人一组织」（Better Auth `organization` 插件、`auth.organization` / `auth.member`、全部业务表上的 `organization_id` 复合外键与 RLS 辅助函数）。这一僵尸抽象持续制造高昂复杂度：

- **数据层双源拼接**：家族所有者藏在 `auth.member`，协作者藏在 `public.project_member`，每次鉴权、列家族、列成员都必须双表联合去重，且遗留 PostgreSQL 函数频发漂移（如 `0051_repair_stale_org_functions.sql`）。
- **注册与登录路径冗余**：需要 `databaseHooks.user.create.after` 自动建组织、登录懒修复组织以及前端 `/onboarding` 建组织拦截墙。
- **前端双层导航壳**：存在外层 Dashboard 侧边栏（只剩一个「家族」入口）与内层 `ProjectMiniRail` 两套壳，且内层默认落脚到几乎空心的「概览」页，用户登录要多点两次才能进入谱系画布。

按 Linus「消除特殊情况、修正数据结构」原则，本决策彻底拔除 `organization` 概念，将整套系统收敛为 `User → project_member (owner | editor | viewer) → Project (家族) → 业务数据`，并将前端收敛为单一业务工作台。

## 决策

### 1. 彻底移除组织层（DB、Better Auth、API 全栈清零）
- **数据库迁移 `0052`**：
  - 将现有 `auth.member(owner/admin)` 对名下未删家族的所有权无损回填至 `public.project_member(role = 'owner')`（幂等 `ON CONFLICT DO UPDATE`），保证每个家族至少有 1 位 `owner`。
  - 从全部业务表（`project`、`project_member`、`project_person_binding`、`invite`、`project_join_request`、`audit_log`、`folder`、`lineage`、`media_asset`、`person`、`person_name`、`person_attribute`、`person_address`、`person_relation`、`lineage_projection`、`person_event`、`media_link`、`article`、`article_revision`、`book`、`book_edition`、`article_person_ref`、`article_lineage_ref`）移除 `organization_id` 列及以其为前缀的复合外键/索引，统一改用纯 `project_id` 主外键。
  - 将 `public.organization_join_request` 重命名为 `public.project_join_request`。
  - 重写全部 PostgreSQL RLS 策略与函数，仅保留 `app.current_user_id()` 与 `app.project_role(project_id)`（只查 `public.project_member`），彻底删除 `app.member_role`、`app.is_org_manager`、`app.list_my_organizations` 等全部组织函数。
  - 删除 `auth.organization`、`auth.member`、`auth.invitation` 表及 `auth.session.active_organization_id` 列。
- **Better Auth 与 API**：
  - 从 `better-auth` 移除 `organization()` 插件与 `databaseHooks.user.create.after` 自动建组织钩子；注册仅创建 `auth.user` + 会话。
  - 删除 `apps/api/src/modules/organization/` 模块及全部 `/api/v1/organizations/*` 路由。
  - 家族创建接口收口为 `POST /api/v1/projects`（同事务创建 `project` 并写入创建者 `project_member(role = 'owner')`）。

### 2. 单表三角色：`project_member` 成为唯一真相源
- `public.project_member.role` 收口为三角色枚举 **`PROJECT_ROLES = ('owner', 'editor', 'viewer')`**，彻底取消 `admin` 角色：
  - `owner`：`['read', 'write', 'manage_members', 'delete_project']`（支持增设多位 `owner` 或转让所有权；数据库/服务层强制保护**不可移除或降级家族内最后一位 `owner`**）。
  - `editor`：`['read', 'write']`（可自助直绑自己为在世人物）。
  - `viewer`：`['read']`（高敏字段脱敏，仅放开 ADR-0077 本人绑定节点例外）。
- **单表鉴权与列表**：
  - `can(user, action, project)` 只查 `project_member` 一张表（且 `project.deleted_at IS NULL`）。
  - `visibleProjects(user)`（`GET /api/v1/projects`）只查 `project_member JOIN project WHERE deleted_at IS NULL`，天然满足 `visibleProjects(u).has(p) === can(u, 'read', p)`，不再区分「组织家族 vs 外部协作」两套查询逻辑（前端仍可按 `myRole === 'owner'` 与否分组展示「我管理的家族 / 我参与的家族」）。
  - `listProjectMembers(projectId)` 只查 `project_member JOIN auth.user LEFT JOIN project_person_binding`，彻底消除双表合并去重。
- **保留 ADR-0077 独立绑定表**：`project_person_binding` 仍独立于 `project_member`（去掉 `organization_id` 列），继续采用预留手机号短信核验免审批模式。

### 3. 前端单一业务工作台（去概览、去 Onboarding、始终有当前家族）
- **删除外层壳与冗余页面**：
  - 移除 `/onboarding`、`/members`（旧组织成员页）、`/settings`（旧组织设置页）、外层 `AppSidebar` 及家族内的「概览」页（`/projects/$projectId` 不再作为概览仪表盘，直接重定向至当前家族谱系或由「家族」页承接）。
- **单一工作台左侧栏（5 项）**：
  - **`家族 | 谱系 | 谱文 | 谱书 | 设置`**（底部保留个人账号头像菜单，点击进入 `/account/*`）。
  - **当前家族（`currentProjectId`）**：持久化在本地存储（并校验仍在用户可见家族列表中，失效时自动回退至首个可见家族）。点击「谱系 / 谱文 / 谱书 / 设置」始终作用于「当前家族」。
  - **「家族」页（`/projects`）**：替代原「概览」与外层家族列表，单页展示用户全部可见家族卡片（醒目标记「当前家族」、一键切换当前家族、创建新家族、输入邀请码加入家族，并展示各家族简明统计与简介）。
- **登录后直达业务工作台**：
  - 用户登录成功（或访问 `/`）时：
    - 若存在可见家族 → 自动选中上次活跃家族（或首个可见家族）作为「当前家族」，**直接进入 `/projects/$currentProjectId/lineage`（谱系工作台）**；
    - 若可见家族为 0（全新注册且无邀请）→ 直接进入 **`/projects`（家族空态页）**，一屏提供「创建第一个家族」与「输入邀请码加入家族」，不再出现独立的 `/onboarding` 墙。

### 4. 分两步 PR 落地
1. **PR 1（后端去组织 + 数据库迁移 `0052`）**：执行全栈去 `organization_id`、单表三角色 `project_member`、Better Auth 去插件、新 API 与 OpenAPI 契约导出，同步更新全部后端单测与安全测试。
2. **PR 2（前端单一工作台）**：移除旧组织状态/查询与外层壳、合并为 5 项单侧栏、落地「当前家族」持久化与登录直达谱系、重构「家族」页并清理废弃路由。

## 明确不做（Non-goals）
- **不再引入「团队 / 空间 / 组织」中间层**：云谱的最小且唯一的协作边界就是「家族（Project）」。
- **不保留「概览」仪表盘页**：家族简介与成员/人数统计直接收敛进「家族」页卡片与「家族设置」。

## 权衡与后果
- **正面**：彻底清除 ~740 处 `organization` 僵尸代码与历史 RLS 漂移风险；权限、成员、可见列表全部收敛为单表查询；用户登录 0 跳转直达谱系工作台，产品心智与代码复杂度双双降到理论下限。
- **代价**：迁移 `0052` 涉及 16+ 张表删除 `organization_id` 列与重写 RLS，须确保生产库先备份并在维护窗口一次性顺序执行 `0048 → 0052`；PR 1 与 PR 2 需紧邻发布以保持前后端契约一致。
