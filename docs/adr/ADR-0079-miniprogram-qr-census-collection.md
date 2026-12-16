# ADR-0079: 二维码小程序采丁（Census Task & Census Submission）

- **状态**: 已采纳
- **日期**: 2026-12-11
- **关联**: 延续 ADR-0078 单表三角色（`owner` / `editor` / `viewer`）与单一业务工作台导航、复用 `apps/api/src/modules/auth/wechat-service.ts` 无限小程序码能力与 `apps/miniprogram` 微信云开发中继架构、复用 `pii.ts` 敏感字段加密与 `media` 资产管线；同步更新 `GLOSSARY.md`。**（2026-12-16 注：云函数中继 `yunpu-auth-relay` 已按 ADR-0096 退役，本 ADR 中与中继相关的描述仅作历史记录。）**

## 背景

传统与现代修谱过程中，宗亲分散在各地且长辈主要使用微信，编委则在 PC 端维护谱系树与成书排版。仅依赖 PC 端「链接邀请 + 家族成员协作」存在两类核心摩擦：
1. **门槛过高**：大量宗亲只需要提交自己这一户的生卒、配偶、子女与照片信息，不需要注册云谱账号、进入家族协作者名单或操作复杂谱系画布。
2. **隐私与数据污染风险**：若直接开放谱系编辑权限，既可能导致全族敏感字段在微信群外泄，也可能因误操作或重名挂错房支污染正式 `person` / `person_relation` / `lineage_projection`。

因此需要一套独立于成员协作体系的「微信小程序扫码采丁 + PC 端集中审核入谱」闭环。

## 决策

### 1. 领域实体与权限边界
- 新增两项独立实体，严格与 `invite` / `project_join_request` / `project_member` / `person` 解耦：
  - **采丁任务（`census_task`）**：归属某家族（`project_id`）及指定谱系图（`lineage_id`），支持双锚点模式——`anchor_person_id` 为空时为「谱系图级采丁码」，非空时为「人物节点锚点码」。记录短码 `code`（满足微信 `scene <= 32` 字符限制）、状态（`active` / `paused` / `closed`）、有效期 `expires_at`、可选访问口令哈希 `passcode_hash`、采集字段开关（如是否启用身份证号）与创建人。
  - **采丁申报（`census_submission`）**：宗亲扫码提交的整户结构化信息暂存单，记录 `task_id`、`project_id`、`lineage_id`、提交者微信 `openid`（及脱敏联系手机号）、挂接线索、结构化成员载荷（主人物 + 可选配偶 + 多位子女）、状态（`pending` / `approved` / `rejected` / `withdrawn`）、驳回原因、审核人与入谱后的 `person_id` 映射快照。
- **零协作门槛与最小隐私暴露**：扫码人不写入 `project_member`，小程序端仅通过 `wx.login` 获取 `openid` 鉴权，严禁暴露全族谱系树与他人敏感字段，仅返回家族名/堂号、谱系图名、锚点人物脱敏摘要与本人提交记录。
- **权限控制**：仅家族 `owner` 与 `editor`（即 `canWrite`）可创建/管理采丁任务与审核入谱；`viewer` 侧边栏隐藏「采丁」入口且接口层拒绝访问。

### 2. 整户结构化采集与高敏字段保护
- 小程序表单坚持极简必填（`姓名 + 性别 + 与锚点/父辈关系`），其余信息（字辈/字号、在世状态与生卒日期、学历/职业、现居地、生平简介、头像照片、联系手机号）折叠选填。
- **身份证号默认关闭**，仅当采丁任务显式开启时展示；手机号、身份证号、详细住址等敏感字段在暂存单入库时即复用 `pii.ts` 加密存储，审核入谱写入 `person_attribute` / `person_address` 后自动遵循既有 `viewer` 脱敏策略。
- 申报单支持四态流转：`pending` 允许本人修改或撤回；`rejected` 展示驳回原因并支持一键修改重提；`approved` 后锁定只读。

### 3. 审核入谱与事务性合并
- 所有采丁申报一律先入暂存池，严禁跳过审核直接写入正式谱系图。
- PC 端审核时自动基于「同谱系图 + 同名/锚点邻近节点」给出疑似已有族人提示；编修者可对申报单中**每一位成员**分别选择「新建族人」或「合并至已有族人」，合并默认遵循**空白补全优先 + 字段级勾选覆盖**。
- 审核通过时在单次租户事务（`withTenantTransaction`）内完成人物创建/更新、`person_relation` 建边、`lineage_projection` 维护、`media_link` 正式挂载、回写 `census_submission` 的 `resolved_person_map` 与审计日志 `audit_log`。

