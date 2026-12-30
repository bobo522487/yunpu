# ADR-0215：CI 路径分流、并行分片与 GitHub Auto-Merge 极速提交流程

- **状态**：已采纳（Accepted）
- **日期**：2026-12-29
- **关联**：[ADR-0213](./ADR-0213-layered-testing-architecture-and-playwright-e2e.md)

## 背景

在 ADR-0213 补齐真浏览器组件测试与核心 Playwright E2E 门禁后，单次 PR 端到端等待时间上升至 **5分37秒～6分58秒**，且每次提交后仍需人工或 Agent 轮询等待 CI 完成并手动确认合并，显著拖慢高频迭代节奏。实测瓶颈集中在三处：

1. **串行执行与无条件全跑**：`verify` 单个 Job 内以 `--fileParallelism=false` 串行执行 146 个后端/跨端测试文件（229 秒），并无条件启动 `development` + `test` 两套 Docker 环境运行 `tests/env`（约 70 秒）；`verify-web` 串行执行漂移检查、ESLint、重复两次的 `tsc -b`、`vite build`、单元测试与浏览器组件测试（3分17秒）；纯前端或纯文档 PR 也会触发全套后端与 E2E 检查。
2. **缺少并发取消与依赖缓存**：`verify.yml` 未配置 `concurrency`，连续推送时旧运行继续占满 runner；未启用 pnpm store 缓存。
3. **合并确认与本地重复校验**：仓库未开启 `allow_auto_merge` 与 `delete_branch_on_merge`，导致每次提 PR 后必须停下来等 CI 绿再确认合并；本地提交前又重复跑全量单测（70–90 秒），造成「本地等待 + CI 等待 + 合并确认」三重串行耗时。

## 决策

1. **PR 路径分流 + `main` 全量兜底**：
   - 在 `verify.yml` 中引入 `changes` Job（PR 事件使用 `dorny/paths-filter@v3`，`push` 到 `main` 时全量为 `true`），按改动目录精准触发受影响域：`unit-fast`、`verify-env`、`verify-api`、`web-check`、`web-unit`、`web-browser`、`e2e-web`、`verify-prod-scripts`。
   - `tests/env`（双 Docker 环境）收敛为仅改动 `scripts/`、`compose*.yaml`、`packages/db/` 或合入 `main` 时运行；`e2e-web` 收敛为仅改动 `apps/web/`、`apps/api/`、`packages/shared/`、`packages/db/` 或锁文件时运行；纯文档/ADR 变更 ~15 秒极速放行。
2. **重型 Job 并行拆分与分片**：
   - **后端拆分**：无需 Docker 的纯单测（`tests/book`、`tests/miniprogram`、`apps/api/src`、`@yunpu/genealogy-core`、`@yunpu/book-engine`）及 `lint:api` / 契约检查拆入轻量 `unit-fast`；DB 集成测试拆入 `verify-api` 并以 Vitest 原生 `--shard=1/3..3/3` 三路并行，仅启动 `test` 单套 Docker 环境。
   - **前端拆分**：拆分为 `web-check`（无容器拉取开销，漂移检查 + 小程序检查 + ESLint + 单次 `build:web` 含 `tsr generate && tsc -b && vite build`）、`web-unit`（无容器拉取开销）与 `web-browser`（Playwright 容器）三路并行；`e2e-web` 仅做 `tsr generate && vite build` 跳过重复 `tsc -b`。
   - 启用 `concurrency`（仅对 `pull_request` 开启 `cancel-in-progress: true`，不取消 `main` 推送）与 `actions/setup-node` 的 `cache: 'pnpm'`。
3. **单一聚合门禁 `ci-gate` + GitHub 原生 `Auto-Merge`**：
   - 新增汇总 Job `ci-gate`（`if: always()`），汇总所有上游 Job 状态：允许 `success` 与 `skipped`，任一实际运行的 Job 为 `failure` / `cancelled` 则阻断。
   - 开启仓库 `allow_auto_merge: true`、`delete_branch_on_merge: true`，为 `main` 配置最小分支保护：仅要求 `ci-gate` 通过，单人开发不要求外部 Reviewer 审批。
4. **开发与 Agent 极速提交流程（同步写入 `AGENTS.md`）**：
   - **本地轻量增量预检**：提交前仅运行改动域的快速校验（如受影响的 `typecheck` / `lint` 与对应单测文件），不再本地空等全量单测，全量回归交由并行 CI。
   - **PR 脱手即忘（Fire-and-Forget）**：推送分支并创建 PR 后立即执行 `gh pr merge --auto --squash --delete-branch`，默认不再阻塞轮询等 CI；CI 通过后自动 squash 合入 `main` 并删除远端分支。

## 预期收益与权衡

- **速度**：纯文档 PR ~15 秒；单端（纯前端或纯后端）PR ~1.5 分钟；前后端全量 PR ~2 分钟（较此前 5.5–7 分钟提速 150%–300%）；人工合并确认与等待时间降为 **0**。
- **权衡**：路径过滤存在跨目录隐式依赖漏测的极低概率，因此所有共享目录（`packages/*`、`contracts/`、`package.json`、`pnpm-lock.yaml`、`.github/workflows/verify.yml`）均保守触发关联测试，且合入 `main` 后自动执行全量 CI 兜底。

## 2026-12-30 增补修订（ADR-0225：门禁闭环补齐）

- **禁止直推 main**：`main` 分支保护开启 `enforce_admins=true`，仍仅要求 `ci-gate`；ADR-0215 的脱手流程限定为「分支 → PR → Auto-Merge」，不再允许直接 `git push origin main` 绕过门禁。
- **PR 静态守卫全覆盖**：`verify.yml` 新增 `guards` Job（`apps/**`、`packages/**`、`tests/**`、`docs/**`、`scripts/**` 等变更触发），运行全部纯文件系统静态守卫（含 `lineage-wording` 禁词、`glossary-single-source` 等），并入 `ci-gate`；此前纯前端 PR 因 `api` 路径过滤不包含 `apps/web/**` 导致 `tests/runtime` 守卫只在 main 全量兜底才运行。
- **合并后失败自动重开 Issue**：新增 `post-merge-verify.yml` 监听 main 的 `verify` 失败，解析关联 PR 的 closing keyword，评论失败任务链接并重开已关闭的关联 Issue，确保 Issue 关闭与「已合入 main 且验证通过」等价。
