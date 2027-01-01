# 2C1G 阿里云单机生产环境 Docker 镜像部署方案

- **状态**：已确认（对应 `ADR-0090`）
- **目标宿主机**：阿里云 ECS **2 vCPU / 1 GiB RAM**（Linux x86_64，建议 40 GiB+ ESSD 系统盘）
- **范围**：`apps/api`、`apps/web`、`packages/*`、**Podman**（单机无守护进程容器运行时）、PostgreSQL 18（单机容器）、阿里云 OSS（对象存储）、阿里云 ACR 个人版（镜像仓库）、Caddy 2（自动 HTTPS + SPA + 反代）
- **非目标**：多租户改造、API 多副本横向扩容、Kubernetes 编排、托管 RDS 迁移

---

## 1. 结论

在 **2C1G（1024 MiB 物理内存）** 单台阿里云 ECS 上以 Docker 镜像方式运行生产环境**完全可行，但必须遵守四条硬边界**，不可直接照搬常规开发/多机方案：

1. **先把“生产环境”升级为一等公民**：当前仓库代码存在三类阻塞项——`apps/api/src/env.ts` 仅允许 `development | test` 并拒绝 `yunpu_prod`；`packages/db/src/migrate.ts` 仅识别 `dev | test`；`apps/api/src/storage.ts:35` 硬编码了 `forcePathStyle: true`（阿里云 OSS 的 S3 兼容接口强制要求 virtual-hosted style，path-style 会报错 `SecondLevelDomainForbidden`）。
2. **对象存储外置到阿里云 OSS，不自建 `pgsty/silo`**：省下 ~80–100 MiB 常驻内存、消除本地盘被图片打满及丢失风险，且同地域 ECS 经内网 VPC 访问 OSS 零流量费。
3. **严禁在 2C1G 宿主机上 `docker build`**：`apps/web` 的 `pnpm install + tsc -b + vite build` 内存峰值在 1.5–2.5 GiB，在 1 GiB 宿主机上必 OOM。统一由 **GitHub Actions 构建并推送到阿里云 ACR 个人版（免费）**，ECS 仅内网拉取预构建镜像。
4. **宿主机 2 GiB Swap + 容器硬限内存 + 先停后迁发布流**：为 `postgres`、`api`、`web(caddy)` 分配明确内存上限，发布期接受 10–30 秒短停机窗口，先停 `api` 腾出 ~250 MiB 再运行 `migrate` 一次性容器，彻底杜绝部署期 OOM。

---

## 2. 现状盘点（基于仓库源码核实）

| 维度 | 现状 | 生产改造项 |
| --- | --- | --- |
| 应用镜像 | 无 `Dockerfile` 与 `.dockerignore` | 新增 `docker/api.Dockerfile`、`docker/web.Dockerfile`、`docker/Caddyfile`、`.dockerignore` |
| 编排 | `compose.yaml` 仅含开发/测试用 `postgres` 与 `pgsty/silo` | 新增 `compose.prod.yaml`（`postgres` + `api` + `web(caddy)` + `migrate` profile） |
| 环境校验 | `apps/api/src/env.ts` 枚举仅含 `development \| test`，显式拒绝 `yunpu_prod` | 放开 `production` 与 `yunpu_prod`，补充 HTTPS / 短信 / 微信生产断言 |
| 迁移入口 | `packages/db/src/migrate.ts` 的 `requestedEnv()` 仅认 `dev \| test` | 支持 `--env production`，容器注入 `MIGRATE_DATABASE_URL` |
| S3 存储适配 | `apps/api/src/storage.ts:35` 硬编码 `forcePathStyle: true` | 新增 `S3_FORCE_PATH_STYLE`（默认 `true`，生产阿里云 OSS 设为 `false`） |
| 连接池规模 | `packages/db/src/client.ts:14` 固定 `max: 10`，API 持有业务/认证双连接池（共 20 连接） | 支持 `DATABASE_POOL_MAX` / `AUTH_DATABASE_POOL_MAX`（2C1G 推荐 6 + 4 = 10，PG `max_connections=35`） |
| 运行时 | Node `>=26.13` 原生类型剥离，workspace 包 `exports` 指向 `src/*.ts` | API 镜像必须基于 `node:26-slim`，保留 `packages/*` 源码与 `scripts/ts-ext-register.mjs` |
| 限流 | 登录失败计数为进程内内存态 | API 固定 `replicas: 1` |