### 4. 小程序通信中继、媒体暂存与 PC 单一主入口
- **通信中继**：扩展 `apps/miniprogram/cloudfunctions/yunpu-auth-relay`（或拆分为统一白名单中继），按动作白名单转发 `/api/v1/census/mp/*` 请求，继续免除微信小程序 `request` 域名配置阻碍，同时保留直连模式兼容。
- **媒体与海报**：小程序上传头像写入现有 `media_asset`（标记采丁暂存），入谱后转为人物 `media_link`，驳回/撤回或过期后由 `media-gc` 清理；PC 端前端基于 `getwxacodeunlimit` 返回的小程序码本地 Canvas 合成带堂号、锚点说明与口令提示的 PNG 采丁海报供群发。
- **PC 端导航入口**：仅设单一主入口——在 `ProjectMiniRail` 侧边栏新增「**采丁**」图标按钮（路由 `/projects/:projectId/census`，带待审核数量角标），在采丁工作区内统一完成任务创建（选择谱系图及可选锚点人物）、海报下载与待审申报审核。位置以 `ADR-0085` 为准：`家族 / 谱系 / 谱文 / 谱书 / 采丁 / 设置`（采丁居谱书之后、设置之前）。

## 后果与取舍
- **收益**：彻底隔离宗亲外部采集与正式谱系图，兼顾微信群传播转化率与家族数据安全；复用现有小程序码、云开发中继、PII 加密与媒体 GC，无新增外部基础设施依赖。
- **代价**：审核合并弹窗需要处理「整户多人 + 既有节点查重 + 字段级 diff」的组合状态，需在领域层抽离纯函数合并引擎以保障事务正确性与可测性。


## 修订记录（2026-12-12：外网域名解耦、太阳码降级诊断与小程序 HTTPS 直连）

> **2026-12-15 修订提示**：本节中的开发/生产域名与小程序单域名配置已由 `ADR-0095` 替代——生产固定同源 `https://yunpu.t-plus.com.cn`，开发固定同源 `https://yunpu-dev.t-plus.com.cn`（`yunpu-api.t-plus.com.cn` 退役），小程序按 `envVersion` 自动分流。

随着外网反代域名就绪（前端 `https://yunpu.t-plus.com.cn`、后端 `https://yunpu-api.t-plus.com.cn`），补充并确立以下部署与二维码约束：

1. **前后端公网域名拆分**：后端新增 `PUBLIC_WEB_URL` 环境变量表示前端公网地址（未配时依次回退 `CORS_ORIGINS[0]`、`BETTER_AUTH_URL`），`BETTER_AUTH_URL` 专职后端公网地址，杜绝采丁降级二维码拼出内网 `127.0.0.1` 或后端 API 域名。
2. **太阳码失败可见性**：`generateMiniProgramSceneQr` 不再静默吞掉微信 `wxa/getwxacodeunlimit` 报错（如 `41030` 页面未发布、`85412` 主体未认证、`40001/40125` 凭据无效），而是通过 `CensusTaskQrSchema.fallbackReason` 透传至 PC 端采丁海报弹窗告警提示。
3. **小程序通信通道默认切为 HTTPS 直连**：`apps/miniprogram/config.js` 默认 `USE_CLOUD_RELAY: false`、`API_BASE_URL: "https://yunpu-api.t-plus.com.cn"`（需在微信公众平台配置 `request` 合法域名），同时完整保留 `yunpu-auth-relay` 云函数中继代码作为可切换开关；小程序 `pages/census/entry.js` 同步兼容解析 `options.q` 以支持未来开启「扫普通链接二维码打开小程序」。
4. **公开降级落地页 `/census/mp`**：PC/Web 前端提供无需登录的 `/census/mp` 引导页，扫描降级链接时展示脱敏任务摘要与微信太阳码指引，避免 404。

## 修订记录（2026-12-13：采丁采集端迁至独立移动 H5，与云谱小程序彻底解耦）

依据 `ADR-0082` 第一性原理重构，将外部宗亲采丁前端载体由微信小程序迁移为独立移动 H5（`apps/web` 公开短链 `/c/:code`，兼容 `/census/mp?code=...`）：

1. **普通二维码一步直达**：PC 端采丁海报直接生成 `/c/:code` 普通 URL 二维码，长辈用微信扫一扫或手机相机直接打开填报，彻底绕开未认证个人主体小程序 `85412` 太阳码与普通链接拉起限制。
2. **提交者身份识别**：以零摩擦浏览器本地 `submitterToken`（服务端哈希存证）替代小程序 `openid` 支持本人申报查看/修改/撤回，并提供预留手机号 + 短信验证码跨设备找回兜底。
3. **小程序采丁页退役**：待 H5 采丁端上线后，从 `apps/miniprogram` 平滑移除 `pages/census/*`，使小程序回归纯粹的「谱系 / 谱书只读阅览端 + 电脑端登录器」。
