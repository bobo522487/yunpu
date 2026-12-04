# ADR-0076: 一人一组织（Better Auth Organization）与极简家族级权限模型

- **状态**: 已采纳
- **日期**: 2026-12-04
- **关联**: 替代 ADR-0075（组织 + 家族双层权限模型）；收口 ADR-0074（邀请与直加作用域收口为纯家族级）；同步更新 `GLOSSARY.md`

## 背景

ADR-0075 虽然解决了「单家族协作者跨家族越权」问题，但保留了「多组织切换（切换空间）」「组织核心成员 vs 家族协作者」「组织管理员 vs 家族管理员」等多套并行概念。当已注册用户（本身拥有个人组织）被邀请协助他人家族时，必须理解「空间/组织」概念并在多个空间间切换，对家谱用户造成严重心智负担；同时，原模型把写操作笼统归为 `write`，且未对 `viewer` 读路径的敏感字段脱敏，也缺少软删除与统一的公开只读发布边界。

本决策以「第一性原理 + 单一真相源」重构云谱权限系统，彻底取消用户侧多空间切换，收敛为「一人一组织 + 家族级协作者 + 显式五动作 + 三入口 + 统一脱敏」。

## 决策

### 1. 一人一组织，组织与组织成员迁入 Better Auth `organization` 插件
- 启用 Better Auth `organization` 插件，由插件托管 `auth.organization` 与 `auth.member`（沿用 UUIDv7 主键与 `auth` schema），**直接废弃并删除旧的 `public.organization` 与 `public.organization_member`**，保证组织与所有者身份的单一真相源。
- 数据库层追加 `CREATE UNIQUE INDEX member_user_id_uniq ON auth.member(user_id)`，在存储层硬约束「一人一组织」。
- 注册自动建组织通过 `databaseHooks.user.create.after` 幂等触发，并在登录流程调用 `ensureOrganization(user)` 懒修复，避免钩子偶发失败导致用户陷入无组织状态。
- 存量数据通过迁移无损转换：
  - 对属于多个组织的用户，保留其名下拥有（或最早加入）的活跃组织作为 `auth.member` 唯一记录，将其在其他组织的权限展开写入对应家族的 `project_member`（`admin` 映射为 `editor`，`editor`/`viewer` 保持不变），不丢失已有协作访问权；
  - 对无自己组织的纯协作者自动补建个人组织。
- `public.project`、`public.project_member`、`public.invite`、`public.organization_join_request` 的 `organization_id` 外键改指 `auth.organization(id) ON DELETE RESTRICT`；授予 `rls_definer` / `genealogy_app` 对 `auth.organization` 与 `auth.member` 的只读权限，PostgreSQL RLS 辅助函数统一改读 `auth.member` 与 `public.project_member`。

### 2. 家族级权限收口：动作、角色与三个显式入口
- **动作一等公民（五动作）**：
  - `read`：读取家族与谱系/谱文/谱书内容
  - `write`：增删改人物、关系、事件、谱文、谱书及家族资料
  - `manage_members`：邀请、直加、改角色、撤销家族协作者、审批加入申请
  - `publish`：开关公开只读链接、配置 `publish_fields` 与 `publish_living`
  - `delete_project`：软删除家族
- **角色收口**：
  - 管理者角色 `MANAGER_ROLES = ('owner', 'admin')` 由 `auth.member` 推导，**绝不写入 `project_member`**，也不使用 `session.activeOrganizationId` 缓存管理者判定（防止外部协作者用自身 active org 的 `owner` 身份越权）。
  - `project_member.role` 仅允许 `'editor' | 'viewer'`（取消 `project_member` 上的 `admin` 角色）：
    - `viewer`：`['read']`（且经 `redact()` 剔除敏感字段）
    - `editor`：`['read', 'write']`
    - `owner / admin`：全部五项动作
- **三个显式入口与一致性锁死**：
  1. `can(user, action, project)`：单条鉴权唯一入口；`project.deleted_at IS NOT NULL` 直接返回 `false`。
  2. `visibleProjects(user)`：家族列表集合查询（返回本人组织的未软删家族 ∪ `project_member` 中的未软删家族），并通过对拍测试锁死 `visibleProjects(u).has(p) === can(u, 'read', p)`。
  3. `publicView(project)`（Phase 2）：匿名公开只读旁路，与 `can()` 隔离但复用同一份 `redact()`。