---

## 3. 目标架构（2C1G 单机 + 阿里云 OSS/ACR）

```text
GitHub Actions ──(docker buildx & push)──▶ 阿里云 ACR 个人版（免费）
                                                   │
                                      阿里云 VPC 内网高速 pull
                                                   ▼
                  ┌────────────────────── 阿里云 ECS (2C1G + 2G Swap) ──────────────────────┐
                  │                                                                         │
 公网 80/443 ────▶│  web 容器 (caddy:2-alpine, limit 64M)                                   │
                  │    • 自动 Let's Encrypt HTTPS（自动续期）                                │
                  │    • /       → SPA 静态产物                                             │
                  │    • /api/*  → reverse_proxy api:3001（自动透传 X-Forwarded-Proto）      │
                  │                        │ Docker 内部桥接网络                             │
                  │                        ▼                                                │
                  │  api 容器 (node:26-slim, limit 384M, replicas=1)                        │
                  │    • NODE_OPTIONS=--max-old-space-size=256                              │
                  │    • Hono + Better Auth + Drizzle（businessPool=6, authPool=4）         │
                  │          │                                          │                   │
                  │          ▼                                          │                   │
                  │  postgres 容器 (postgres:18-alpine, limit 300M)     │                   │
                  │    • shared_buffers=128MB, work_mem=4MB             │                   │
                  │    • 不暴露宿主机端口，数据挂命名卷                  │                   │
                  │          ▲                                          │                   │
                  │          │ (发布期先 stop api 后运行)               │                   │
                  │  migrate 一次性容器 (profile: tools, limit 256M)    │                   │
                  └──────────┼──────────────────────────────────────────┼───────────────────┘
                             │ 每日 cron pg_dump -Fc                    │ 阿里云同地域内网 Endpoint
                             ▼                                          ▼
                  ┌──────────────────────────────────────────────────────────┐
                  │ 阿里云 OSS（按量付费，私有读写）                          │
                  │   • 业务媒体前缀（头像、谱文图片等）                      │
                  │   • backups/postgres/（每日库备份，生命周期保留 30 天）   │
                  └──────────────────────────────────────────────────────────┘
```

关键取舍（详见 `ADR-0090`）：
- **同源部署**：Web 与 `/api` 共用同一域名，彻底避免跨域 Cookie 与 `SameSite=None` 兼容问题。
- **Caddy 2 替代 Nginx**：单容器同时负责自动 HTTPS（ACME HTTP-01/TLS-ALPN-01）、静态托管与 `/api` 反代，免维护 `certbot` 定时续期脚本，且默认透传 `X-Forwarded-Proto`、`X-Forwarded-For`。
- **阿里云 OSS 替代自建 `pgsty/silo`**：释放 ~80–100 MiB 内存与磁盘 I/O，天然具备高持久性与生命周期清理。
- **API 严格单副本**：登录失败限流计数为进程内状态，编排固定 `replicas: 1`。
- **Cloudflare 隧道容器化**：`cloudflared` 作为 `compose.prod.yaml` 的常驻服务（host 网络、`TUNNEL_TOKEN` 来自 `/opt/yunpu/cloudflared.env`），公网流量经隧道进入本机 Caddy `127.0.0.1:443`，不再手工 `podman run`（ADR-0232）。

---

## 4. 2C1G 内存预算与宿主机基线

### 4.1 内存预算表（总物理内存 1024 MiB + 2048 MiB Swap）

