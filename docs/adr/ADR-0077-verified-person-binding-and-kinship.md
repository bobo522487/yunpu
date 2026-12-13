# ADR-0077: 账号绑定谱系人物（预留手机号短信核验模式）与亲属称谓能力

- **状态**: 已采纳
- **日期**: 2026-12-04
- **关联**: 承接 ADR-0076（一人一组织与极简家族级权限模型）；同步更新 `GLOSSARY.md`

## 背景

ADR-0076 确立了「全员必须注册登录查看、不做免登录公开链接」的权限基线。在此之上，家谱成员分为两类使用诉求：

- **族内成员**（包括家族创建者、`editor`、`viewer`）：希望将自己的平台账号绑定到家谱中的具体「谱系人物（Person）」节点，从而在看谱时自动高亮「我在谱系中的位置」、一键定位到自己、实时计算任意族人与自己的中文亲属称谓，并在本人作为 `viewer` 时能够查看自己节点下的手机号/住址等个人敏感档案。
- **外部查看者 / 未绑定成员**：只需登录查看家族内容，无需绑定任何谱系人物。

若直接把 `person_id` 列加在 `project_member` 上，会破坏 ADR-0076 的核心不变量（`owner` / `admin` 由 `auth.member` 推导、绝不进入 `project_member`），导致家族创建者无法绑定自己；若允许 `viewer` 免验证自由绑定又放开本人敏感字段，则会产生遍历全族敏感数据的越权漏洞。

借助谱系中已有的 `person_attribute(kind = 'phone')` 与平台既有的短信验证码体系（`sms-service`），采用「**预留手机号 + 短信验证码核验**」可彻底省去人工审批队列，同时保持与人工审批同等强度的身份核验。

## 决策

### 1. 单一独立绑定表 `public.project_person_binding`（零审批表，不改 `project_member`）
- 仅新增 1 张表 `public.project_person_binding` 存储已生效的账号—人物绑定，覆盖全部四种角色（`owner` / `admin` / `editor` / `viewer`）：
  - 主键：`PRIMARY KEY (project_id, user_id)`（同一用户在同一个家族内最多绑定 1 个谱系人物）。
  - 唯一约束：`UNIQUE (project_id, person_id)`（同一谱系人物在同一家族内最多被 1 个账号绑定，严格 1 对 1）。
  - 联合外键：`FOREIGN KEY (project_id, person_id) REFERENCES public.person(project_id, id) ON DELETE CASCADE`（从存储层杜绝跨家族绑定；人物被删除时自动清理绑定）。
  - 外键：`user_id REFERENCES auth.user(id) ON DELETE CASCADE`、`organization_id REFERENCES auth.organization(id) ON DELETE RESTRICT`、`bound_by REFERENCES auth.user(id) ON DELETE SET NULL`。
  - 字段：`verification_method`（`'direct' | 'sms_phone'`，记录是管理员/编辑直绑还是经预留手机号短信核验绑定）、`created_at`、`updated_at`。
- 不建审批表、不做人工审批流；`project_member` 保持 ADR-0076 约定不变，仅存 `editor | viewer`。

### 2. 在世约束与生命周期联动
- **在世校验**：无论是管理员/编辑直绑，还是 `viewer` 短信核验绑定，目标人物必须满足 `is_living = true AND merged_into_id IS NULL`（防止误绑已故先祖或已合并废弃节点）。
- **已故保留**：已绑定的人物后续在谱系中被标记为已故（`is_living = false`）时，保留已有绑定记录，不追溯删除。
- **人物合并迁移**：当已绑定人物 A 合并进目标人物 B（`merged_into_id = B`）时，若 B 同属本家族且尚未被他人绑定，同事务将绑定迁移至 B；否则清理 A 的绑定记录。
- **成员移除联动**：当协作者被移出家族（删除 `project_member`）时，同事务删除该用户在该家族的 `project_person_binding`。

