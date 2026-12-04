# ADR-0077: 账号绑定谱系人物（身份核验模式）与亲属称谓能力

- **状态**: 已采纳
- **日期**: 2026-12-04
- **关联**: 承接 ADR-0076（一人一组织与极简家族级权限模型）；同步更新 `GLOSSARY.md`

## 背景

ADR-0076 确立了「全员必须注册登录查看、不做免登录公开链接」的权限基线。在此之上，家谱成员分为两类使用诉求：

- **族内成员**（包括家族创建者、`editor`、`viewer`）：希望将自己的平台账号绑定到家谱中的具体「谱系人物（Person）」节点，从而在看谱时自动高亮「我在谱系中的位置」、一键定位到自己、实时计算任意族人与自己的中文亲属称谓，并在本人作为 `viewer` 时能够查看自己节点下的手机号/住址等个人敏感档案。
- **外部查看者 / 未绑定成员**：只需登录查看家族内容，无需绑定任何谱系人物。

若直接把 `person_id` 列加在 `project_member` 上，会破坏 ADR-0076 的核心不变量（`owner` / `admin` 由 `auth.member` 推导、绝不进入 `project_member`），导致家族创建者无法绑定自己；若同时放开「免审批自由绑定」与「`viewer` 查看本人敏感字段」，则会形成遍历全族敏感数据的越权漏洞。因此本决策采用「独立绑定表 + 严格 1 对 1 身份核验模式」。

## 决策

### 1. 独立绑定表 `public.project_person_binding`（不改 `project_member` 不变量）
- 新建 `public.project_person_binding` 存储已生效的账号—人物绑定，覆盖全部四种角色（`owner` / `admin` / `editor` / `viewer`）：
  - 主键：`PRIMARY KEY (project_id, user_id)`（同一用户在同一个家族内最多绑定 1 个谱系人物）。
  - 唯一约束：`UNIQUE (project_id, person_id)`（同一谱系人物在同一家族内最多被 1 个账号绑定，严格 1 对 1）。
  - 联合外键：`FOREIGN KEY (project_id, person_id) REFERENCES public.person(project_id, id) ON DELETE CASCADE`（从存储层杜绝跨家族绑定；人物被删除时自动清理绑定）。
  - 外键：`user_id REFERENCES auth.user(id) ON DELETE CASCADE`、`organization_id REFERENCES auth.organization(id) ON DELETE RESTRICT`、`bound_by REFERENCES auth.user(id) ON DELETE SET NULL`。
  - 时间戳：`created_at`、`updated_at`。
- `project_member` 保持 ADR-0076 约定不变，仅存 `editor | viewer`。

### 2. 在世约束与生命周期联动
- **在世校验**：无论是管理员直绑、成员自助直绑，还是 `viewer` 发起认领 / 管理员审批通过，目标人物必须满足 `is_living = true AND merged_into_id IS NULL`（防止误绑已故先祖或已合并废弃节点）。
- **已故保留**：已绑定的人物后续在谱系中被标记为已故（`is_living = false`）时，保留已有绑定记录，不追溯删除。
- **人物合并迁移**：当已绑定人物 A 合并进目标人物 B（`merged_into_id = B`）时，若 B 同属本家族且尚未被他人绑定，同事务将绑定迁移至 B；否则清理 A 的绑定记录。
- **成员移除联动**：当协作者被移出家族（删除 `project_member`）时，同事务删除该用户在该家族的 `project_person_binding` 并将该用户未处理的 `person_claim_request` 置为 `cancelled`。

### 3. 身份核验与认领审批流（`public.person_claim_request`）
新建 `public.person_claim_request` 表承载 `viewer` 的认领申请：
- 字段：`id`（UUIDv7）、`organization_id`、`project_id`、`user_id`、`person_id`、`status`（`pending | approved | rejected | cancelled`）、`note`（选填认领说明，如「三房长子」）、`reviewed_by`、`reviewed_at`、`created_at`、`updated_at`。
- 约束：部分唯一索引 `uq_person_claim_pending_user_project ON (project_id, user_id) WHERE status = 'pending'`（同一用户在同一家族同时最多有 1 条待审申请）。
- **按角色分层操作权限**：
  - **`owner` / `admin`（拥有 `manage_members`）**：可为自己或家族内任意有效成员直接绑定、改绑或解绑任意在世且未绑定人物；可审批（批准 / 驳回）家族内所有 `pending` 认领申请。
  - **`editor`**：可直接自助绑定、改绑或解绑**自己**（目标须在世且未被他人绑定）；不可代他人绑定或审批认领。
  - **`viewer`**：不可直绑；可对任意在世且未绑定人物提交认领申请、撤回自己的 `pending` 申请，或主动解绑已生效的本人绑定。
- **审批通过事务语义**：在单个数据库事务内锁定目标人物 → 复检 `is_living = true` 与未被绑定 → 写入/替换 `project_person_binding` → 将该申请标为 `approved` → 将同一 `person_id` 的其余 `pending` 申请自动标为 `rejected`（冲突保护）→ 记录审计日志。