| 组件 | 常驻预期 | 容器 `mem_limit` | 关键调优参数 |
| --- | --- | --- | --- |
| Linux OS + systemd（Podman 无守护进程） | ~110–150 MiB | — | 相比 Dockerd 省 ~60–100 MiB；容器日志采用 `k8s-file` + `max-size: 10m` |
| `postgres:18-alpine` | ~120–220 MiB | `300m` | `shared_buffers=128MB`, `effective_cache_size=256MB`, `work_mem=4MB`, `maintenance_work_mem=32MB`, `max_connections=35` |
| `api`（`node:26-slim`） | ~160–260 MiB | `384m` | `NODE_OPTIONS=--max-old-space-size=256`，业务池 `6` + 认证池 `4` |
| `web`（`caddy:2-alpine`） | ~20–35 MiB | `64m` | 静态文件 gzip/zstd，请求体上限 `25MB` |
| **常态合计** | **~460–715 MiB** | **容器上限 748 MiB** | 预留 ~280–300 MiB 给 OS Page Cache 与突发请求 |
| `migrate`（发布期一次性） | ~120–180 MiB | `256m` | **仅在 `stop api` 后运行**，与 `api` 不重叠占用内存 |

### 4.2 宿主机初始化清单（一次性）

1. **开启 2 GiB Swap 与温和换出策略**（防止突发大谱系加载直接触发 OOM Killer）：
   ```bash
   sudo fallocate -l 2G /swapfile
   sudo chmod 600 /swapfile
   sudo mkswap /swapfile
   sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   sudo sysctl -w vm.swappiness=10
   echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-yunpu-swap.conf
   ```
   > 阿里云镜像的 `/etc/sysctl.conf` 自带 `vm.swappiness = 0`，而 systemd-sysctl 在全部 `/etc/sysctl.d/*.conf` 之后才读取 `/etc/sysctl.conf`，会静默覆盖 `99-yunpu-swap.conf`。必须同时把 `/etc/sysctl.conf` 的该项改为 `10`（或直接运行下方 `install-host-boot.sh`）。
2. **一键安装宿主机基线**（开机有序自启 + swappiness 持久化 + 每日备份 cron，幂等）：
   ```bash
   sudo /root/yunpu/scripts/prod/install-host-boot.sh
   ```
   - 安装并启用 `yunpu-prod.service`：开机执行 `scripts/prod/start-stack.sh`，按 `postgres → api（等 /api/ready）→ web（Caddy 本地 200）→ cloudflared → 冒烟` 有序拉起；`ExecStop` 逆序停止（ADR-0232）。
   - 容器策略保持 `restart: unless-stopped`：运行期崩溃由 conmon 自愈；`podman-restart.service` 只匹配 `restart-policy=always`，不会也不能拉起本栈容器（无需依赖它）。
   - 安装 `/etc/cron.d/yunpu-backup`：每日 03:30 执行 `backup-postgres.sh daily`。
   - 若以 **rootless Podman** 运行并监听 80/443，放开非特权端口起点：
     ```bash
     sudo sysctl -w net.ipv4.ip_unprivileged_port_start=80
     echo 'net.ipv4.ip_unprivileged_port_start=80' | sudo tee /etc/sysctl.d/99-yunpu-podman.conf
     ```
   - 登录阿里云 ACR 个人版（使用同地域 VPC 内网地址）：
     ```bash
     podman login registry-vpc.<region>.aliyuncs.com
     ```
   - 所有镜像名均采用全限定名称（如 `docker.io/library/postgres:18-alpine`，可通过 `POSTGRES_IMAGE` 覆盖为 ACR 镜像），避免 Podman `short-name-mode=enforcing` 报错；`compose.prod.yaml` 已为各服务统一配置 `k8s-file` `max-size: 10m` 日志限额。
3. **阿里云安全组**：仅放行入方向 `22`（建议限制个人出口 IP）、`80`（ACME 验证 + HTTP→HTTPS 跳转）、`443`（HTTPS）；**严禁放行 `5432`、`3001`**。
4. **域名与备案前提**：若 ECS 位于中国大陆地域，域名须已完成阿里云 ICP 备案并添加 `A` 记录指向 ECS 公网 IP，否则 80/443 会被拦截且 Let's Encrypt 无法签发证书。

---

## 5. 镜像与反代设计

### 5.1 API 镜像（`docker/api.Dockerfile`）

