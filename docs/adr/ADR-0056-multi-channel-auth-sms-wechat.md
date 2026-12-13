# ADR-0056: 多通道认证体系（短信验证码、微信扫码与统一登录入口）

- **状态**：已采纳（2026-12-03）
- **决策者**：产品与工程团队
- **关联范围**：`packages/db`、`packages/shared`、`apps/api/src/modules/auth`、`apps/web/src/features/auth`

## 背景

云谱原有认证体系仅支持「邮箱 + 密码」且将 `/login` 与 `/register` 拆分为两个独立单卡片页面。面向国内家谱修纂与宗亲协作场景，存在两个核心痛点：

1. **首登门槛高**：国内用户更习惯微信扫码与手机短信免密登录，且不愿在「登录」与「注册」之间先做选择。
2. **多通道身份缺少统一契约**：现有 `auth.user` 仅包含 `email (NOT NULL UNIQUE)`，缺少手机号与第三方 OAuth 身份的规范化存储、风控限流与本地联调机制。

## 决策

### 1. 统一认证入口与主次优先级

- 将登录与注册收敛为**统一认证入口**（`/login` 为主入口，`/register` 复用同一组件并保留 `invite` 参数兼容）。
- 主推 **手机短信验证码（免密注册/登录合一）** 与 **微信扫码（首次扫码免强绑直进工作区）**，次级提供 **密码登录（支持邮箱或手机号）** 与邮箱注册切换；`/forgot-password` 升级为短信验证码重置密码闭环。

### 2. 数据模型与历史账号兼容

- 新增迁移 `0041_auth_phone_and_provider_identity.sql`：
  - `auth."user"` 扩展 `phone_number TEXT` 与 `phone_number_verified BOOLEAN NOT NULL DEFAULT FALSE`，并建立部分唯一索引 `ux_auth_user_phone_number (phone_number) WHERE phone_number IS NOT NULL`。
  - `auth.account` 建立联合唯一索引 `ux_auth_account_provider_account (provider_id, account_id)`，用于安全绑定微信身份（`provider_id = 'wechat'`，`account_id = unionId || openId`）。
- **合成占位邮箱策略**：为保持 Better Auth 内部 `auth.user.email NOT NULL UNIQUE` 约束及现有查询零破坏，纯手机号/纯微信注册用户写入内部保留域占位邮箱（`phone_<digits>@phone.yunpu.local` / `wx_<hash>@wechat.yunpu.local`，`email_verified = false`），在 `toSessionUser` / `getSession` 对外输出时隐藏占位邮箱（返回空字符串 `""`）并附带 `phoneNumber`。

### 3. 短信验证码（SMS OTP）与防刷风控

- 抽象可插拔 `SmsProvider`（默认 `console` 本地开发通道；通过 `SMS_PROVIDER` 环境变量预留 `aliyun` / `tencent` 生产接入位）。
- 验证码为 6 位加密随机数，有效期 5 分钟，使用加盐 SHA-256 哈希存入 `auth.verification`（`identifier = "sms:<purpose>:<phone>"`）。
- 风控规则：单手机号 60 秒发送冷却、IP/手机号双重频控、单码连续输错 5 次自动作废、验证通过即原子消费防重放。

### 4. 微信扫码状态机与本地开发降级

- 抽象 `WechatQrService`：
  - 票据状态机 `pending → scanned → confirmed | expired` 持久化在 `auth.verification`（`identifier = "wechat:qr:<ticket>"`，有效期 5 分钟）。
  - 生产配置 `WECHAT_APP_ID` + `WECHAT_APP_SECRET` 时，返回微信开放平台网站应用 QRConnect 标准授权地址并通过 `/api/v1/auth/wechat/callback` 完成 OAuth2 换取 `unionid/openid`。
  - 在 `development` / `test` 环境未配置微信密钥时，自动启用 Dev Sandbox 模拟扫码通道（`POST /api/v1/auth/wechat/dev-action`，生产或已配真实微信时禁用），保障端到端流程可验证。


### 4.1 补充决策（2026-12-03）：个人微信小程序低成本扫码通道

