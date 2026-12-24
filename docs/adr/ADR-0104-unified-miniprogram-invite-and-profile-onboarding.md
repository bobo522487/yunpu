# ADR-0104: 统一邀请加入、个人资料采集、双轨认证与旧自助绑定退役

- **状态**: 已采纳
- **日期**: 2026-12-17
- **取代**: ADR-0094（多谱系「快速找己」三步向导）
- **相关**: ADR-0074（家族邀请双轨）、ADR-0077（预留手机号核验与亲属称谓）

## 背景

云谱需要在微信小程序（人物详情页底部「邀请Ta加入」、家族门户首页卡片「邀请族人」）与 Web 端（`/invite/$token`）为家族所有者提供统一的邀请加入体验。同时，旧版 ADR-0094 的「快速找己」三步向导与人物详情直接自绑流程在系统内形成了另一套并行的身份认领路径：

- 谱系中原有在世人物的资料往往不够完整，邀请加入正是采集与补全族人实时资料（生辰、别名、学历、职业、手机、邮箱、地址、传记等）的最佳时机；
- 微信分享卡片与网页链接可能被二次转发，若跳过身份核验直接自动绑定指定人物存在误绑与越权风险；
- 保留旧版「快速找己 / 直接自绑」会造成双端心智割裂、维护两套绑定 API 与测试负担，且无法在入族前统一采集在世个人资料。

## 决策

### 1. 统一邀请模型（不再区分一对一目标人物绑定）
- 入口 1（人物详情底部「邀请Ta加入」）与入口 2（家族首页「邀请族人」）均由 **家族所有者（`owner`）** 发起，统一生成家族链接邀请（`kind = 'link'`, `role = 'viewer'`, `requireApproval = true`, `maxUses = null`, 有效期 7 天），通过微信原生转发卡片（`/pages/invite/accept?token=...`）与复制链接（`/invite/$token`）分发。
- `public.invite` 表不新增 `target_person_id` 字段。

### 2. 双端统一三步入族与个人资料采集（小程序 + Web）
- 受邀人打开小程序 `pages/invite/accept?token=...` 或 Web `/invite/$token`：
  1. **落地与登录**：通过 `GET /api/v1/invites/preview?token=...` 预览家族名称与邀请状态；未登录则引导登录；若已是该家族成员直接引导进入谱系。
  2. **个人资料填写**：数据结构与谱系详情在世人物保持一致（剔除逝世/埋葬等非在世字段），按人物详情分区组织为三段：
     - **重要资料**：姓名（必填，文本输入）、性别（必填，胶囊点选：`男 / 女 / 其他 / 未知`）、出生日期（必填，日期选择器）、出生地点（选填，文本输入）；
     - **基本资料**：别名（选填，文本输入，对应 GEDCOM 7.0 `2 TYPE AKA`，落库 `person_name(kind='aka')`）、学历（选填，下拉选择 9 项：`小学 / 初中 / 高中 / 中专 / 大专 / 本科 / 硕士 / 博士 / 其他`，落库 `person_attribute(kind='education_level')`）、职业（选填，文本输入）、手机（选填，自动预填账号绑定手机号）、邮箱（选填，落库 `person_attribute(kind='email')`）、地址（选填，落库 `person_attribute(kind='address')`）；
     - **传记**：传记（选填，多行文本输入，落库 `person.biography`；全站界面术语由「行传」统一改为「传记」）。
     - 表单不再显示姓氏、字辈、字、号及微信号输入框；提交后通过 `POST /api/v1/invites/submit-profile` 写入 `public.project_join_request.applicant_profile`（`jsonb`）并进入待审状态。
  3. **双轨认证（自助手机号认证 + 管理员人工审核）**：
     - **自助手机号认证**：受邀人输入手机号调用 `POST /api/v1/invites/self-verify/sms/send`，后端通过 `SECURITY DEFINER` 函数在目标家族的在世未绑定族人中检索 `person_attribute(kind='phone')`：
       - 仅当精确命中 **1 位** 在世未绑定族人时发送短信验证码（用途 `bind_person`），否则返回结构化未匹配原因（`not_found` / `already_bound` / `multiple`），不泄露任何族人隐私，引导等待管理员审核；
       - 短信验证通过后，调用 `POST /api/v1/invites/self-verify/sms/verify` 在单事务内原子完成：批准待审加入申请、加入家族（`viewer`）、写入 `project_person_binding(verification_method='sms_phone')`、并以 **覆盖方式** 将申请人填写的新增/变更非空字段（含别名 `aka`、邮箱 `email` 及后台自动补充的 `phone` 与 `wechat`）写回该族人档案。
     - **管理员人工审核**：Web 端「家族管理 → 族人管理 → 族人申请」展示申请人提交的完整资料，支持三种处置：
       1. **拒绝**；
       2. **同意并绑定已有族人**：选择家族内一位在世未绑定人物，批准加入、完成绑定，并以 **覆盖方式** 将申报的非空字段与自动补充的 `phone`/`wechat` 写回该人物档案；
       3. **同意并以此新建族人**：选择归属谱系（单谱系默认选中），可选挂接一位已有亲属（父亲/母亲/配偶），批准加入、以申报资料及 `phone`/`wechat` 创建在世人物并完成绑定。