- 基础镜像固定 `node:26-slim`（跟随 `package.json` 的 `>=26.13.0`），`pnpm@12.18.0` 与 `packageManager` 对齐。
- workspace 包（`@yunpu/shared`、`@yunpu/db`、`@yunpu/genealogy-core`）的 `exports` 直接指向 `src/*.ts`，镜像内须保留源码与 `scripts/ts-ext-register.mjs`。
- 推荐在运行时 stage 内直接 `pnpm install --prod --frozen-lockfile`（避免跨 stage 拷贝 pnpm 虚拟 store 符号链接断裂）；或验证 `pnpm deploy --filter @yunpu/api --prod` 后再切换。
- 非 root 用户（`USER node`）运行，默认 `HOST=0.0.0.0`、`PORT=3001`、`TZ=Asia/Shanghai`。
- 健康检查调用 `/api/health`；`SIGTERM` 优雅关闭已在 `apps/api/src/index.ts` 实现。

### 5.2 Web + Caddy 镜像（`docker/web.Dockerfile` + `docker/Caddyfile`）

- **Builder stage（在 GitHub Actions 中运行）**：完整安装依赖，执行 `pnpm --filter @yunpu/web run build`，产出 `apps/web/dist`。
- **Runtime stage**：基于 `caddy:2-alpine`，仅拷贝 `/srv` 下的 `dist` 与 `/etc/caddy/Caddyfile`。

参考 `docker/Caddyfile`：

```caddyfile
{$PUBLIC_DOMAIN} {
  encode zstd gzip

  request_body {
    max_size 25MB
  }

  handle /api/* {
    reverse_proxy api:3001 {
      header_up Host {host}
      header_up X-Real-IP {remote_host}
    }
  }

  handle {
    root * /srv
    try_files {path} /index.html
    file_server
  }
}
```

> 说明：Caddy 的 `reverse_proxy` 默认会自动设置 `X-Forwarded-For` 与 `X-Forwarded-Proto: https`，可直接满足 Better Auth `__Secure-` Cookie 与 `TRUST_PROXY=true` 限流要求；证书持久化挂在 `caddy_data:/data` 命名卷，重建容器不会重复申请触发 Let's Encrypt 频控。Cloudflare 边缘终止 TLS 后，明文 HTTP 访问会以 `X-Forwarded-Proto: http` 进入隧道，`docker/Caddyfile` 的 `@plain_http` 规则将其 308 跳转至 `https://`，避免浏览器拒收 `Secure` 会话 Cookie（表现为登录后提示「登录状态已失效或浏览器未保存会话 Cookie」）。建议同时在 Cloudflare 控制台开启该域名的「Always Use HTTPS」作为双保险（需在控制台操作，无法由仓库自动配置）。

### 5.3 `.dockerignore`

必须排除：`node_modules`、`**/dist`、`.git`、`.env*`、`.local`、`.worktrees`、`.scratch`、`coverage`、`docs/research`、`*.log`，避免本地密钥进入构建上下文。

---

## 6. 生产环境代码改造清单（P0 前置阻塞项）

### 6.1 `apps/api/src/env.ts`

1. `YUNPU_ENV` 枚举新增 `"production"`；`pairedDatabaseName` 增加 `production: "yunpu_prod"`。
2. 移除 `databaseUrlAllowed()` 中对 `target.name === "yunpu_prod"` 的硬拒绝，保留 `genealogy_app` / `auth_runtime` 用户与库名强配对校验。
3. 新增 `S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).optional()`（默认 `"true"` 兼容本地 `pgsty/silo`，生产配 `"false"` 适配阿里云 OSS）。
4. 新增可选连接池上限：`DATABASE_POOL_MAX`（默认 10，2C1G 生产建议 6）、`AUTH_DATABASE_POOL_MAX`（默认 10，2C1G 生产建议 4）。
5. 生产强校验（`YUNPU_ENV === "production"` 时强制拒绝启动）：
   - `BETTER_AUTH_URL`、`PUBLIC_WEB_URL` 必须以 `https://` 开头；
   - `TRUST_PROXY` 必须为 `"true"`（或未设置时默认 `"true"`）；
   - `SMS_PROVIDER` 不得为 `"console"`；
   - `WECHAT_PROVIDER` 必须显式设置为 `"miniprogram"` 或 `"open_platform"`，不得为 `"dev"` 或留空（禁止生产环境隐式回退 `dev`）；
   - `WECHAT_PROVIDER=miniprogram` 时缺少 `WECHAT_MP_APP_ID` 或 `WECHAT_MP_APP_SECRET` 拒绝启动；
   - `WECHAT_PROVIDER=open_platform` 时缺少 `WECHAT_APP_ID` 或 `WECHAT_APP_SECRET` 拒绝启动。

