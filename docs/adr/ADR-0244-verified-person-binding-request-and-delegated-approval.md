# ADR-0244: 成员绑定申请三层核验、审批上下文与近亲委托审批

- **日期**：2027-01-02
- **状态**：已采纳（Implemented）
- **关联 ADR**：ADR-0077（实名绑定与亲属称谓）、ADR-0104（轻量绑定申请）、ADR-0136（直系近亲委托审批）

## 背景与痛点

此前已入族普通成员（`viewer`）在世系人物详情抽屉点击「申请绑定」时，前端不收集任何核验信息、直接提交 `(userId, personId)`；审批端卡片仅展示 `账号名 → 人物名 / 世系 / 生年 / 邮箱`（如 `522487 → 李婉琳 桐梓毛台箕公 1981年生 522487@qq.com`），管理员无法判断账号背后是否为本人，也看不到目标人物的父母/配偶锚点或谱内登记手机号比对结果。

同时，系统已有的两套核心能力尚未接入「已入族成员申请绑定」链路：
1. 手机号自助核验（`bind_person` 短信验证码与谱内预留 `phone` 属性匹配）；
2. 家族开启 `delegated_approval` 后的直系近亲委托审批（单一真源 `app.list_delegated_unbound_relatives`）。

## 决策

### 1. 三层核验流（兼容手机与微信注册，兼顾存量邮箱）

- **L1 账号已验证手机直通**：当申请人 `authUser.phoneNumber` 非空且唯一命中目标在世未绑定人物的 `person_attribute(kind='phone')` 时，提交绑定申请直接免审通过并生效（`verification_method = 'sms_phone'`），返回 `autoApproved: true` 与 `boundPerson`。
- **L2 微信/无账号手机用户短信自证**：新增 `POST /projects/:projectId/person-binding-requests/sms/send` 与 `POST /projects/:projectId/person-binding-requests/sms/confirm`，复用 `bind_person` 短信通道与限流器。仅通过 `SECURITY DEFINER` 函数 `app.match_person_binding_phone` 返回布尔值判断目标人物是否唯一命中该手机号，不向未验证者泄露谱内手机号；验证通过后原子完成绑定（`verification_method = 'sms_phone'`）。
- **L3 人工核验申请与拒绝回显**：
  - `person_binding_request` 新增 `contact_phone`、`verification_note`、`rejection_reason` 三列；
  - 申请弹窗采集两项极简必填信息：**联系手机**（账号已绑手机时自动预填，未绑时必填）与 **身份核验说明**（必填，提示填写父/母姓名、配偶姓名或所属房支）；
  - 拒绝申请支持选填 `reason`（提供快捷理由标签与自定义输入），并在申请人侧 `GET /person-binding` 返回 `lastRejectedRequest` 回显上次拒绝理由。

### 2. 审批卡片上下文补齐

`GET /projects/:projectId/person-binding-requests` 返回目标人物的审批核验上下文：
- `generation`（世次）、`fatherName`、`motherName`、`spouseNames`（亲属锚点）；
- `contactPhone`、`verificationNote`（申请人填写的联系手机与核验说明）；
- `personPhone`（仅管理员/编辑可见的谱内登记手机号）与 `phoneMatched`（申请人账号手机或联系手机是否与谱内登记一致）；
- 审批卡片支持点击目标人物直达世系图定位查看。

### 3. 近亲委托审批打通

当 `project.member_invite_policy = 'delegated_approval'` 时，复用 `app.list_delegated_unbound_relatives(project_id, self_person_id)` 单一真源，新增 `SECURITY DEFINER` 函数 `app.can_review_person_binding_request(project_id, person_id)` 并接入 `person_binding_request`（SELECT / UPDATE）与 `project_person_binding`（INSERT / UPDATE）的 RLS 策略：
- 所有者/管理者与目标人物的已绑定直系近亲（核心家庭 + 直系后代）均可查看并审批/拒绝该绑定申请；
- 审批与拒绝通过 `SELECT ... FOR UPDATE` 行锁保证并发下「谁先审以谁为准、不重复生效」。

## 后果

- 手机注册族人只要谱内预留了手机号，点击绑定即可秒过，管理员零介入；
- 微信注册族人也可凭短信验证码自助秒过，无法秒过的申请附带联系手机、核验说明与目标人物亲属锚点，审批决策一目了然；
- 开启委托审批的家族，由近亲就近核实分担管理员压力，且权限口径与邀请入谱完全一致。