### 3. 覆盖合并与微信/手机号自动补充规则
- 无论经由自助手机号认证还是管理员「同意并绑定已有族人」，申请人表单中提交的非空字段均采用 **覆盖更新（overwrite）** 策略写回目标人物，未填写的空字段保持原档案不变。
- 手机号优先取自助验证手机号或表单填写手机号，若为空则回退当前账号绑定手机号，自动写入 `person_attribute(kind='phone')`；微信号不再暴露于表单，后端于审批绑定/新建及自助验证阶段静默回退读取账号微信昵称/标识（如有），自动写入 `person_attribute(kind='wechat')`。

### 4. 退役旧自助绑定流程与存量兜底策略
- **下线并物理清理**：移除小程序与 Web 两端的旧「快速找己」三步向导（ADR-0094）、人物详情页「绑定为本人 / 解除绑定」操作及旧短信核验弹窗；物理删除后端 5 个旧自助绑定接口（`GET /person-binding/candidates`、`PUT /person-binding`、`DELETE /person-binding`、`POST /person-binding/sms/send`、`POST /person-binding/sms/verify`）及对应 `candidate-matcher.ts`、前端向导组件与过时测试。
- **保留接口与兜底入口**：
  - 保留 `GET /api/v1/projects/{projectId}/person-binding` 读取当前用户绑定态，继续服务「定位到我」、五服视图、亲属称谓与本人敏感字段可见性；
  - 保留 Web 后台「家族管理 → 族人管理 → 族人绑定」（`PUT/DELETE /api/v1/projects/{projectId}/members/{userId}/person-binding`）作为管理员给已入族未绑定成员（含家族所有者本人）绑定、换绑或解绑的唯一兜底入口；
  - 小程序与 Web 对「已入族但尚未绑定本人」的成员仅展示状态提示，引导联系家族管理员在后台完成绑定。

## 影响

- **数据库**：
  - 迁移 `0067_join_request_applicant_profile.sql` 为 `project_join_request` 增加 `applicant_profile jsonb` 列及 4 个 `SECURITY DEFINER` 函数（`app.preview_invite`、`app.submit_invite_profile`、`app.match_invite_phone_candidate`、`app.complete_invite_self_verify`）。
  - 迁移 `0068_person_name_kind_aka_and_invite_profile.sql` 扩展 `public.person_name` 约束 `ck_person_name_kind` 增加 `'aka'`（对应 GEDCOM 7.0 `2 TYPE AKA`），并升级 `app.complete_invite_self_verify` 支持回写 `alias`（`person_name(kind='aka')`）与 `email`（`person_attribute(kind='email')`）。
- **后端 API**：收口 `person-binding` 模块仅保留查询本人绑定态与管理员绑定/解绑；邀请入族全流程由 `project/invite-onboarding.ts` 承载；GEDCOM 编解码新增 `aka: "别名"` 双向映射。
- **Web 端**：`/invite/$token` 采用「重要资料 / 基本资料 / 传记」三段式入族表单；「族人申请」展示别名、学历、职业、手机、邮箱、地址、传记；名号编辑器新增「别名」类型；全站「行传」统一更名为「传记」。
- **微信小程序**：`pages/invite/accept` 采用与 Web 一致的三段式入族表单；人物编辑器名号列表新增「别名」；全站「行传」统一更名为「传记」。

## 2026-12-24 修订：恢复人物详情就地绑定/申请绑定与多谱系重名消歧

在不恢复旧「快速找己」三步向导与旧短信自绑接口的前提下，补齐「已入族但未绑定本人」用户的双端就地绑定体验，并在所有选人/审批绑定界面显式展示**谱系名称**（`lineageName`）以消除跨谱系重名歧义：

1. **按角色分层授权（保留零越权底线）**：
   - **`owner` / `admin` / `editor`**：本人未绑定且目标人物在世、未合并、未被他人绑定时，人物详情头部显示 **`绑定为我`**，一键直绑（`PUT /api/v1/projects/{projectId}/person-binding/self`）。
   - **`viewer`**：本人未绑定且查看在世未绑定人物时，人物详情头部显示 **`申请绑定`**（`POST /api/v1/projects/{projectId}/person-binding-requests`）；待审态显示 **`审批中`** 并支持撤回；禁止零核验直接自绑他人节点。
   - **`owner` / `admin`**：在人物详情 `···` 菜单新增 **`绑定成员`** 快捷入口（选择未绑定成员直接绑定当前人物）；在「待审批」列表中一键 **`通过` / `拒绝`** 绑定申请（事务内校验目标在世、未合并、未绑他人，冲突返回 409）。
2. **独立轻量表 `person_binding_request`（迁移 `0098`）**：
   - 与入族申请 `project_join_request` 解耦，包含 `project_id`、`user_id`、`person_id`、`status`（`pending | approved | rejected`）、`reviewed_by`、`reviewed_at`、部分唯一索引 `(project_id, user_id) WHERE status = 'pending'` 及严格租户 RLS。
3. **多谱系重名消歧（统一返回并展示 `lineageName`）**：
   - `GET /api/v1/projects/{projectId}/persons` 与绑定申请列表接口均返回可选 `lineageName`。
   - Web `JoinRequestReviewModal`、`AdminBindPersonModal`、`ProjectClanMembersSection` 待审批与绑定列表、以及小程序 `family-manage/requests` 的待审批与「族人绑定」Tab（新增未绑定成员绑定入口）全部显式展示谱系名称。
4. **提示与文案（ADR-0105）**：
   - 谱系顶栏 `未绑定本人` 轻提示条对未绑定全角色可见（管理员引导 `去绑定`，普通成员精简提示点击本人卡片申请）；按钮收口为 `绑定为我` / `申请绑定` / `撤回` / `绑定成员` / `通过` / `拒绝`。
