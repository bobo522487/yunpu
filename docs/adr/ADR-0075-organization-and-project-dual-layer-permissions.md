# ADR-0075: 组织 + 家族（Project）双层权限与单家族协作邀请模型

- **状态**: 已被 ADR-0076 替代
- **日期**: 2026-12-04
- **关联**: ADR-0074（用户邀请与成员直加双轨模型，本决策将其作用域由纯组织级扩展为组织 + 家族双层）、`GLOSSARY.md`

## 背景

云谱既有权限模型（`organization_member` + `requireProjectMember`）完全挂在组织级。当同一组织下维护多个家族（例如「清河张氏家族」「陇西李氏家族」或示范家族）时，一旦把某位宗亲邀请为组织 `editor`，对方会同时获得组织下全部家族的编辑权限，在 C 端个人多姓修谱和 B 端修谱工作室多客户场景下均存在明显的越权风险。

## 决策

### 1. 组织 + 家族（Project）双层权限模型
- 新增 `public.project_member (project_id, user_id, role, created_at, updated_at)`，支持将注册用户精准授权至单个家族（角色 `admin / editor / viewer`），对同组织内未授权的其他家族完全不可见。
- **两类身份并存且零破坏兼容**：
  - **组织核心成员（`organization_member`）**：从组织「成员」页添加，按其组织角色默认访问本组织全部家族（适合修谱工作室内部核心团队，完全兼容历史成员数据）。
  - **家族协作者（`project_member`）**：从具体家族内部添加，仅对被授权的家族生效。
  - **有效角色合成规则**：当某用户在某家族同时存在组织角色与家族角色时，取权限等级更高者（`admin > editor > viewer`）；仅在家族有角色而无组织角色时，仅对该家族生效。

### 2. 单家族协作者的隔离与组织级统一审计
- 权限严格隔离：仅拥有单家族权限的协作者登录工作区后，项目列表仅展示其被授权的家族，自动隐藏「新建家族」「组织成员」「组织设置」等组织管理入口，且不额外为其自动创建多余的个人组织。
- 组织总表可审计清退：组织所有者/管理员在组织「成员」总表中除「组织核心成员」外，可查看所有「家族协作者（标注已授权的家族数与具体家族）」，并支持一键收回其在该组织下全部家族权限。
- 当协作者被移出全部家族且不属于任何组织时，回落至 `/onboarding` 引导页。

### 3. 家族管理员（Project Admin）的权限边界
- **允许**：管理本家族全部谱系/谱文/成书内容、修改本家族基础设置（堂号/字辈/简介等）、在「家族成员」中直加/邀请/调整/移除本家族协作者、审批本家族的加入申请。
- **禁止**：删除或归档家族、在组织内新建其他家族、访问组织设置或查看/操作组织内其他家族（上述能力仍归属组织 `owner / admin`）。

### 4. 复用 ADR-0074 双轨邀请体系至家族级
- 复用同一套 `public.invite` 与 `public.organization_join_request` 体系，扩展可空列 `project_id uuid REFERENCES public.project(id) ON DELETE CASCADE`：
  - `project_id IS NULL`：组织级邀请（加入 `organization_member`）；
  - `project_id IS NOT NULL`：家族级邀请（仅加入 `project_member`，完整支持手机号/邮箱精准直加与定向邀请、微信链接/二维码、次数/有效期控制、需审批开关、跨通道补绑与站内待处理邀请）。
- 在每个家族内部提供独立的「家族成员」管理与邀请入口，作为拉宗亲协作的日常主入口，避免误授全组织权限。

## 权衡与后果

- **正面**：彻底解决「把宗亲拉进清河张氏却能看/改组织全部家族」的越权痛点；兼顾修谱工作室（核心团队 + 客户家族隔离）与个人多家族修谱两类场景；复用了 ADR-0074 全部双轨邀请基础设施。
- **代价与改造面**：
  - 需新增迁移 `0044_project_member_and_scoped_invites.sql`（建 `project_member` 表、更新 `project` 及其子表的 RLS 可见性函数 `app.visible_project_array()` 或双层策略、给 `invite` 与 `organization_join_request` 补 `project_id` 并更新 `app.accept_invite` / `app.direct_add_member` / `app.review_join_request`）；
  - `apps/api/src/access.ts` 的 `requireProjectMember` 升级为合并查询 `organization_member` 与 `project_member` 取高权限；
  - `GET /organizations` 与 `GET /organizations/:id/projects` 需兼容仅拥有 `project_member` 的协作者视图（只返回其有权限的家族，并标识 `isCollaboratorOnly` 以便前端隐藏组织管理入口）。
