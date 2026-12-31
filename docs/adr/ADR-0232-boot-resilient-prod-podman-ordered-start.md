# ADR-0232: 生产 Podman 重启自愈改为有序启动单元并收编 cloudflared

- **状态**: 已采纳（修正 ADR-0090 §4 的重启自恢复断言）
- **日期**: 2026-12-31

## 背景

2026-12-31 18:48 生产 ECS（2C1G，Podman 4.9.3）重启后 4 个容器（`cloudflared`、`yunpu_postgres_1`、`yunpu_api_1`、`yunpu_web_1`）全部停留在 `Created` 态，线上整体不可用。

1. **`podman-restart.service` 不匹配 `unless-stopped`**：其 ExecStart 为 `podman start --all --filter restart-policy=always`，Podman 4.9 只拉起策略为 `always` 的容器；而 4 个容器全部是 `unless-stopped`（`compose.prod.yaml` 三个服务 + 手工 `podman run` 创建的 cloudflared），实测 filter 匹配数为 0，服务 exit 0 却未启动任何容器。ADR-0090 §4「启用 `podman-restart.service` 保证重启自恢复」因此不成立。
2. **`cloudflared` 游离于编排之外**：2026-12-15 在宿主机手工 `podman run` 创建——镜像 `:latest` 未钉版本、`TUNNEL_TOKEN` 直接写在容器命令行、日志走 journald 无限额，创建方式不在仓库与文档中，却持有 `network_mode: host`。
3. **两处基线漂移**：每日 03:30 备份 cron 从未实际安装（`/opt/yunpu/backups` 只有 pre-deploy dump）；`vm.swappiness` 实际为 0，因为阿里云镜像的 `/etc/sysctl.conf` 含 `vm.swappiness = 0`，而 systemd-sysctl 在全部 `/etc/sysctl.d/*.conf` 之后才读 `/etc/sysctl.conf`，静默覆盖了 `99-yunpu-swap.conf`。

## 决策

1. **运行期自愈与开机自启分离，容器保持 `restart: unless-stopped`**：
   - 运行期容器崩溃由 conmon 按 `unless-stopped` 自愈；
   - 开机自启由新增 systemd oneshot 单元 `yunpu-prod.service` 独占负责：`ExecStart` 调用 `scripts/prod/start-stack.sh`，按 `postgres → api（等 /api/ready）→ web（Caddy 本地 200）→ cloudflared → 冒烟` 有序启动；`ExecStop` 调用 `scripts/prod/stop-stack.sh` 逆序停止；
   - 所有容器均为 `unless-stopped`，`podman-restart.service` 不会匹配，因此不存在与启动单元并发抢启动的问题。
2. **`cloudflared` 收编进 `compose.prod.yaml`**：作为第四个常驻服务（`network_mode: host`、`mem_limit: 64m`、`k8s-file` 日志限额、镜像按 digest 钉死），`TUNNEL_TOKEN` 从 `/opt/yunpu/cloudflared.env`（chmod 600）注入，不再出现在容器命令行；`deploy.sh` 只重建 api/web，不影响隧道容器。
3. **冒烟内建**：`scripts/prod/smoke.sh` 校验本地 Caddy（`/api/health`、`/api/ready`、`/`）与公网隧道路径；`start-stack.sh` 启动完成后对公网端点最多等待 90s 并冒烟，失败则非零退出、`systemctl --failed` 可见。
4. **宿主机基线收敛到幂等脚本** `scripts/prod/install-host-boot.sh`：安装并启用 `yunpu-prod.service`；同时改写 `/etc/sysctl.conf` 与 `/etc/sysctl.d/99-yunpu-swap.conf` 持久化 `vm.swappiness=10`；写入 `/etc/cron.d/yunpu-backup`（每日 03:30 `backup-postgres.sh daily`）。
5. **部署流不变**：`deploy.sh` 仍按「备份 → 拉镜像 → 停旧 api/web → migrate → 起 api（等 ready）→ 起 web」执行，与新启动脚本共用 `/opt/yunpu/deploy.lock` 互斥。

## 备选方案

- **全部改 `restart: always` 继续用 `podman-restart.service`**：改动更小，但开机时 4 个容器并发拉起、无顺序无健康门禁——api 可能抢在 PostgreSQL 前启动而崩溃重试，cloudflared 先于 Caddy 就绪会产生短暂 502，启动失败也没有单元级可见性。
- **改用 Quadlet 重写编排**：Podman 4.9 的 quadlet 仍是预览特性，且与 `deploy.sh` 的 podman-compose 形成两套编排真相源，迁移成本与风险不可接受。

## 后果

- ECS 重启后整条生产链路无需人工介入即可恢复；验收标准为重启后 2–5 分钟内公网 `/api/health`、`/api/ready`、`/` 返回 200 且 4 个容器均为运行态。
- 新增一条与 compose `depends_on` 重叠的启动顺序定义（compose 的 `depends_on` 在 `podman start --all` 场景下本就不生效），真相源为 `scripts/prod/start-stack.sh`。
- `cloudflared` 生命周期纳入 compose 与代码评审；代价是切换时需重建一次隧道容器（秒级连接抖动）。
- 本次只做启动期冒烟，不做主动外网可用性监控告警。
