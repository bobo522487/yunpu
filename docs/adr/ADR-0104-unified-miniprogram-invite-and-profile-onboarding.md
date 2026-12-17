# ADR-0104: 微信小程序统一邀请加入、个人资料采集与双轨认证

- **状态**: 已采纳
- **日期**: 2026-12-17
- **相关**: ADR-0074（家族邀请双轨）、ADR-0082（人物绑定）、ADR-0094（跨谱系三步找己）

## 背景

微信小程序需要在两个场景中支持家族所有者邀请族人加入家族：
1. **谱系人物详情页底部「邀请Ta加入」**（在世且未绑定人物）
2. **家族门户首页顶部卡片「邀请族人」**（面向家族微信群转发）

原设计倾向于区分「一对一定向目标人物邀请（跳过审核与资料填报）」与「一对多群发邀请」。在设计审视中发现：
- 谱系中原有在世人物的资料往往不够完整，邀请加入正是采集与补全族人实时资料（生辰、学历、职业、现居地、手机号、微信号等）的最佳时机；
- 微信分享卡片可能被二次转发，若跳过身份核验直接自动绑定指定人物存在误绑与越权风险；
- 统一为一种「邀请加入」流程能显著降低模型与交互复杂度，无需在 `invite` 表引入 `target_person_id`。

## 决策

### 1. 统一邀请模型（不再区分一对一目标人物绑定）
- 入口 1（人物详情底部「邀请Ta加入」）与入口 2（家族首页「邀请族人」）均由 **家族所有者（`owner`）** 发起，统一生成家族链接邀请（`kind = 'link'`, `role = 'viewer'`, `requireApproval = true`, `maxUses = null`, 有效期 7 天），通过微信原生转发卡片（`/pages/invite/accept?token=...`）与复制链接分发。
- `public.invite` 表不新增 `target_person_id` 字段。

### 2. 受邀人三步入族与个人资料采集
- 受邀人打开小程序邀请落地页 `pages/invite/accept?token=...`：
  1. **落地与登录**：通过 `GET /api/v1/invites/preview?token=...` 预览家族名称与邀请状态；未登录则一键微信登录；若已是该家族成员直接引导进入谱系。
  2. **个人资料填写**：数据结构与谱系详情在世人物保持一致（剔除逝世/埋葬等非在世字段），包含：姓名（必填）、性别（必填）、姓氏、字辈、出生日期、出生地、字、号、学历、职业、常住地、手机号（自动预填账号绑定手机号）、微信号（预填账号微信昵称如有）、行传。提交后通过 `POST /api/v1/invites/submit-profile` 写入 `public.project_join_request.applicant_profile`（`jsonb`）并进入待审状态。
  3. **双轨认证（自助验证 + 管理员人工审核）**：
     - **自助手机号验证**：受邀人输入手机号调用 `POST /api/v1/invites/self-verify/sms/send`，后端通过 `SECURITY DEFINER` 函数在目标家族的在世未绑定族人中检索 `person_attribute(kind='phone')`：
       - 仅当精确命中 **1 位** 在世未绑定族人时发送短信验证码（用途 `bind_person`），否则返回结构化未匹配原因（`not_found` / `already_bound` / `multiple`），不泄露任何族人隐私，引导等待管理员审核；
       - 短信验证通过后，调用 `POST /api/v1/invites/self-verify/sms/verify` 在单事务内原子完成：批准待审加入申请、加入家族（`viewer`）、写入 `project_person_binding(verification_method='sms_phone')`、并以 **覆盖方式** 将申请人填写的新增/变更非空字段（含自动补充的 `phone` 与 `wechat`）写回该族人档案。
     - **管理员人工审核**：Web 端「家族管理 → 族人管理 → 族人申请」展示申请人提交的完整资料，支持三种处置：
       1. **拒绝**；
       2. **同意并绑定已有族人**：选择家族内一位在世未绑定人物，批准加入、完成绑定，并以 **覆盖方式** 将申报的非空字段与自动补充的 `phone`/`wechat` 写回该人物档案；
       3. **同意并以此新建族人**：选择归属谱系（单谱系默认选中），可选挂接一位已有亲属（父亲/母亲/配偶），批准加入、以申报资料及 `phone`/`wechat` 创建在世人物并完成绑定。

### 3. 覆盖合并与微信/手机号自动补充规则
- 无论经由自助验证还是管理员「同意并绑定已有族人」，申请人表单中提交的非空字段均采用 **覆盖更新（overwrite）** 策略写回目标人物，未填写的空字段保持原档案不变。
- 手机号优先取自助验证手机号或表单填写手机号，若为空则回退当前账号绑定手机号，自动写入 `person_attribute(kind='phone')`；微信号优先取表单填写微信号，若为空则回退账号微信昵称（如有），自动写入 `person_attribute(kind='wechat')`。

## 影响

- **数据库**：新增迁移 `0067_join_request_applicant_profile.sql`，为 `project_join_request` 增加 `applicant_profile jsonb` 列，并新增 4 个 `SECURITY DEFINER` 函数（`app.preview_invite`、`app.submit_invite_profile`、`app.match_invite_phone_candidate`、`app.complete_invite_self_verify`）以在受邀人尚未成为 `project_member` 时安全绕过租户 RLS 并保障数据隔离。
- **后端 API**：扩展邀请与加入申请路由与 OpenAPI 契约；扩展 `createPersonWithProfileInTx` / `mergePersonProfileInTx` 支持 `surname`、`birthPlace`、`wechat`。
- **Web 端**：增强「族人申请」审批流，支持查看申报资料与「绑定已有族人 / 新建族人」审批弹窗。
- **微信小程序**：新增 `pages/invite/accept` 页面，在家族页顶部卡片与谱系人物详情底部增加统一邀请入口及微信原生转发卡片支持。