### 6.2 `apps/api/src/storage.ts`（阿里云 OSS 关键适配）

- 将硬编码的 `forcePathStyle: true` 改为读取配置项 `config.forcePathStyle`（由 `env.S3_FORCE_PATH_STYLE !== "false"` 传入）。
- 阿里云 OSS 配置要点：
  - `S3_ENDPOINT`：同地域内网地址 `https://oss-<region>-internal.aliyuncs.com`（例如 `https://oss-cn-hangzhou-internal.aliyuncs.com`），免费且延迟 < 2 ms；
  - `S3_REGION`：对应 OSS Region（如 `oss-cn-hangzhou`）；
  - `S3_FORCE_PATH_STYLE=false`；
  - 预先在阿里云控制台建好**私有读写** Bucket，RAM 子账号授予该 Bucket 的对象读写 + `oss:GetBucketInfo`（满足启动期 `HeadBucketCommand` 校验，不依赖 `CreateBucketCommand`）。

### 6.3 `packages/db/src/migrate.ts` 与 `packages/db/src/client.ts`

- `migrate.ts`：`requestedEnv()` 接受 `"production"`（`--env production`），生产环境直接读取容器注入的 `MIGRATE_DATABASE_URL`，无需 `.env.production` 文件。
- `client.ts`：`createDb(connectionString, options?: { max?: number })` 允许传入池大小，保留现有 `PG_OPTIONS` 三项超时。

### 6.4 生产数据库角色初始化（严禁复用开发版 `01-role.sql`）

`docker/postgres/init/01-role.sql` 硬编码了 `example` 密码，生产必须使用独立参数化脚本（`docker/postgres/init-prod/01-role.sh`），从容器首次初始化环境变量读取 `GENEALOGY_APP_PASSWORD`、`AUTH_RUNTIME_PASSWORD` 分别创建角色：

| 角色 | 用途 | 权限属性 |
| --- | --- | --- |
| `genealogy_app` | API 业务连接池（受 RLS 约束） | `LOGIN NOSUPERUSER NOBYPASSRLS` |
| `auth_runtime` | Better Auth 独立连接池 | `LOGIN NOSUPERUSER NOBYPASSRLS` |
| `rls_definer` | `SECURITY DEFINER` 函数 owner | `NOLOGIN BYPASSRLS` |
| `postgres`（或独立迁移账号） | 仅 `migrate` job 与 `pg_dump` 持有 | DDL 权限，不注入 `api` 容器 |

---

## 7. 生产编排（`compose.prod.yaml`）与 CI 镜像交付

### 7.1 `compose.prod.yaml` 服务清单

| 服务 | 镜像 | 端口 | 内存上限 | 说明 |
| --- | --- | --- | --- | --- |
| `postgres` | `postgres:18-alpine` | 不暴露宿主机 | `300m` | 挂载 `postgres_data` 与参数化初始化脚本，附低内存启动参数 |
| `migrate` | `${ACR_REGISTRY}/yunpu-api:${IMAGE_TAG}` | 无 | `256m` | `profiles: ["tools"]`，仅发布脚本显式 `docker compose run --rm migrate` |
| `api` | `${ACR_REGISTRY}/yunpu-api:${IMAGE_TAG}` | 内部 `3001` | `384m` | `replicas: 1`，`NODE_OPTIONS=--max-old-space-size=256`，`env_file: /opt/yunpu/api.env` |
| `web` | `${ACR_REGISTRY}/yunpu-web:${IMAGE_TAG}` | `80:80`, `443:443` | `64m` | `caddy:2-alpine` + SPA 产物，挂载 `caddy_data` 与 `caddy_config` 命名卷 |
| `cloudflared` | `docker.io/cloudflare/cloudflared@sha256:cfe9861…`（digest 钉死） | host 网络（不暴露端口） | `64m` | Cloudflare Tunnel 入站；`network_mode: host` 指向本机 `127.0.0.1:443`，`TUNNEL_TOKEN` 来自 `/opt/yunpu/cloudflared.env`（chmod 600） |