- 面向无企业主体的个人运营阶段，微信开放平台网站应用（300 元/年且需企业资质）不可用；新增 `WECHAT_PROVIDER=miniprogram` 通道（免网站应用资质费，但真实小程序码仍需主体认证，见下方约束）：
  - 票据 `ticket` 统一缩短为 24 位十六进制，原生满足 `wxa/getwxacodeunlimit` 的 `scene <= 32` 字符硬限制；
  - 后端缓存 `access_token` 并调用 `getUnlimitedQRCode` 直接返回 PNG `qrImageDataUrl` 给网页端渲染；
  - 小程序确认页通过 `POST /api/v1/auth/wechat/miniprogram/scan` 与 `confirm` 回传 `wx.login()` 的 `js_code`，后端调用 `sns/jscode2session` 换取身份；
  - 未绑定开放平台无 `unionid` 时，使用 `mp:<openid>` 前缀落库于 `auth.account (provider_id = 'wechat')`，与未来开放平台 `openid` / `unionid` 严格隔离。
   - **认证约束（2026-12-03 实测补充）**：`wxa/getwxacodeunlimit` 要求账号主体已认证；个人主体未认证时，`trial` / `develop` / `release` 三种 `env_version` 一律返回 `85412 personal entity not verified`，无法生成真实小程序码。因此「免开放平台 300 元/年」不等于「零成本可用」：上线前必须完成微信认证（个人主体走服务商代认证接口，或更换为企业/个体工商户主体后自助认证；入口与费用以平台当前页面为准）。未认证的本地/联调环境只能用 `WECHAT_PROVIDER=dev` 模拟扫码。
   - 后端把 `85412` 单独映射为可操作的用户提示（个人主体未完成微信认证），其他 wxacode errcode 仍回退通用文案；原始 `errcode:errmsg` 保留在 `auth.wechat.mp_qr_failed` 日志的 `reason` 中。

### 4.2 补充决策（2026-12-13）：未认证个人小程序免认证降级双轨（普通二维码 + 6 位口令）

为在个人主体未完成微信认证（0 元）阶段仍可正常使用微信登录与账号绑定，同时在未来完成微信认证后零改造恢复太阳码一步直扫，对 `WECHAT_PROVIDER=miniprogram` 增加自动降级双轨：

- **模式开关与自动熔断**：新增 `WECHAT_MP_QR_MODE=auto | wxacode | fallback`（默认 `auto`）。
  - `auto` 模式下优先调用 `wxa/getwxacodeunlimit`；当微信返回 `85412`（个人主体未认证）或 `41030`（目标页面未发布）时不再抛错阻断，而是自动降级为「普通二维码 + 6 位数字口令」，并在进程内缓存降级状态 10 分钟，避免每次打开登录页重复触发注定失败的上游请求。
  - `fallback` 模式下直接跳过太阳码请求、零延迟直出降级码；`wxacode` 模式下严格要求太阳码（失败时报错）。未来完成微信认证后，`auto` 模式在缓存过期或重启后自动恢复太阳码。
- **契约与 6 位短口令**：
  - `WechatQrInitSchema` 扩展可选字段 `shortCode`（6 位数字口令，5 分钟有效）与 `qrFallback`（`boolean`，标识当前为小程序免认证降级普通码）。
  - 后端在 `auth.verification` 中同步建立 `wechat:qr-code:<6位口令> → ticket` 短索引（与票据同 TTL，消费后作废，并增加防爆破频控）；小程序确认页与 `scan` 接口均支持通过 `ticket` 或 `shortCode` 定位票据，仍走 `wx.login()` + `sns/jscode2session` 换取 `mp:<openid>`，身份体系与既有模型 100% 统一。
- **双端交互与采丁兼容**：
  - **网页端**（`WechatQrPanel` 与 `BindWechatModal`）：当收到 `qrImageDataUrl` 时展示太阳码；降级态（无 `qrImageDataUrl`）使用前端内置 `qrcode` 库渲染可扫描的真实普通二维码（`qrUrl`，指向 `${PUBLIC_WEB_URL}/login?wx_ticket=<ticket>`），下方同步展示 6 位数字口令及指引文案（「打开云谱小程序 → 扫一扫或输入 6 位口令」）。
  - **小程序端**（`apps/miniprogram/pages/index`）：保留主按钮「扫一扫」，统一解析太阳码 `res.path` 与普通二维码 `res.result`——识别到登录票据跳转 `pages/auth/confirm`，识别到采丁降级链接（`/census/mp?code=...`）同步跳转 `pages/census/entry`（顺带打通 `ADR-0079` 未认证采丁扫码）；首页下方新增「输入 6 位登录口令」轻量入口，兼顾免举手机与手机同屏浏览器登录场景。

### 5. 原生 Better Auth 会话签发

- 短信与微信登录通过 `issueSessionHeaders` 直接写入 `auth.session` 并使用 Better Auth 原生 `makeSignature` + `getCookies` 签发签名 `Set-Cookie`，与现有 `auth.api.getSession`、组织初始化（`provisioning.ts`）和邀请机制 100% 兼容。

## 权衡与后果

- **收益**：国内用户注册登录路径压缩为一步；不破坏任何既有邮箱+密码测试与生产账号；无外部云密钥时本地即可完整测试全部状态机。
- **代价**：保留占位邮箱约定需在所有对外展示邮箱的接口统一过滤 `.yunpu.local` 内部域；后续账号安全中心增加「绑定/更换手机号与微信解绑」时需复用 `ux_auth_user_phone_number` 与 `ux_auth_account_provider_account` 唯一性约束。
