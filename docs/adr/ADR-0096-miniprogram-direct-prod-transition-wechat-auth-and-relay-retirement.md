# ADR-0096: 小程序生产直连临时过渡、生产微信登录链路启用与云函数中继退役

- **状态**: 已采纳
- **日期**: 2026-12-16
- **关联**: 临时修订 ADR-0095（小程序环境路由）；退役 ADR-0082 / ADR-0095 中的 `yunpu-auth-relay` 云函数中继路径；补充 ADR-0082 小程序只读与 H5 采丁解耦边界

## 背景

2026-12-16 排查微信开发者工具无法登录时确认了以下事实：

1. **开发域名离线**：`apps/miniprogram/config.js` 原按 `envVersion` 将 `develop` 路由到 `https://yunpu-dev.t-plus.com.cn`。该域名指向本地 Vite（`127.0.0.1:3000`）与 API（`127.0.0.1:3001`）的 Cloudflare 隧道；排查时本机 `3000/3001` 无监听，公网访问失败。开发者工具中所有 `/api/v1/auth/wechat/miniprogram/*` 请求 `status=0`（网络层失败），无法登录。
2. **临时直连生产**：为恢复开发调试，提交 `2f35dc5` 将 `ENV_VERSION_MAP.develop` 改为 `prod`，全部版本直连 `https://yunpu.t-plus.com.cn`，登录恢复。经确认该状态为**临时过渡，最终恢复开发/生产隔离**。
3. **生产微信能力未配置**：生产 `POST /api/v1/auth/wechat/miniprogram/session` 实测返回 `HTTP 500`、`{"ok":false,"code":"INTERNAL","message":"尚未配置微信小程序密钥"}`。短信/密码登录可用，但 `wx.login` 静默换态与登录后的微信 openid 自动绑定均失败；`bindMiniProgramWechatAccount` 吞掉失败，仅返回 `boundWechat: false`。经确认生产需启用完整微信登录链路，`WECHAT_MP_APP_SECRET` 可配置。
4. **云函数中继无主化**：`USE_CLOUD_RELAY` 为 `false`，`apps/miniprogram/cloudfunctions/yunpu-auth-relay` 不在请求链路中；但仓库仍保留 `CLOUD_ENV_ID`、云函数初始化分支、中继函数内重复的 `ACTION_ROUTE_MAP` 与路径白名单及其测试。该中继已成为无运行流量的并行真相源。

## 决策

### 1. `develop → prod` 仅作为临时过渡（修订 ADR-0095）

- 过渡期内保持 `ENV_VERSION_MAP.develop = "prod"`，`API_ENV_OVERRIDE` 保持为空；小程序仅保留生产请求合法域名 `https://yunpu.t-plus.com.cn`。该过渡是对 ADR-0095「`develop → dev`」的显式临时偏离，不得静默长期化。
- **退出条件（全部满足后恢复隔离）**：
  1. 本地开发链路恢复：`development` 环境 API 与 Vite 可启动，`https://yunpu-dev.t-plus.com.cn` 健康检查可达；
  2. 微信公众平台 `request` 合法域名补齐生产与开发两个域名；
  3. 将 `ENV_VERSION_MAP.develop` 恢复为 `"dev"`，同步更新 `config.js` 注释、ADR-0095 指向、`docs/wechat-miniprogram-setup.md` 与相关单测；
  4. 在恢复隔离前，不将 `develop → prod` 复制到其他端、发布流程或自动化任务中。
- **过渡期约束**：开发者工具中的写操作视为对生产数据的真实写入；不可逆/破坏性调试不得在开发版对生产真实家族执行（仅允许在明确的测试家族或只读路径内操作）。

### 2. 生产启用完整微信登录链路

- 生产部署显式配置微信小程序凭据与模式（通过部署秘密/环境变量注入，不入库、不进客户端、不写日志）：
  - `WECHAT_PROVIDER=miniprogram`
  - `WECHAT_MP_APP_ID=wx6e775e5a09ac0465`
  - `WECHAT_MP_APP_SECRET=<secret>`
  - `WECHAT_MP_ENV_VERSION` 与实际发布版本一致（`trial` / `release`）
- **启动期校验**：生产环境显式选择 `WECHAT_PROVIDER=miniprogram` 时，缺少 `WECHAT_MP_APP_ID` / `WECHAT_MP_APP_SECRET` 必须启动失败并给出明确缺项，不再允许以运行期 500 暴露。
- **运行期错误语义**：`POST /api/v1/auth/wechat/miniprogram/session` 的微信换取失败必须映射为结构化、可诊断的 `AppError`（区分配置缺失与微信侧拒绝），不得返回裸 `INTERNAL` 500；小程序端静默换态失败时按未登录态降级并保留可观测记录，不阻断短信/密码登录。
- **绑定失败可观测**：`loginMiniProgram` 自动绑定 openid 失败不阻断主登录，但必须记录失败原因与请求关联标识，不允许无痕吞错。
- 生产启用后，需验证：静默换态对已绑定用户返回 `200 + token`；未绑定用户返回 `bound: false`；短信/密码登录后 `boundWechat: true`。

### 3. 删除 `yunpu-auth-relay` 与云开发中继模式

- 删除 `apps/miniprogram/cloudfunctions/yunpu-auth-relay/` 及小程序端云开发中继分支：`USE_CLOUD_RELAY`、`CLOUD_ENV_ID`、`CLOUD_FUNCTION_NAME`、`app.js` 中的 `wx.cloud.init`、`lib/yunpu-client.js` 的双通道退回逻辑，以及 `project.config.json` 的 `cloudfunctionRoot`。
- 小程序网络层收敛为单通道：**HTTPS 直连 + Bearer 令牌**；保留现有请求白名单（后续按 ADR-0097 从契约派生）。
- 删除或改写所有以 `yunpu-auth-relay` 为前提的测试与文档（`tests/miniprogram/yunpu-client.test.ts` 的中继一致性用例、`docs/wechat-miniprogram-setup.md` 第二节、ADR-0095 的中继段落标注退役）。
- 退役后本项目运行链路不再依赖 CloudBase 环境 `bobo522487-d7gfce1ou15ed473c`；该云环境是否保留/销毁由运营在控制台决定，不在代码内自动删除。

## 权衡与后果

- **收益**：小程序网络与认证链路只剩一条，消除重复路由表与白名单漂移；生产微信登录链路不再是「配置缺失但无人知晓」的静默降级；过渡决策被显式记录并具备可执行的退出条件。
- **代价**：过渡期内开发者工具写生产数据风险仍在，只能靠操作约束与明确的恢复计划缓解；删除中继后失去零改动的 CloudBase 应急旁路，若未来需要必须按新 ADR 重新设计。
- **风险**：`WECHAT_MP_APP_SECRET` 属于高敏凭据，只能通过部署秘密注入；若微信主体认证或版本配置不匹配，`code2session` 仍可能失败，需要按结构化错误码排查。