> 所有密钥文件存放于宿主机 `/opt/yunpu/`（权限 `chmod 600`），不进 Git、不进镜像；`MIGRATE_DATABASE_URL` 仅放在 `/opt/yunpu/migrate.env` 中，绝不注入 `api` 容器；`TUNNEL_TOKEN` 仅放在 `/opt/yunpu/cloudflared.env`，不得写进 compose 或容器命令行（CI 守卫校验）。

### 7.3 宿主机重启自启与冒烟（ADR-0232）

- 四个常驻服务均为 `restart: unless-stopped`：运行期崩溃由 conmon 自动重启，**开机自启由 systemd 单元 `yunpu-prod.service` 独占负责**（`scripts/prod/yunpu-prod.service`，由 `install-host-boot.sh` 安装并 `enable`）。
- 开机启动顺序（`scripts/prod/start-stack.sh`，与 `deploy.sh` 共用 `/opt/yunpu/deploy.lock` 互斥）：`postgres`（等 `pg_isready`）→ `api`（等 `/api/ready`）→ `web`（Caddy 本地 200）→ `cloudflared` → `scripts/prod/smoke.sh` 冒烟（本地 `https://127.0.0.1` 与公网 `https://<domain>` 的 `/api/health`、`/api/ready`、`/` 均须 200；公网端点最多等待 90 秒）。任一环节失败脚本非零退出，单元进入 failed 状态，`systemctl --failed` 与 `journalctl -u yunpu-prod` 可查。
- 手动验收/运维命令：
  ```bash
  systemctl start yunpu-prod.service      # 幂等：已运行的容器直接跳过，缺失的容器按序拉起
  systemctl stop yunpu-prod.service       # 逆序停止 cloudflared -> web -> api -> postgres
  /root/yunpu/scripts/prod/smoke.sh       # 独立冒烟（本地 + 公网）
  journalctl -u yunpu-prod.service -b     # 本次开机启动日志
  ```
- 部署锁约定：`deploy.sh` 与 `start-stack.sh` 必须以 `flock --close`（`-o`）重新执行自身来持锁，禁止在脚本 shell 里 `exec 9>deploy.lock` 持锁——否则 `podman` 派生的 conmon 会继承该锁 fd，常驻容器（如 `cloudflared`）不重启就永不释放锁，后续所有发布都会报 `ERROR: another deploy is already running (lock: /opt/yunpu/deploy.lock)`。排查：`fuser -v /opt/yunpu/deploy.lock`（或 `lsof`）查看持锁进程；释放：重启持锁容器（`podman restart <容器名>`）或重启宿主机。

### 7.2 GitHub Actions → 阿里云 ACR 个人版

- 触发时机：合并到 `main` 或打发布标签 `v*`（手动 `workflow_dispatch` 兜底）。
- 门禁：通过 `tokens:check`、`core:cjs:check`、`contract:check`、`test:all` 后才构建推送。
- Tag 策略：使用不可变版本标签（如 `sha-<short>` / `v1.2.3`），发布时通过 `.env.deploy` 中的 `IMAGE_TAG` 精确指定，不依赖 `latest`。
- ECS 拉取：使用阿里云 ACR 个人版**同地域 VPC 内网地址**（`registry-vpc.<region>.aliyuncs.com/<ns>/yunpu-{api,web}`），免公网带宽消耗且数秒完成拉取。

---

## 8. 发布、首次切换与回滚流程

### 8.1 常规发布流程（10–30 秒短停机窗口，防 2C1G OOM）

已固化为仓库脚本 `scripts/prod/deploy.sh <IMAGE_TAG>`（默认 `CONTAINER_CLI=podman`，自动兼容 `podman compose` / `podman-compose`）及 `scripts/prod/backup-postgres.sh`：