### 3. 分层绑定与预留手机号短信核验规则
- **`owner` / `admin`（拥有 `manage_members`）**：
  - 可为自己或家族内任意有效成员直接绑定、改绑或解绑任意在世且未绑定人物（`verification_method = 'direct'`，免短信验证码）。
  - 对于谱系里尚未录手机号、或多人共用同一手机号（如老人留子女号码）的族人，管理员既可在谱系中补录手机号让族人自助核验，也可在成员页直接手动指派绑定。
- **`editor`**：
  - 可直接自助绑定、改绑或解绑**自己**（目标须在世且未被他人绑定，`verification_method = 'direct'`）。
- **`viewer`（预留手机号 + 短信验证码一键核验，零审批）**：
  - **候选自动发现（不泄露他人信息）**：仅当当前用户账号已绑定验证手机号（`auth.user.phone_number IS NOT NULL AND phone_number_verified = true`）且尚未在本家族绑定人物时，后端比对 `person_attribute(kind = 'phone')`（清洗空格、连字符、统一 `+86` 前缀规范化后比对）：
    - 若家族内**恰好命中 1 位**在世且未绑定的人物，在家族上下文中返回 `suggestedBindPerson: { personId, lineageId, displayName }`，前端弹出/展示「检测到谱系中的 XXX 预留了您的手机号，验证绑定为我」；
    - 若命中 `0` 位或 `>= 2` 位（多人共用手机号），返回 `suggestedBindPerson: null`，不触发免审候选，由管理员手动指派或补录区分。
  - **强制短信二次核验**：用户点击「确认绑定」时，复用现有 `sms-service`（新增 `SMS_PURPOSES` 枚举值 `'bind_person'`，5 分钟有效、60 秒冷却、5 次试错上限与 IP/手机号/用户限流）：
    1. **发送验证码**（`POST /api/v1/projects/:projectId/person-binding/sms/send`）：传入 `personId`（及可选 `phone`；若未传则取当前用户的 `auth.user.phone_number`）。后端校验目标人物在世、未被他人绑定、且该手机号规范化后与目标人物的 `person_attribute(kind = 'phone')` 精确匹配，匹配后才向该手机号发送验证码（未匹配返回统一模糊错误并计入限流，防止暴力枚举他人手机号）。
    2. **校验并绑定**（`POST /api/v1/projects/:projectId/person-binding/sms/verify`）：传入 `personId`、`phone`（或默认当前账号手机号）与 6 位短信 `code`。同事务消费验证码 → 复检人物在世、未被绑定且手机号仍匹配 → 写入 `project_person_binding(verification_method = 'sms_phone')` → 记审计日志。
  - **主动解绑**：全角色均可通过 `DELETE /api/v1/projects/:projectId/person-binding` 随时解绑自己。

### 4. 权限边界与本人敏感字段例外
- **`can()` 四动作矩阵不变**：绑定人物绝不赋予 `viewer` 任何写权限（`write`）、成员管理权限（`manage_members`）或删除权限（`delete_project`）。
- **本人敏感字段例外**：
  - 当且仅当调用方是 `viewer`，且访问或解密（`reveal`）的目标人物 ID **等于其在该家族已生效的 `project_person_binding.person_id`** 时，跳过 `viewer` 脱敏过滤并允许 `reveal` 返回本人敏感字段（手机号、身份证号、住址、邮箱等），同时照常写入审计日志。
  - `viewer` 访问家族内任何其他人物（含直系亲属、`suggestedBindPerson` 尚未完成短信验证的候选人物）仍严格执行脱敏且 `reveal` 返回 `403`。

### 5. 审计留痕与接口设计
- 在 `AUDIT_ACTIONS` 中新增 2 个动作（沿用 `SAVEPOINT` 非阻断写入）：
  - `person.bind`：绑定或改绑人物（记录目标 `userId`、`personId`、`verificationMethod`）
  - `person.unbind`：解绑人物
