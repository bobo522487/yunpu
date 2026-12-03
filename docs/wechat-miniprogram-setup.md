# 微信扫码登录配置（个人微信小程序免费方案）

本文说明如何通过**个人主体微信小程序**零成本接入云谱电脑端微信扫码登录与个人资料微信绑定（对应 ADR-0056）。

- **当前已注册小程序信息**：
  - AppID：`wx6e775e5a09ac0465`
  - 原始 ID：`gh_0d79bda4b7a2`
- **默认行为**：未配置 `WECHAT_MP_APP_SECRET` 时，后端自动停留在 `dev` 本地联调模式（网页提供「模拟扫码 / 模拟确认」按钮）；配置后即切换为真实小程序码。

## 一、微信公众平台后台配置（约 5 分钟）

1. 登录 [微信公众平台](https://mp.weixin.qq.com/)（使用注册邮箱对应的管理员微信扫码）。
2. **获取 AppSecret**：左侧菜单「开发管理 → 开发设置 → 开发者 ID」，点击生成并妥善保存 `AppSecret`（**切勿提交到 Git 仓库**）。
3. **配置 HTTPS 合法域名**：在「开发管理 → 开发设置 → 服务器域名 → `request` 合法域名」中填写云谱 API 的正式 HTTPS 域名（如 `https://api.example.com`）。
4. **免费完成小程序 ICP 备案**：左侧「设置 → 基本信息 → 小程序备案」，个人主体免费提交（通常 3–7 个工作日完成，备案通过后方可发布正式版）。

## 二、导入并上传体验版 / 正式版小程序

仓库已内置零构建依赖的原生小程序工程 `apps/miniprogram/`（已预填 AppID `wx6e775e5a09ac0465`）：

1. 打开「微信开发者工具」→ 导入项目 → 选择目录 `apps/miniprogram`。
2. 修改 `apps/miniprogram/config.js` 中的 `API_BASE_URL` 为你的后端地址：
   - **开发版联调**：可在微信开发者工具右上角「详情 → 本地设置」勾选「不校验合法域名」，指向局域网或内网穿透地址。
   - **体验版 / 正式版**：必须指向已配置在 `request` 合法域名中的 HTTPS 地址。
3. 点击右上角「上传」→ 登录公众平台「管理 → 版本管理」将其设为**体验版**（可先在体验版完整跑通扫码登录），备案通过后点击「提交审核」发布为**正式版**。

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

## 四、常见错误码排查

| 错误码 / 现象 | 原因 | 处理 |
| --- | --- | --- |
| `41030 invalid page` | `WECHAT_MP_ENV_VERSION=release` 时正式版尚未发布 `pages/auth/confirm` | 联调阶段改为 `WECHAT_MP_ENV_VERSION=trial` 或 `develop` |
| `40125 invalid appsecret` | AppSecret 填错或已在后台重置 | 重新复制最新 AppSecret 并重启 API |
| `40029 invalid code` | `wx.login()` 拿到的 `js_code` 已过期或被重复使用 | 刷新二维码重新扫码确认 |
| 小程序内提示网络失败 | 未配置 HTTPS `request` 合法域名 | 在公众平台添加合法域名，或开发版勾选不校验合法域名 |

## 五、提交微信审核注意事项

- 微信审核通常会拒审「首页纯空白或仅做网页登录壳子」的小程序；`apps/miniprogram/pages/index/index` 已提供云谱简介、使用指引与扫码入口，建议在提交审核时填写真实的「家谱助手 / 宗亲协作」服务类目与功能说明。
- 个人小程序未绑定微信开放平台时，`code2Session` 仅返回小程序 `openid`；后端已通过 `mp:<openid>` 前缀隔离存储，未来升级企业开放平台拿到 `unionid` 后可平滑迁移。
