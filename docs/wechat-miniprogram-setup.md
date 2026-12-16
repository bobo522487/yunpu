# 微信扫码登录配置（个人微信小程序低成本方案）

本文说明如何通过**个人主体微信小程序**接入云谱电脑端微信扫码登录与个人资料微信绑定（对应 ADR-0056）。

> **成本前提修正（2026-12-03 实测）**：个人主体**免**微信开放平台网站应用的 300 元/年企业资质费，但「生成小程序码」这一步调用 `wxa/getwxacodeunlimit` 时，微信要求账号已完成微信认证（个人主体未认证会返回 `85412 personal entity not verified`，`trial` / `develop` / `release` 三种版本均如此）。未完成认证前只能使用 `dev` 模拟扫码。认证入口与费用以公众平台/服务商页面当前口径为准；参见下方第四节。

- **当前已注册小程序信息**：
  - AppID：`wx6e775e5a09ac0465`
  - 原始 ID：`gh_0d79bda4b7a2`
- **默认行为**：未配置 `WECHAT_MP_APP_SECRET` 时，后端自动停留在 `dev` 本地联调模式（网页提供「模拟扫码 / 模拟确认」按钮）；配置后即切换为真实小程序码。

## 一、微信公众平台后台配置（约 5 分钟）

1. 登录 [微信公众平台](https://mp.weixin.qq.com/)（使用注册邮箱对应的管理员微信扫码）。
2. **获取 AppSecret**：左侧菜单「开发管理 → 开发设置 → 开发者 ID」，点击生成并妥善保存 `AppSecret`（**切勿提交到 Git 仓库**）。
3. **配置 HTTPS 合法域名（ADR-0095 / ADR-0096，当前默认直连）**：在「开发管理 → 开发设置 → 服务器域名 → `request` 合法域名」中添加 `https://yunpu.t-plus.com.cn`。小程序当前全部版本（`release` / `trial` / `develop`）均直连生产域名（`develop → prod` 为临时过渡，退出条件见 ADR-0096）；恢复开发版独立环境时，再补充 `https://yunpu-dev.t-plus.com.cn` 并按 `wx.getAccountInfoSync().miniProgram.envVersion` 分流。
4. **免费完成小程序 ICP 备案**：左侧「设置 → 基本信息 → 小程序备案」，个人主体免费提交（通常 3–7 个工作日完成，备案通过后方可发布正式版）。
5. **完成微信认证（真实小程序码的前置条件）**：个人主体自助认证入口通常不可用；官方[服务商代认证小程序](https://developers.weixin.qq.com/doc/oplatform/Third-party_Platforms/2.0/product/weapp_wxverify.html)接口明确支持代个人类型小程序发起认证（`principal_type=0,1` 或 `customer_type=1,12,15`）。若不愿走服务商，可改用企业/个体工商户主体并自助认证。未完成认证时，`getwxacodeunlimit` 会稳定报 `85412`，后端会直接提示去完成认证。

## 二、微信云开发中继部署（已决策退役，待改造任务删除）

自 ADR-0095 起，`apps/miniprogram/config.js` 默认采用 **HTTPS 直连**（`USE_CLOUD_RELAY: false`）；当前全部版本均直连生产 `https://yunpu.t-plus.com.cn`（开发版 `develop` 亦为 ADR-0096 定义的临时过渡）。**ADR-0096 已决定删除 `yunpu-auth-relay` 与云开发中继模式；在对应改造任务完成前，以下仅为历史应急步骤，不应再新增依赖。** 原中继配置（云环境 ID：`bobo522487-d7gfce1ou15ed473c`）：

1. 在 `apps/miniprogram/config.js` 将 `USE_CLOUD_RELAY` 设为 `true`。
2. 在微信开发者工具中右键 `cloudfunctions/yunpu-auth-relay` → 选择 **「上传并部署：所有文件」**（零外部依赖，使用 Node 原生 `http/https`）。
3. 在「云开发控制台 → 云函数 → `yunpu-auth-relay` → 配置 → 环境变量」中配置双环境隔离变量（避免不同版本串环境）：
   - `YUNPU_API_BASE_URL_PROD=https://yunpu.t-plus.com.cn`（正式版 `release` / 体验版 `trial`）
   - `YUNPU_API_BASE_URL_DEV=https://yunpu-dev.t-plus.com.cn`（开发版 `develop`）
   - 若仅配置旧变量 `YUNPU_API_BASE_URL`，将作为缺省回退值使用。

## 三、后端环境变量配置

在 `.env.development`（或生产环境变量 / shell `export`）中配置：

```bash
WECHAT_PROVIDER=miniprogram
WECHAT_MP_APP_ID=wx6e775e5a09ac0465
WECHAT_MP_APP_SECRET=你的AppSecret
# 体验版联调填 trial，正式上线后改为 release
WECHAT_MP_ENV_VERSION=trial
WECHAT_MP_PAGE=pages/auth/confirm
```

> `scripts/env.sh up development` 会自动转发 shell 中显式 `export` 的 `WECHAT_*` 变量，无需每次手工覆盖 `.env.development`。
>
> **生产环境（ADR-0096）**：必须在部署环境变量中显式配置 `WECHAT_PROVIDER=miniprogram`、`WECHAT_MP_APP_ID`、`WECHAT_MP_APP_SECRET` 与 `WECHAT_MP_ENV_VERSION`（`trial` 或 `release`）。缺任一项 API 拒绝启动并输出缺失字段；凭据只通过部署秘密/`api.env` 注入，不入库、不写日志、不进客户端。

> 启用小程序登录链路后，`POST /api/v1/auth/wechat/miniprogram/session` 对已绑定用户返回 `bound: true` 与 Bearer 令牌，未绑定用户返回 `bound: false`；微信换取失败统一返回结构化错误（`UNAVAILABLE`/`UNAUTHORIZED` + `details.wechatReason`），不再返回裸 `INTERNAL 500`。

## 四、常见错误码排查

| 错误码 / 现象 | 原因 | 处理 |
| --- | --- | --- |
| `85412 personal entity not verified` | 个人主体小程序未完成微信认证，`getwxacodeunlimit` 对所有 `env_version` 一律拒绝 | 按第一节第 5 步完成认证（服务商代认证或更换为企业/个体工商户主体）；未认证时只能退回 `WECHAT_PROVIDER=dev` 模拟扫码。后端已把该码转成明确的认证提示 |
| `41030 invalid page` | `WECHAT_MP_ENV_VERSION=release` 时正式版尚未发布 `pages/auth/confirm` | 联调阶段改为 `WECHAT_MP_ENV_VERSION=trial` 或 `develop` |
| `40125 invalid appsecret` | AppSecret 填错或已在后台重置 | 重新复制最新 AppSecret 并重启 API |
| `40029 invalid code` | `wx.login()` 拿到的 `js_code` 已过期或被重复使用 | 刷新二维码重新扫码确认 |
| 小程序内提示网络失败 | 未配置 HTTPS `request` 合法域名 | 在公众平台添加合法域名，或开发版勾选不校验合法域名 |

## 五、提交微信审核注意事项

- 微信审核通常会拒审「首页纯空白或仅做网页登录壳子」的小程序；`apps/miniprogram/pages/index/index` 已提供云谱简介、使用指引与扫码入口，建议在提交审核时填写真实的「家谱助手 / 宗亲协作」服务类目与功能说明。
- 个人小程序未绑定微信开放平台时，`code2Session` 仅返回小程序 `openid`；后端已通过 `mp:<openid>` 前缀隔离存储，未来升级企业开放平台拿到 `unionid` 后可平滑迁移。