### 4. 权限边界与本人敏感字段例外
- **`can()` 四动作矩阵不变**：绑定人物绝不赋予 `viewer` 任何写权限（`write`）、成员管理权限（`manage_members`）或删除权限（`delete_project`）。
- **本人敏感字段例外**：
  - 当且仅当调用方是 `viewer`，且访问或解密（`reveal`）的目标人物 ID **等于其在该家族已生效的 `project_person_binding.person_id`** 时，跳过 `viewer` 脱敏过滤并允许 `reveal` 返回本人敏感字段（手机号、身份证号、住址、邮箱等），同时照常写入审计日志。
  - `viewer` 访问家族内任何其他人物（含直系亲属、已提交但尚未批准的认领目标）仍严格执行脱敏且 `reveal` 返回 `403`。

### 5. 审计留痕与接口设计
- 在 `AUDIT_ACTIONS` 中新增 4 个动作（沿用 `SAVEPOINT` 非阻断写入）：
  - `person.bind`：绑定或改绑人物（记录目标 `userId`、`personId`、是否经审批）
  - `person.unbind`：解绑人物
  - `person_claim.approve`：批准人物认领申请
  - `person_claim.reject`：驳回人物认领申请
- 核心接口（全部经 `can(user, 'read' | 'manage_members', project)` 鉴权）：
  - `GET /api/v1/projects` 与单家族详情：附带当前用户的 `myBoundPerson`（`{ personId, lineageId, displayName } | null`）。
  - `GET /api/v1/projects/:projectId/members`：每条成员记录附带 `boundPerson`（含 `owner` / `admin`）。
  - `PUT /api/v1/projects/:projectId/person-binding`：自助直绑 / 改绑自己（仅 `owner` / `admin` / `editor`）。
  - `DELETE /api/v1/projects/:projectId/person-binding`：解绑自己（全角色可用）。
  - `PUT /api/v1/projects/:projectId/members/:userId/person-binding` 与 `DELETE .../person-binding`：管理员指定、改绑或解绑任意成员（需 `manage_members`）。
  - `POST /api/v1/projects/:projectId/person-claims` / `GET .../person-claims` / `DELETE .../person-claims/:claimId`：`viewer` 提交认领、查询认领列表（`viewer` 仅见自己，管理员见全家族）、撤回待审申请。
  - `POST /api/v1/projects/:projectId/person-claims/:claimId/approve` 与 `/reject`：管理员审批认领（需 `manage_members`）。

### 6. 前端体验与亲属称谓计算
- **谱系画布高亮与「定位到我」**：
  - 当 `myBoundPerson` 存在时，对应人物节点展示「我」角标与专属高亮描边；画布工具栏提供「定位到我」按钮，点击后即使当前在其他支系也会自动切换至 `myBoundPerson.lineageId` 并平滑居中聚焦。
  - 人物详情面板在未绑定状态下展示「认领为我」入口（`owner`/`admin`/`editor` 一键绑定，`viewer` 弹出备注框提交认领申请；已提交待审时展示「认领审核中」与撤回入口）。
- **亲属称谓计算器（`apps/web/src/features/lineage/domain/kinship.ts`）**：
  - 纯前端领域模块，基于已有 `lineageGraphIndex`（父子 / 母子 / 配偶边）做最短路径 BFS，结合双方性别与长幼排行（`birthYear` / 兄弟次序）映射到中文亲属称谓表（覆盖直系上四代下四代、同辈兄弟姐妹、伯叔姑舅姨、堂表亲、配偶及岳父母/公婆/妯娌/连襟等常用关系）。
  - 超出映射范围或跨多步姻亲时，优雅回退为结构化描述（例如「长两辈 · 宗亲」「同辈 · 姻亲」），不强行猜测错误称谓。
  - 选中任意人物时，在详情面板顶部直接展示「称谓：xxx（相对我）」。
- **成员管理页**：成员表新增「绑定人物」列（支持管理员弹窗检索并绑定/改绑/解绑），并在同页展示「人物认领申请」审批列表（含申请人、目标人物、备注、一键通过/驳回）。

## 明确不做（Non-goals）
- **不做多对一绑定**（多人绑定到同一谱系人物）：因已放开本人敏感字段查看，必须保持严格 1 对 1 身份核验，杜绝共享节点导致敏感信息外泄。
- **不做基于绑定的写权限提升**：`viewer` 绑定后仍不可编辑自己或他人的节点资料；若需允许族人自助补充资料，后续应以独立的「建议修改 / 审批入谱」工作流实现。
- **不做跨家族绑定**：一个账号可在不同家族分别绑定各自家族内的 1 位人物，互不影响。

## 权衡与后果
- **正面**：完全兼容 ADR-0076 的 `owner`/`admin` 推导模型，家族创建者也能绑定自己并享受定位与称谓能力；严格 1 对 1 + `viewer` 审批制从根源杜绝「借认领遍历全族敏感字段」的越权风险；亲属称谓纯前端计算零后端查询开销。
- **代价**：引入两张小表（`project_person_binding`、`person_claim_request`）及一套轻量审批交互；跨支系亲属称谓首版仅在当前已加载支系图谱内计算（同一家族多支系间未建跨支系边时提示「不同支系」）。
