# ADR-0076: 一人一组织（Better Auth Organization）与极简家族级权限模型

- **状态**: 部分被 ADR-0078 替代（保留四动作/脱敏/软删除/审计；组织层由 ADR-0078 彻底移除）
- **日期**: 2026-12-04
- **关联**: 替代 ADR-0075（组织 + 家族双层权限模型）；收口 ADR-0074（邀请与直加作用域收口为纯家族级）；同步更新 `GLOSSARY.md`

## 背景

ADR-0075 虽然解决了「单家族协作者跨家族越权」问题，但保留了「多组织切换（切换空间）」「组织核心成员 vs 家族协作者」「组织管理员 vs 家族管理员」等多套并行概念。当已注册用户（本身拥有个人组织）被邀请协助他人家族时，必须理解「空间/组织」概念并在多个空间间切换，对家谱用户造成严重心智负担；同时，原模型把写操作笼统归为 `write`，且未对 `viewer` 读路径的敏感字段脱敏，也缺少软删除与统一的审计留痕。

本决策以「第一性原理 + 单一真相源」重构云谱权限系统，彻底取消用户侧多空间切换与匿名公开只读旁路（所有人查看家谱均须注册登录），收敛为「一人一组织 + 家族级协作者 + 显式四动作 + 两入口 + 统一脱敏」。

## 决策

### 1. 一人一组织，组织与组织成员迁入 Better Auth `organization` 插件
- 启用 Better Auth `organization` 插件，由插件托管 `auth.organization` 与 `auth.member`（沿用 UUIDv7 主键与 `auth` schema），**直接废弃并删除旧的 `public.organization` 与 `public.organization_member`**，保证组织与所有者身份的单一真相源。
- 数据库层追加 `CREATE UNIQUE INDEX member_user_id_uniq ON auth.member(user_id)`，在存储层硬约束「一人一组织」。
- 注册自动建组织通过 `databaseHooks.user.create.after` 幂等触发，并在登录流程调用 `ensurePersonalOrganization(user)` 懒修复，避免钩子偶发失败导致用户陷入无组织状态。
- 存量数据通过迁移 `0048` 无损转换：
  - 对属于多个组织的用户，保留其名下拥有（或最早加入）的活跃组织作为 `auth.member` 唯一记录，将其在其他组织的权限展开写入对应家族的 `project_member`（`admin` 映射为 `editor`，`editor`/`viewer` 保持不变），不丢失已有协作访问权；
  - 对无自己组织的纯协作者自动补建个人组织。
- `public.project`、`public.project_member`、`public.invite`、`public.organization_join_request` 的 `organization_id` 外键改指 `auth.organization(id) ON DELETE RESTRICT`；授予 `rls_definer` / `genealogy_app` 对 `auth.organization` 与 `auth.member` 的只读权限，PostgreSQL RLS 辅助函数统一改读 `auth.member` 与 `public.project_member`。

### 2. 家族级权限收口：显式四动作、角色与两个入口
- **动作一等公民（四动作）**：
  - `read`：读取家族与谱系/谱文/谱书内容
  - `write`：增删改人物、关系、事件、谱文、谱书及家族资料
  - `manage_members`：邀请、直加、改角色、撤销家族协作者、审批加入申请
  - `delete_project`：软删除家族
- **角色收口**：
  - 管理者角色 `MANAGER_ROLES = ('owner', 'admin')` 由 `auth.member` 推导，**绝不写入 `project_member`**，也不使用 `session.activeOrganizationId` 缓存管理者判定（防止外部协作者用自身 active org 的 `owner` 身份越权）。
  - `project_member.role` 仅允许 `'editor' | 'viewer'`（取消 `project_member` 上的 `admin` 角色）：
    - `viewer`：`['read']`（且经统一敏感字段守卫剔除高敏信息）
    - `editor`：`['read', 'write']`
    - `owner / admin`：全部四项动作
- **两个显式入口与一致性锁死**：
  1. `can(user, action, project)`：单条鉴权唯一入口；`project.deleted_at IS NOT NULL` 直接返回 `false`。
  2. `visibleProjects(user)`（`GET /api/v1/projects`）：家族列表集合查询（返回本人组织的未软删家族 ∪ `project_member` 中的未软删家族），并通过对拍测试锁死 `visibleProjects(u).has(p) === can(u, 'read', p)`。

### 3. 复用 `public.invite` 邀请体系（收口为纯家族级）
- 保留现有 `public.invite` 与 `public.organization_join_request`（支持手机号/邮箱精准直加、定向邀请、微信二维码/分享链接、可选审批与立即撤销），将 `project_id` 收口为 `NOT NULL`，移除全部组织级邀请与组织成员管理接口。

### 4. 敏感字段统一脱敏、软删除与审计留痕
- **敏感字段常量**：`SENSITIVE_FIELDS = ['id_card', 'phone', 'address', 'email']`（代码常量，不做配置表）。
- **`viewer` 读路径脱敏**：`owner / editor` 读取全量人物档案；`viewer` 经统一 `redact()` / 角色过滤剔除 `person_attribute` 中的敏感属性与 `person_address` 详细住址，调用 `reveal` 解密接口直接返回 `403`。
- **软删除**：`public.project` 增加 `deleted_at TIMESTAMPTZ`，`DELETE /api/v1/projects/:projectId` 改为置 `deleted_at = now()`，所有查询与 RLS 过滤 `deleted_at IS NULL`（暂不做前端回收站 UI）。
- **审计留痕**：`audit_log` 固定记录 `member.grant` / `member.revoke` / `member.role_change` / `project.delete`，与业务写入同事务（通过 `SAVEPOINT` 兜底），失败记错但不阻断家谱数据保存。

### 5. 前端导航与统一家族列表（零空间切换）
- 左上角 `AppTitle` 改为静态「云谱」品牌标识（点击回 `/projects`），彻底移除「切换空间」下拉菜单。
- 主侧边栏移除「成员」「组织设置」两项；协作者管理统一收口在各家族「家族设置 → 协作成员」内。
- `/projects` 页面单页展示两个分区：「我创建的家族」与「我协作的家族」（无外部协作时自动隐藏），点击任意协作家族直接进入工作台，无需切换空间。

### 6. 明确不做（Non-goals）
- **不做匿名公开只读链接**：所有人查看家谱均须注册登录并经 `can()` 鉴权，不提供免登录公开页，不保留 `public_slug` / `publish_fields` / `publish_living` 字段。
- 账号与具体 `person` 的身份核验绑定（含 `owner` / `admin` / `editor` / `viewer`）已由独立表 `project_person_binding` 承载，详见 `ADR-0077`。

## 权衡与后果
- **正面**：彻底消除「切换空间 / 多组织 / 组织管理员 vs 家族管理员」心智负担；全站登录态访问无匿名旁路；单一真相源杜绝组织表与认证表漂移；`viewer` 脱敏与软删除显著提升家谱隐私与数据安全；对拍测试从工程上锁死列表与单条鉴权一致性。
- **代价**：未来若真实出现「一人多组织」需求，只需删除 `member_user_id_uniq` 并将 `visibleProjects()` 中的单一 `my_org_id` 改为成员组织集合即可平滑扩展。
