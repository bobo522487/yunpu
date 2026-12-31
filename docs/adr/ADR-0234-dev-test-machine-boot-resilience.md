# ADR-0234: 桌面开发/测试机重启自愈改为用户级有序启动单元

- **状态**: 已采纳
- **日期**: 2026-12-31

## 背景

2026-12-31 23:14 桌面开发机 `bobo-ubuntu-26.04-desktop`（`10.10.10.45`，rootless Podman 5.7.0，`Linger=yes`）重启后，开发与测试环境全部消失：

1. `yunpu-dev_*`（postgres :5432 + silo :9000）与 `yunpu-test_*`（postgres :5433 + silo :9010）容器由 `scripts/env.sh` 通过 podman-compose 创建，编排未声明 `restart` 策略（即 `no`），重启后全部停住。
2. 开发应用由手工 `pnpm run dev`（`scripts/dev.mjs` → API :3001 + Vite :3000，读取仓库根 `.env`，含 `TRUST_PROXY=true`、`PUBLIC_WEB_URL`/`CORS_ORIGINS`/`BETTER_AUTH_URL=https://yunpu-dev.t-plus.com.cn`）启动，没有常驻托管，重启即丢。
3. dev 隧道容器 `cloudflared`（rootless podman，host 网络，`restart: unless-stopped`）在重启时退出且无人拉起：用户级 `podman-restart.service` 处于 disabled，且与生产相同（ADR-0232），该服务只匹配 `restart-policy=always`，即使启用也不会拉起 `unless-stopped` 容器。
4. 结果：`http://10.10.10.45:3000` 与 `https://yunpu-dev.t-plus.com.cn`（Cloudflare 530）不可用，测试库/对象存储同样不可用。

与 ADR-0232 同根因：运行期策略与开机自启职责混淆，开机自启没有明确所有者。

## 决策

1. **用户级 systemd 单元 `yunpu-dev-stack.service` 独占开机启动**（rootless Podman 归属用户管理器；桌面机 `bobo` 已开启 linger，开机无需登录即可拉起用户单元）：
   - `ExecStart=scripts/dev/start-stack.sh`，按依赖与就绪顺序执行：
     1. `scripts/env.sh containers development`：启动开发库 + silo 并等待健康、初始化角色、执行迁移；
     2. `pnpm run dev`：由 `scripts/dev.mjs` 启动 API :3001 与 Vite :3000（沿用仓库根 `.env` 与既有 HMR 开发方式；`dev.mjs` 现在会把根 `.env` 注入子进程环境，已导出的 shell 值优先，不再依赖外部 shell 预先 `export`），写入 `.local/runtime/dev-all.pid` 并以进程组方式托管，日志追加到 `.local/runtime/dev-all.log`；
     3. `podman start cloudflared`：拉起 dev 隧道容器，并等待 `https://yunpu-dev.t-plus.com.cn/api/ready` 返回 `ok:true`（最多 120 秒）；
     4. `scripts/env.sh up test`：按测试环境既定契约重建全新基线（容器 + 迁移 + API :3010）；
     5. `scripts/dev/smoke.sh`：校验 dev API、Vite 代理、公网 dev 域名与测试 API，任一失败则单元非零退出。
   - `ExecStop=scripts/dev/stop-stack.sh` 逆序停止：cloudflared → dev 应用进程组（SIGTERM，超时 SIGKILL）→ `env.sh down development` → `env.sh down test`。
2. **`scripts/env.sh` 新增 `containers` 动作**：只做「Compose 起库 + 等健康 + 角色初始化 + 迁移」，不启动 API、不改写运行时 env。这样开机单元可复用 `env.sh` 这一既有真相源，同时不与 `pnpm run dev` 自己的 API 争抢 3001 端口（`up development` 会额外启动 env.sh 托管的 API，且运行时 env 以默认 `127.0.0.1` 配置重写，与根 `.env` 的 dev 隧道配置不同）。
3. **dev 隧道容器保持独立 rootless 容器**，不并入 `compose.yaml`：`compose.yaml` 被 `yunpu-dev` / `yunpu-test` 两个项目与测试生命周期 (`tests/env`) 共用，塞入第三个常驻服务会改变测试基础设施语义；开机单元顺序已保证它最后启动（先 Vite 就绪再起隧道）。
4. **幂等安装脚本 `scripts/dev/install-host-boot.sh`**（以桌面用户运行，非 root）：解析 nvm 的 Node bin 目录（`scripts/dev/resolve-node-path.sh`，优先 `~/.nvm/alias/default`）写入单元 `PATH`（用户 systemd 管理器默认 PATH 不含 nvm/pnpm），渲染 `~/.config/systemd/user/yunpu-dev-stack.service` 并 `enable`，检查 linger（必要时 `sudo loginctl enable-linger`），提示缺失的 `.env` 或 `cloudflared` 容器。
5. **开发栈由 systemd 托管后，不再手工 `pnpm run dev`**（会与 3001/3000 端口冲突）：日常用 `systemctl --user status|restart yunpu-dev-stack.service`，日志 `journalctl --user -u yunpu-dev-stack`。

## 备选方案

- **给 `yunpu-dev_*` / `yunpu-test_*` 容器加 `restart: always` 并启用用户级 `podman-restart.service`**：仍然没有启动顺序（API/Vite/隧道无托管，测试环境 `up test` 空基线语义也会被破坏），治标不治本。
- **把 5 个容器（含 cloudflared）全部改写成 Quadlet 单元**：与 ADR-0232 相同，会在用户级再引入一套与 `scripts/env.sh` 重叠的编排真相源，且 dev API + Vite 仍需另配进程托管。

## 后果

- 桌面机重启后 1–2 分钟内自动恢复 dev（API/Vite/公网 dev 域名）与测试环境（`yunpu-test` 容器 + API :3010），无需人工介入。
- 每次开机测试环境会按 `up test` 契约重建空基线；开发库数据保留（development 卷不被删除）。
- 新增一个与 `scripts/env.sh up` 部分重叠的 `containers` 动作用于仅基础设施拉起；`tests/env` 既有契约（`up`/`down`/`reset`）不变。
- 开发应用宿主从手工 shell 变为用户级 systemd 单元；`pnpm run dev` 的直接使用需先 `systemctl --user stop yunpu-dev-stack`。
- **根 `.env` 的 `BETTER_AUTH_URL` 保持 `http://127.0.0.1:3001`**：Better Auth 按该 URL 的协议决定会话 Cookie 是否带 `Secure`/`__Secure-` 前缀。开发机同时提供 `http://10.10.10.45:3000`（LAN 明文）与 `https://yunpu-dev.t-plus.com.cn`（隧道）两个入口；若把 `BETTER_AUTH_URL` 设为 https dev 域名，浏览器会拒收明文 LAN 入口的 Secure Cookie，表现为登录接口成功但随后被踢回登录页并提示「登录状态已失效或浏览器未保存会话 Cookie」。隧道所需的公网配置放在 `PUBLIC_WEB_URL` 与 `CORS_ORIGINS`（均保留 https dev 域名）；`TRUST_PROXY=true` 下 HTTPS 入口仍会签发 Secure/SameSite=None Cookie，两个入口都能登录。