1. **发布前备份**：在 `postgres` 容器内执行 `pg_dump -Fc` 并上传至 OSS `backups/postgres/pre-deploy-<timestamp>.dump`。
2. **拉取新镜像**：`IMAGE_TAG=<tag> docker compose -f compose.prod.yaml pull api web`。
3. **停旧 API 释放内存**：`docker compose -f compose.prod.yaml stop api`（立即释放 ~200–260 MiB）。
4. **执行数据库迁移**：`IMAGE_TAG=<tag> docker compose -f compose.prod.yaml --profile tools run --rm migrate`，确认退出码为 0。
5. **启动新 API 并等待就绪**：`IMAGE_TAG=<tag> docker compose -f compose.prod.yaml up -d api`，轮询容器内 `http://127.0.0.1:3001/api/ready` 返回 `200`。
6. **更新 Web（Caddy + SPA）**：`IMAGE_TAG=<tag> docker compose -f compose.prod.yaml up -d web`。
7. **冒烟验证**：校验 `https://<domain>/api/health`、`https://<domain>/api/ready`、登录/刷新保持会话、谱系加载、> 1 MB 图片上传。
8. **清理旧悬空镜像**：保留最近 2 个版本 tag 供快速回滚，清理更早镜像防磁盘占满。

### 8.2 首次切换（若当前开发库有存量正式数据）

若原线上运行在 `YUNPU_ENV=development`（`yunpu_dev`）且需要保留数据：
1. 停止旧开发进程写入，从旧库导出 `pg_dump -Fc` 与旧对象存储同步至阿里云 OSS；
2. 启动新 `postgres` 容器初始化 `yunpu_prod` 与 4 个角色；
3. 使用 `pg_restore --no-owner --role=postgres` 导入数据后跑一次 `migrate` 验证 `schema_migrations`；
4. 切换域名 DNS 到新 2C1G ECS 公网 IP，等待 Caddy 自动签发证书后验收。

### 8.3 回滚流程

- **代码回滚**：将 `IMAGE_TAG` 改回上一个保留版本，执行 `stop api → up -d api web`（仓库迁移以增量前向兼容为主，无需回退库结构）。
- **数据回滚**：仅在发生破坏性数据事故时，停止 `api` 并使用发布前上传到 OSS 的 `pre-deploy-*.dump` 恢复；**严禁在回滚时删除 `postgres_data` 命名卷**。

---

## 9. 运维与监控（适配 2C1G）

| 事项 | 落地方式 |
| --- | --- |
| 每日数据库备份 | 宿主机 `/etc/cron.d/yunpu-backup`（由 `install-host-boot.sh` 安装）每日 03:30 执行 `scripts/prod/backup-postgres.sh daily`，`pg_dump -Fc` 后经 API 的 S3 客户端上传至 OSS `backups/postgres/`，本地保留 7 天；OSS 配置生命周期规则保留 30 天自动过期 |
| 媒体 GC | 宿主机 `cron` 每周低峰期执行 `docker compose -f compose.prod.yaml --profile tools run --rm --entrypoint ... api` 跑 `gc:media`（限制内存 `256m`） |
| 内存与磁盘告警 | 阿里云云监控配置免费基础告警：内存使用率 > 85%、Swap 使用率 > 50%、系统盘使用率 > 80% 推送短信/钉钉/微信 |
| 日志 | `apps/api` 已输出单行 JSON，配合 Docker `10m × 3` 轮转，排查用 `docker compose logs --tail=200 api` |
| 时区 | 所有容器显式 `TZ=Asia/Shanghai`，保证 1949 截止规则与日期展示一致 |
| 扩容阈值 | 当常驻内存持续 > 80%、日活并发上升或出现 Swap 频繁换页时，直接在线升级 ECS 至 **2C2G / 2C4G**（同编排无缝放大 `mem_limit` 与 `shared_buffers`，零架构重写） |

---

## 10. 分阶段实施路线

### P0（阻塞首版上线）
1. 改造 `apps/api/src/env.ts`（支持 `production` / `yunpu_prod`、生产断言、`S3_FORCE_PATH_STYLE`、连接池上限）并补单测与 `.env.example`。
2. 改造 `apps/api/src/storage.ts`（支持 `forcePathStyle` 可配）与 `packages/db/src/client.ts`（连接池上限可配）、`packages/db/src/migrate.ts`（支持 `--env production`）。
3. 新增 `docker/api.Dockerfile`、`docker/web.Dockerfile`、`docker/Caddyfile`、`.dockerignore`、`docker/postgres/init-prod/01-role.sh`、`compose.prod.yaml`。
4. 本地用模拟生产配置完整跑通：构建 → 迁移 → 启动 → `/api/health` & `/api/ready` → 登录 → 上传。

