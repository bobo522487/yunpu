# ADR-0095: 生产/开发双环境同源域名规范与小程序多环境自动路由

- **状态**: 已采纳
- **日期**: 2026-12-15
- **关联**: 修订 ADR-0079（2026-12-12 外网域名段落）、补充 ADR-0090（2C1G 生产同源部署）

## 背景

历史阶段外网内网穿透调试期间，将 `https://yunpu.t-plus.com.cn`（前端）与 `https://yunpu-api.t-plus.com.cn`（后端）作为开发环境反代示例写入 `.env.example`、`ADR-0079`、`apps/miniprogram/config.js` 与单测中；同时线上生产与开发环境的域名发生倒挂，产生三类风险：

1. **生产/开发域名语义倒挂**：主域名 `yunpu.t-plus.com.cn` 应专职生产环境，开发外网入口应使用 `yunpu-dev.t-plus.com.cn`。
2. **开发/生产拓扑不对称**：生产环境已按 ADR-0090 采用 Caddy 单域名同源部署（`/` 静态前端 + `/api/*` 反向代理），而开发仍保留 `yunpu-api.t-plus.com.cn` 独立后端域名，增加了额外的 CORS/Cookie 跨域复杂度、证书与微信合法域名维护成本。
3. **小程序存在发版串环境风险**：`apps/miniprogram/config.js` 写死单一 `API_BASE_URL` 且默认开启云函数中继（`yunpu-auth-relay` 仅认单一 `YUNPU_API_BASE_URL`），发版前若漏改配置极易把正式版/体验版打到开发库，或让开发版误写生产数据。

## 决策

### 1. 双环境同源域名矩阵（下线 `yunpu-api.t-plus.com.cn`）

| 环境 | 规范域名 | 拓扑方式 | `PUBLIC_WEB_URL` / `BETTER_AUTH_URL` | `CORS_ORIGINS` |
| --- | --- | --- | --- | --- |
| **生产（production）** | `https://yunpu.t-plus.com.cn` | 单域名同源（2C1G ECS + Caddy：`/` → Web，`/api/*` → `api:3001`） | 均为 `https://yunpu.t-plus.com.cn` | 留空（同源无需跨域） |
| **开发（development）** | `https://yunpu-dev.t-plus.com.cn` | 单域名同源（外网隧道/反代直指本地 Vite `127.0.0.1:3000`，由 Vite 代理 `/api/*` → `127.0.0.1:3001`） | 均为 `https://yunpu-dev.t-plus.com.cn`（本地直连时为 `http://127.0.0.1:3001`） | 仅本地跨端口调试需要时填 `http://127.0.0.1:3000` |

- **退役 `yunpu-api.t-plus.com.cn`**：不再作为开发或生产后端域名使用；在已发布的新版微信小程序过审上线前，外部 DNS/隧道可短暂保留过渡，新版全量生效后彻底删除。

### 2. 微信小程序按 `envVersion` 自动路由与默认 HTTPS 直连

- **自动环境映射**（`apps/miniprogram/config.js`）：读取 `wx.getAccountInfoSync().miniProgram.envVersion`：
  - `release`（正式版）→ `prod` → `https://yunpu.t-plus.com.cn`
  - `trial`（体验版）→ `prod` → `https://yunpu.t-plus.com.cn`（发版前用体验版验证生产配置与数据，避免微信审核或族人扫体验码落到开发库）
  - `develop`（开发版）→ `prod` → `https://yunpu.t-plus.com.cn`（2026-12-16 起为**临时过渡**，见 ADR-0096；开发隧道恢复并满足退出条件后应恢复为 `develop → dev`）
  - 无法获取 `envVersion`（如异常运行时）→ 默认回退 `prod`（宁可走生产只读也不把线上流量误导开发）；同时保留本地显式覆盖开关供真机调试。
- **默认切为 HTTPS 直连**：`USE_CLOUD_RELAY: false`。微信公众平台「开发管理 → 开发设置 → 服务器域名 → `request` 合法域名」配置两个域名：
  - `https://yunpu.t-plus.com.cn`
  - `https://yunpu-dev.t-plus.com.cn`
- **云函数中继双环境隔离兜底（已决策退役，见 ADR-0096）**：原设计保留 `apps/miniprogram/cloudfunctions/yunpu-auth-relay`，客户端调用时透传白名单环境标识 `env: "prod" | "dev"`，云函数按 `env` 分别读取 `YUNPU_API_BASE_URL_PROD` / `YUNPU_API_BASE_URL_DEV`（缺省回退 `YUNPU_API_BASE_URL`），严禁客户端透传任意目标 URL（防 SSRF），同时保证临时启用中继时不会串环境。2026-12-16 决策删除该中继与小程序云开发模式（ADR-0096），删除完成后本节仅作历史记录。

### 3. 生产域名一键切换脚本与零停机迁移清单

- 新增 `scripts/prod/switch-domain.sh <new_domain>`：
  1. 校验域名格式并备份 `/opt/yunpu/deploy.env` 与 `/opt/yunpu/api.env`；
  2. 原子更新 `PUBLIC_DOMAIN`、`BETTER_AUTH_URL`、`PUBLIC_WEB_URL`（并清理旧 `CORS_ORIGINS` 中的错误域名）；
  3. 重新拉起 `api` 与 `web` 容器（Caddy 自动为新域名签发 Let's Encrypt 证书）；
  4. 执行 `https://<new_domain>/api/health` 与 `/api/ready` 冒烟校验。
- 迁移顺序要求：先切 DNS `A` 记录与开发隧道 → 在 ECS 执行 `switch-domain.sh yunpu.t-plus.com.cn` → 微信公众平台添加 `request` 合法域名并发布新版小程序 → 新版小程序过审全量后再删除旧 `yunpu-api.t-plus.com.cn` DNS 记录。

## 权衡与后果

- **收益**：生产与开发拓扑完全同源对称，彻底消除跨域 Cookie/CORS 差异；小程序按运行版本自动隔离生产/开发后端，零人工改配置发版风险；默认 HTTPS 直连消除云函数冷启动与配额瓶颈。
- **代价**：切换生产域名后，原有旧域名下的浏览器会话 Cookie 将自然失效，线上用户需重新登录一次；首次切到 HTTPS 直连需在微信公众平台补齐两个 `request` 合法域名。