- 核心接口（全部经 `can(user, 'read' | 'manage_members', project)` 鉴权）：
  - `GET /api/v1/projects` 与单家族详情：附带当前用户的 `myBoundPerson`（`{ personId, lineageId, displayName } | null`）以及未绑定时的 `suggestedBindPerson`（仅精确命中唯一在世人物时返回）。
  - `GET /api/v1/projects/:projectId/members`：每条成员记录附带 `boundPerson`（含 `owner` / `admin`）。
  - `PUT /api/v1/projects/:projectId/person-binding`：自助直绑 / 改绑自己（仅 `owner` / `admin` / `editor`）。
  - `DELETE /api/v1/projects/:projectId/person-binding`：解绑自己（全角色可用）。
  - `POST /api/v1/projects/:projectId/person-binding/sms/send` 与 `/verify`：预留手机号短信核验并一键绑定（面向 `viewer`，也兼容微信/邮箱登录未绑手机号的族人输入自己在谱系中预留的手机号完成核验）。
  - `PUT /api/v1/projects/:projectId/members/:userId/person-binding` 与 `DELETE .../person-binding`：管理员指定、改绑或解绑任意成员（需 `manage_members`）。

### 6. 前端体验与亲属称谓计算
- **谱系画布高亮与「定位到我」**：
  - 当 `myBoundPerson` 存在时，对应人物节点展示「我」角标与专属高亮描边；Web 端画布左下角工具栏仅在当前谱系包含已绑定本人（`myBoundPerson.lineageId === currentLineageId`）时展示「定位到我」按钮，点击后在当前谱系内选中并平滑居中聚焦（2026-12-13 修订：取消原跨谱系自动跳转以避免误触，小程序端顶部条仍保留跨谱系定位能力）。
  - 若 `myBoundPerson` 为空且 `suggestedBindPerson` 存在，画布顶部展示轻提示条「检测到谱系中的 XXX 预留了您的手机号，验证绑定为我」，点击弹出 6 位短信验证码输入框，验证通过立即高亮并定位。
  - 在世且未绑定人物的详情面板展示「绑定为我」入口：`owner`/`admin`/`editor` 一键直绑；`viewer` 弹出预留手机号 + 短信验证码核验弹窗。
- **亲属称谓计算器（`apps/web/src/features/lineage/domain/kinship.ts`）**：
  - 纯前端领域模块，基于已有 `lineageGraphIndex`（父子 / 母子 / 配偶边）做最短路径 BFS，结合双方性别与长幼排行（`birthYear` / 兄弟次序）映射到中文亲属称谓表（覆盖直系上四代下四代、同辈兄弟姐妹、伯叔姑舅姨、堂表亲、配偶及岳父母/公婆/妯娌/连襟等常用关系）。
  - 超出映射范围或跨多步姻亲时，优雅回退为结构化描述（例如「长两辈 · 宗亲」「同辈 · 姻亲」），不强行猜测错误称谓。
  - 选中任意人物时，在详情面板顶部直接展示「称谓：xxx（相对我）」。
- **成员管理页**：成员表新增「绑定人物」列，支持管理员直接检索并指定/改绑/解绑任意成员的谱系人物，无额外审批队列页签。

## 明确不做（Non-goals）
- **不做人工认领审批流**：不建 `person_claim_request` 表与审批队列 UI；有预留手机号走短信核验自助绑定，无预留或共用手机号由管理员补录手机号或直接指派。
- **不做多对一绑定**：因已放开本人敏感字段查看，必须保持严格 1 对 1 身份核验，杜绝共享节点导致敏感信息外泄。
- **不做基于绑定的写权限提升**：`viewer` 绑定后仍不可编辑自己或他人的节点资料。
- **不做跨家族绑定**：一个账号可在不同家族分别绑定各自家族内的 1 位人物，互不影响。

## 权衡与后果
- **正面**：彻底省去审批表、审批接口与管理员审批心智负担；短信二次核验从根源杜绝旧号/代留号误绑与借认领遍历全族敏感字段的风险；同时兼容手机号登录与微信/邮箱登录用户；与 ADR-0076 的 `owner`/`admin` 推导模型完全契合。
- **代价**：未在谱系中预留手机号的 `viewer` 需先联系管理员补录手机号或由管理员直接指派；每次自助核验消耗 1 条短信（已通过 60 秒冷却与多级限流控成本）。
