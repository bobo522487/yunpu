# ADR-0242: 统一采丁闭环——邀请注册绑定与已绑定查看者直系近亲补录

- **日期**: 2027-01-02
- **状态**: Accepted
- **关联 ADR**: ADR-0077（人物绑定）、ADR-0082（查看者修改已绑定本人资料白名单）、ADR-0104（加入申请与直系委托审批）、ADR-0243（零依赖 Excel 批量导入）

## 背景与问题

系统原有两套并行的宗亲信息收集机制：
1. **独立 H5 采丁模块（`census`）**：管理员创建采丁任务生成 H5 二维码，宗亲匿名填报家庭快照，经审核写入世系；但 H5 匿名会话无法关联平台注册账号与微信 `openid`，导致「填报完无法自动入族绑定、也无法直接看谱」。
2. **链接邀请与加入申请（`invite` + `join_request`）**：宗亲通过小程序邀请码填写个人注册信息，审核通过后自动成为家族 `viewer` 并绑定本人世系节点，立即看谱与「定位到我」，但受限于 `viewer` 只读边界（ADR-0082 仅开放本人基础字段编辑），无法在入谱后继续补录自己的父母、配偶、兄妹、儿女。

这两套机制重叠维护、心智割裂，且实际修谱场景本质只有两条清晰轨道：
- **线上自助轨**：微信群发邀请小程序码 → 宗亲填写个人注册信息 → 审核通过自动绑定本人 → 看谱并在本人节点补录父母、配偶、兄妹、儿女。
- **线下汇总轨**：分房管理员线下发 Excel 表格收集 → PC 端一键批量导入（ADR-0243）或人工代录。

## 架构决策

### 1. 统一线上采丁到「邀请入族 → 绑定本人 → 看谱与近亲补录」

- 取消独立的线上 H5 采丁表单心智，所有线上群发扫码收集统一归口到现有「链接邀请 / 加入申请」流程。
- 在 **Module** `apps/api/src/modules/person/self-relative-guard.ts` 中新增纯函数守卫 `assertViewerSelfRelativeAllowed(ctx, input)`，并在 `createRelativeForProject` 中复用与 ADR-0082 一致的 `withProjectAction(userId, projectId, "read", ..., { readOnly: false })` **Seam**。
- 当调用方为 `viewer` 时，必须同时满足以下全部不变量，否则拒绝返回 `403 FORBIDDEN`：
  1. 当前用户在本家族已完成 `project_person_binding`，且 `input.anchorPersonId === boundPersonId`；
  2. `input.relations` 中每条关系的 `otherPersonId`（缺省时为 `anchorPersonId`）仅允许落在以下单跳直系集合内：
     - **本人节点（`boundPersonId`）**：允许父母（`ALL_PARENT_CHILD_RELATION_KINDS`）、配偶（`spouse`）、兄弟姐妹（`sibling`）；
     - **本人已有父母节点（`existingParentIds`）**：仅允许 `other_to_new` 亲子关系（为本人新增同父/同母兄妹）或 `spouse`（将新录入的另一位父母与已有父母建立配偶关系）；
     - **本人已有配偶节点（`existingSpouseIds`）**：仅允许 `other_to_new` 亲子关系（将新录入子女关联至本人配偶）；
  3. 若携带 `companion`（新增子女时同步创建配偶节点），其 `childRelation.kind` 必须为亲子关系；
  4. `input.anchorEvents` 仅允许空数组或 `marriage` 事件，禁止写入其他锚点事件；
  5. 严禁 `viewer` 删除人物、修改他人资料或跨节点添加非直系关系。
- 每次近亲新增均沿用 `createPersonMutation` 自动写入 `family_activity`（「最新动态」），管理员可随时巡检与修订。

### 2. 全端权限同步（Single Source of Truth）

- 在 `@yunpu/genealogy-core` 的 `canAddRelative(myRole, boundPerson?, anchorPersonId?)` 中统一判定逻辑：具备 `write` 权限的角色可为任意人物添加亲属；`viewer` 仅在 `anchorPersonId === boundPerson?.personId` 时返回 `true`。
- 同步更新小程序（`person-detail-flow.js` + `apps/miniprogram/lib/generated/genealogy-core/`）与 Web（`LineagePage.tsx` + `PersonDetailPanel.tsx`），让已绑定 `viewer` 在本人节点直接唤起「添加亲属」（父母、配偶、兄妹、儿女），同时保持「删除」「拖动换父」「编辑他人」完全禁用。

### 3. 退役旧 H5 采丁前端入口与匿名 H5 路由

- 前端移除「家族管理 → 采丁管理」侧栏项，将历史深链 `/projects/$projectId/census` 与 `?section=census` 自动重定向至家族管理的「申请管理 → 链接邀请」页签；将 `/c/$code` 与 `/census/mp` 旧 H5 链接替换为清晰的退役引导页（提示联系家族管理员获取最新小程序邀请码）。
- 后端退役 `/census/h5/session`、`/census/h5/recover/send-code`、`/census/h5/recover/verify` 匿名 H5 路由；数据库既有 `census_task` / `census_submission` 表与历史迁移脚本保持只读不动，避免破坏存量生产数据库。

## 权衡与后果

- **优点**：彻底消除两套并行采丁系统的重复维护；宗亲只需一次微信扫码注册审核即可完成「入族 → 绑定 → 看谱 → 补录直系全家」完整闭环；守卫模块纯函数化，可直接单元测试所有越权边界。
- **风险与缓解**：已绑定 `viewer` 新增的直系近亲直接入谱免二次审批，存在录入笔误可能；通过「单跳直系强约束 + 禁止删除/修改他人 + 自动写入最新动态审计」将影响面严格控制在本人直系家庭内，管理员可随时修正。