### 3. 复用 `public.invite` 邀请体系（收口为纯家族级）
- 保留现有 `public.invite` 与 `public.organization_join_request`（支持手机号/邮箱精准直加、定向邀请、微信二维码/分享链接、可选审批与立即撤销），将 `project_id` 收口为 `NOT NULL`，移除全部组织级邀请与组织成员管理接口。

### 4. 敏感字段统一脱敏、软删除与审计留痕
- **敏感字段常量**：`SENSITIVE_FIELDS = ['id_card', 'phone', 'address', 'email']`（代码常量，不做配置表）。
- **`viewer` 读路径脱敏**：`owner / editor` 读取全量人物档案；`viewer` 经统一 `redact()` 剔除 `person_attribute` 中的敏感属性与 `person_address` 详细住址，调用 `reveal` 解密接口直接返回 `403`。
- **软删除**：`public.project` 增加 `deleted_at TIMESTAMPTZ`，`DELETE /api/v1/projects/:projectId` 改为置 `deleted_at = now()`，所有查询与 RLS 过滤 `deleted_at IS NULL`（Phase 1 暂不做前端回收站 UI）。
- **审计留痕**：`audit_log` 固定记录 `publish.on` / `publish.off` / `member.grant` / `member.revoke` / `member.role_change` / `project.delete`，与业务写入同事务，失败记错但不阻断家谱数据保存。

### 5. 前端导航与统一家族列表（零空间切换）
- 左上角 `AppTitle` 改为静态品牌标识（点击回 `/projects`），彻底移除「切换空间」下拉菜单。
- 主侧边栏移除「成员」「组织设置」两项；协作者管理统一收口在各家族「家族设置 → 协作成员」内。
- `/projects` 页面单页展示两个分区：「我创建的家族」与「我协作的家族」（无外部协作时自动隐藏），点击任意协作家族直接进入工作台，无需切换空间。

### 6. 公开只读发布机制（Phase 2 实施）
- `public.project` 预留/扩展 `public_slug TEXT`（128-bit 高熵 base64url 随机值，部分唯一索引 `WHERE public_slug IS NOT NULL`）、`publish_fields JSONB NOT NULL DEFAULT '{}'`（按实体分组白名单，fail-closed）与 `publish_living BOOLEAN NOT NULL DEFAULT false`。
- 公开路径强制过滤 `SENSITIVE_FIELDS`（即使被写入 `publish_fields` 也不放行）；`publish_living = false` 时过滤在世人物及其关联的关系边与事件参与记录；仅支持按 slug 直取并加 IP + project 限流，不提供公开列表页。

## 分期实施计划
- **Phase 1（立即实施）**：Better Auth `organization` 插件迁移 + `auth.member(user_id)` 唯一约束 + 存量无损迁移 + `public.organization`/`organization_member` 清理 + 5 动作 `can()` / `visibleProjects()` + `project_member` 收口为 `editor/viewer` + 邀请纯家族化 + `viewer` 敏感字段脱敏 + `project.deleted_at` 软删 + `audit_log` 固定事件 + 前端去空间切换与双分区 `/projects` + 对拍/越权/脱敏回归测试。
- **Phase 2（后续迭代）**：公开只读发布配置 UI、`publicView(p)` 匿名页面、限流与缓存失效。

## 权衡与后果
- **正面**：彻底消除「切换空间 / 多组织 / 组织管理员 vs 家族管理员」心智负担；单一真相源杜绝组织表与认证表漂移；`viewer` 脱敏与软删除显著提升家谱隐私与数据安全；对拍测试从工程上锁死列表与单条鉴权一致性。
- **代价**：Phase 1 涉及数据库迁移（`public.organization*` → `auth.organization*` + RLS 重写）与 Better Auth 插件接入，改动面较大；未来若真实出现「一人多组织」需求，只需删除 `member_user_id_uniq` 并将 `visibleProjects()` 中的单一 `my_org_id` 改为成员组织集合即可平滑扩展。