### P1（自动化交付与运维闭环 — 已落盘）
5. `.github/workflows/release-prod-images.yml`：门禁校验 → 构建多阶段 OCI 镜像 → 推送阿里云 ACR 个人版（触发方式：打 `v*` tag 或手动 `workflow_dispatch`）。
6. `scripts/prod/deploy.sh`（Podman 原生防 OOM 发布脚本）与 `scripts/prod/backup-postgres.sh`（每日 / 发布前 `pg_dump -Fc` + `ossutil` 上传）。
7. 完成阿里云 OSS 私有桶、RAM 最小权限策略、ACR 命名空间与云监控告警配置。

### P2（后续按需演进）
8. ECS 升配 2C2G/2C4G 时调大 `shared_buffers` 与 `max-old-space-size`。
9. 限流计数迁入数据库/Redis，解锁 API 多副本。
10. 媒体静态访问按需接入阿里云 OSS + CDN 签名 URL。

---

## 11. 验收标准

- `YUNPU_ENV=production` + `yunpu_prod` 正常启动；混用 `yunpu_dev`、非 `https://` URL、`SMS_PROVIDER=console`、`WECHAT_PROVIDER=dev`、`WECHAT_PROVIDER` 留空或缺少对应微信凭据均拒绝启动并明确报错字段。
- `S3_FORCE_PATH_STYLE=false` 下对接阿里云 OSS 内网 Endpoint，`/api/ready` 返回 `200`，> 1 MB 头像/谱文图片上传与防嗅探下载均正常。
- 通过 `https://<domain>` 访问时 Caddy 自动签发证书，登录 `__Secure-` Cookie 正常保存，刷新不掉登录态。
- 2C1G 宿主机上完成一次完整 `deploy.sh`（备份 → 停 API → 迁移 → 起 API → 更新 Web），全程无 OOM，`migrate` 重复执行 0 行变更。
- 切回上一版本 `IMAGE_TAG` 回滚后应用读写正常。
- 生产 ECS 真实 `reboot` 后无需人工介入：`systemctl is-active yunpu-prod.service` 为 `active`，`cloudflared`、`yunpu_postgres_1`、`yunpu_api_1`、`yunpu_web_1` 全部为运行态，`smoke.sh` 本地与公网端点全部 200，`sysctl -n vm.swappiness` 为 `10`，`/etc/cron.d/yunpu-backup` 存在（ADR-0232）。

## 域名切换与迁移核对清单（ADR-0095）

生产环境规范域名为 **`https://yunpu.t-plus.com.cn`**（同源部署），开发环境外网域名为 **`https://yunpu-dev.t-plus.com.cn`**。如需在 ECS 上修正或切换生产域名，执行：

```bash
# 1. 先在 DNS 控制台将 yunpu.t-plus.com.cn 的 A 记录指向生产 ECS 公网 IP
# 2. 登录生产 ECS，在仓库目录执行一键切换（自动备份 env、更新配置、重建 api/web、重签 Caddy 证书并跑冒烟）
bash scripts/prod/switch-domain.sh yunpu.t-plus.com.cn
```

零停机外部核对顺序：
1. **DNS 与隧道**：`yunpu.t-plus.com.cn` → 生产隧道（指向 `https://127.0.0.1:443`，开启 `noTLSVerify`；`docker/Caddyfile` 已配置 `tls internal` + `default_sni` 并通过 `compose.prod.yaml` 只读挂载）；`yunpu-dev.t-plus.com.cn` → 开发隧道（指向本地 Vite `127.0.0.1:3000`）。
2. **ECS 切换**：运行 `scripts/prod/switch-domain.sh yunpu.t-plus.com.cn`，确认 `/api/health` 与 `/api/ready` 返回 `200`。
3. **微信公众平台**：在「开发管理 → 开发设置 → 服务器域名 → `request` 合法域名」添加 `https://yunpu.t-plus.com.cn`；开发版恢复独立环境后再补充 `https://yunpu-dev.t-plus.com.cn`（ADR-0096）。
4. **小程序发版与旧域名下线**：上传并发布新版小程序；待正式版全量过审生效后，再删除历史遗留的 `yunpu-api.t-plus.com.cn` DNS 记录与隧道映射。
