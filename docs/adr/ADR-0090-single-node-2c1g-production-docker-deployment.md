---
status: accepted
---

# ADR-0090: 阿里云 2C1G 单机生产环境 Docker 部署拓扑与内存边界

2026-12-14，围绕阿里云 **2 vCPU / 1 GiB RAM** 单台 ECS 生产部署，决定采用「**单机 PG 18 低内存容器 + 阿里云 OSS 外置对象存储 + Caddy 2 自动 HTTPS 反代 + GitHub Actions 推阿里云 ACR 个人版 + 短停机先停后迁发布流**」拓扑（详细落地清单见 `docs/production-docker-deployment.md`）。

## Context

1. **2C1G 内存红线极紧**：1024 MiB 物理内存扣除 Linux OS、Docker 守护进程与云监控（~180–200 MiB）后仅剩 ~800 MiB；原部署草案拟在单机同时运行 `postgres:18`、`pgsty/silo`、`node:26` API、`nginx` 以及发布期 `migrate` 一次性容器，叠加谱系整图加载与图片上传峰值极易触发 OOM Killer。
2. **宿主机无法承担镜像构建**：`apps/web` 的 `pnpm install + tsc -b + vite build` 内存峰值达 1.5–2.5 GiB，在 2C1G 上直接 `docker build` 会导致卡死或构建失败；同时国内 ECS 直连 `ghcr.io` 拉取不稳定。
3. **代码层尚未就绪生产环境**：
   - `apps/api/src/env.ts` 仅允许 `development | test` 并硬拒绝 `yunpu_prod`；
   - `packages/db/src/migrate.ts` 仅识别 `development | test`；
   - `apps/api/src/storage.ts:35` 硬编码了 `forcePathStyle: true`，而阿里云 OSS 的 S3 兼容接口强制要求 virtual-hosted style（path-style 会被拒绝）；
   - `packages/db/src/client.ts:14` 固定单池 `max: 10`，API 持有业务/认证双池（20 连接），需为 2C1G PG 低连接数上限留出余量。
4. **单机 HTTPS 诉求**：Better Auth 生产会话 Cookie 使用 `__Secure-` 前缀，必须端到端 HTTPS 且反代正确透传 `X-Forwarded-Proto`。

## Decision

### 1. 存储拆分：PG 18 单机容器化 + 对象存储外置阿里云 OSS
- **PostgreSQL 18** 保留在 2C1G 容器内（`postgres:18-alpine`，`mem_limit: 300m`，`shared_buffers=128MB`、`work_mem=4MB`、`max_connections=35`），避免额外采购高价托管 RDS，并保持与开发/测试一致的 PG 18 语义。
- **对象存储**放弃自建 `pgsty/silo`，直接接入**阿里云 OSS（同地域内网 VPC Endpoint、按量付费、私有读写）**，节省 ~80–100 MiB 常驻内存、避免系统盘被媒体占满，并复用 OSS 承载每日 `pg_dump -Fc` 数据库备份（生命周期保留 30 天）。
- 代码层在 P0 新增 `S3_FORCE_PATH_STYLE`（默认 `true` 兼容本地 `silo`，生产配 `false` 适配阿里云 OSS）以及可选的数据库连接池上限配置（2C1G 推荐业务池 `6` + 认证池 `4`）。

### 2. 零宿主机构建：GitHub Actions → 阿里云 ACR 个人版
- 严禁在 2C1G ECS 上执行 `docker build`。
- 由 GitHub Actions 在通过 `tokens:check`、`core:cjs:check`、`contract:check`、`test:all` 门禁后，构建 `api` 与 `web` 版本化镜像（不可变 tag，不依赖 `latest`）并推送至**阿里云 ACR 个人版（免费）**；ECS 通过同地域 VPC 内网地址高速拉取。

### 3. 反代与 TLS：采用 `caddy:2-alpine` 替代 `nginx:alpine`
- 单容器 `caddy:2-alpine`（`mem_limit: 64m`）同时负责：Let's Encrypt 自动签发与续期 HTTPS、SPA 静态资源托管（`try_files {path} /index.html`）、`/api/*` 反向代理（自动透传 `X-Forwarded-Proto` 与 `X-Forwarded-For`）以及 `25MB` 请求体上限。
- 证书目录挂入 `caddy_data` 命名卷，避免容器重建触发 ACME 频控。

### 4. 防 OOM 内存契约与短停机发布流
- 宿主机采用 **Podman**（无常驻守护进程，相比 Dockerd 额外节省 ~60–100 MiB 内存），**开机有序自启由 `yunpu-prod.service`（`scripts/prod/start-stack.sh`）接管（见 ADR-0232；`podman-restart.service` 只匹配 `restart-policy=always`，无法拉起 `unless-stopped` 容器）**、强制配置 **2 GiB Swap**（`vm.swappiness=10`，须同时改写 `/etc/sysctl.conf`，否则被阿里云镜像默认值覆盖）、全限定镜像名与 `k8s-file` `10m` 日志限额（rootless 模式需放开 `net.ipv4.ip_unprivileged_port_start=80`）。
- 容器显式限额：`postgres 300m`、`api 384m`（`NODE_OPTIONS=--max-old-space-size=256`，`replicas: 1`）、`web 64m`。
- 接受 **10–30 秒短停机窗口**：发布脚本按「`pg_dump` 备到 OSS → `pull` 新镜像 → `stop api` 释放 ~250 MiB → `run --rm migrate` → `up -d api` 等待 `/api/ready` → `up -d web`」串行执行，禁止新旧 `api` 或 `api + migrate` 并发重叠。

## Consequences

### Positive
- 在极低月度云成本（2C1G ECS + 按量 OSS + 免费 ACR 个人版 + 免费 Let's Encrypt）下获得可观测、可回滚、自动 HTTPS 的完整生产闭环。
- 彻底消除 2C1G 上最常见的三类故障源：本地 `docker build` 卡死、部署期 `migrate` 与 `api` 叠加 OOM、自建对象存储挤占内存与系统盘。
- 未来流量增长时只需原地升配 ECS（2C2G / 2C4G）并放宽 `mem_limit` 与 `shared_buffers`，编排与交付链路零重写。

### Trade-offs & Constraints
- 每次发版存在约 10–30 秒 API 不可用窗口（对当前低频家谱协作场景完全可接受）。
- API 受限于进程内登录限流状态，维持单副本（`replicas: 1`）；后续若需横向扩容需独立将限流计数迁入数据库/Redis。
- 若 ECS 位于中国大陆地域，需在启用 Caddy 自动 HTTPS 前完成域名 ICP 备案。
