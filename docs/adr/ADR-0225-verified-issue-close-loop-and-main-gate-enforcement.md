# ADR-0225: Issue 验证后关单闭环——禁止直推 main、PR 静态守卫全覆盖与合并后失败自动重开

- **状态**: 已采纳
- **日期**: 2026-12-30
- **关联 ADR**: ADR-0213, ADR-0215, ADR-0105

## 背景

2026-12-30 对提交流程的复盘暴露了三处漏洞，使「Issue 关闭」不再等价于「修复已被验证」：

1. **分支保护可被管理员绕过**：`main` 分支保护要求 `ci-gate`，但 `enforce_admins=false`。仓库管理员（含 Agent 使用其凭据）直接 `git push origin main` 会收到 GitHub「Bypassed rule violations」放行，完全跳过 PR 门禁。实测 `4a082788` 直推 main 后，全量 CI 在 `web-browser`（`LoginPage.test.tsx` 期望登录后默认跳转 `/`，实际被改为 `/projects`）和 `verify-api`（`tests/runtime/lineage-wording.test.ts` 检出「谱系」禁词出现在 `AuthPreviewScenes.tsx`）两处失败，main 变红约一小时，且期间 PR #699/#700/#701 的合并后全量运行持续失败。
2. **PR 路径过滤存在「守卫盲区」**：`verify.yml` 的 `paths-filter` 中，`api` 过滤器未包含 `apps/web/**`，纯前端 PR 只跑 `web-*` / `e2e-web`，不跑 `tests/runtime`。而 `tests/runtime/lineage-wording.test.ts` 会扫描 `apps/web/src` 全量文案。因此即使是走 PR 的前端改动，PR 的 `ci-gate` 绿色也无法拦截此类全仓守卫违规，只有合并后的 main 全量兜底才会发现——此时 PR 关联的 Issue 已随合并自动关闭。
3. **Issue 关闭时机缺少失败恢复**：GitHub 原生行为是 PR 合并即按 `Closes #N` 关单。PR 门禁若未覆盖全量阻断项，Issue 会在 main 仍红的情况下保持 `CLOSED`，没有任何自动重开机制。

## 决策

### 1. Issue 关闭语义：合并即关 + 门禁补齐 + 失败自动重开

- **Issue 完成定义**：修复已合入 `main`，且 PR `ci-gate`（含静态守卫）通过。`Closes #N` / `Fixes #N` / `Resolves #N` 仅在 PR 描述中书写，由 GitHub 在 PR 合并时自动关闭；**禁止在 PR 合并前手动 `gh issue close`**（除 `not planned` / 重复等非交付关闭，且须写明原因）。
- **关闭前测试确认由门禁保证**：PR 未过 `ci-gate` 不能合入（决策 2），`ci-gate` 覆盖所有静态守卫（决策 3）；合并后的 main 全量回归失败则由 `post-merge-verify.yml` 自动重开关联 issue（决策 4）。
- **恢复路径**：main 红灯时优先修复（走分支 PR），不直接 push。

### 2. 禁止直推 main（enforce_admins）

- 将 `main` 分支保护更新为 `enforce_admins=true`，保留必选检查 `ci-gate`（不要求外部 Review），`allow_auto_merge` / `delete_branch_on_merge` 维持开启。
- **所有变更（含 Agent、管理员）必须走「分支 → PR → `gh pr merge --auto --squash --delete-branch`」**，与 ADR-0215 的脱手合并一致；写入 `AGENTS.md` 作为硬约束，本地/Agent 不再使用 `git push origin main`。

### 3. 静态守卫前置到 PR：新增 `guards` Job，消除路径过滤盲区

- `verify.yml` 的 `changes` 新增 `guards` 输出，触发路径覆盖 `apps/**`、`packages/**`、`tests/**`、`docs/**`、`scripts/**`、`AGENTS.md`、`GLOSSARY.md`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`vitest.config.ts`、`.github/workflows/verify.yml`；`push` 到 `main` 时恒为 `true`。
- 新增轻量 `guards` Job（无 Docker / 无 DB），运行全部纯文件系统静态守卫：
  `auth-module-boundary`、`front-matter-defaults-completeness`、`glossary-single-source`、`lineage-wording`、`no-bun-scripts`、`no-doc-gate`、`no-passthrough-layer`、`no-pool-import`、`no-tx-promise-all`、`web-workspace-boundary`。
- `ci-gate` 的 `needs` 与结果汇总纳入 `guards`，确保任何包含 `apps/web/**` 文案或文档变更的 PR 都会真正执行禁词与术语守卫，而不是等 main 兜底。
- 需要真实 Postgres / 存储的 `tests/runtime` 其余文件（`ready`、`contract-conformance`、`storage-sdk`、`error-envelope` 等）继续留在 `verify-api` 分片。

### 4. 合并后失败自动重开 Issue：`post-merge-verify.yml`

- 新增 `workflow_run` 工作流，监听 `verify` 完成事件，仅当 `event == push`、`head_branch == main`、`conclusion == failure` 时触发。
- 通过 `GET /repos/{repo}/commits/{head_sha}/pulls` 找到该合并提交关联的 PR，解析 PR 标题与正文中的 GitHub closing keyword（`close/fix/resolve` 族）收集关联 issue 编号；
- 对每个关联 issue：先评论失败详情（失败 run 链接 + 失败 Job 列表），若其状态为 `CLOSED` 则 `gh issue reopen`。已在 `OPEN` 状态的 issue 只追加评论，不重复重开。

## 后果

- Issue 只能在「已合入 main 且 PR 门禁（含静态守卫）通过」后保持关闭；若合并后全量回归失败，关联 issue 会被自动重开并附带失败任务链接，不再出现「Issue 已关闭但 main 红灯」。
- 管理员与 Agent 无法再绕过 `ci-gate` 直推 main；修复本次 main 红灯（登录页默认跳转 `/`、移除 `AuthPreviewScenes.tsx` 的「谱系」列名改为「备注」）也须经分支 PR 合入。
- 纯文档 PR 因 `docs/**` 纳入 `guards` 会多出约 30–60 秒静态守卫耗时，换取文档/术语守卫不被过滤盲区漏掉。
- 已知边界：`post-merge-verify.yml` 依赖 PR 正文保留 closing keyword（若 squash 合并信息被人工改写则无法匹配）；并在 main 为红灯期间不会有额外阻塞——新 PR 仍须自身 `ci-gate` 绿才能合并，修复合并后 main 恢复绿色。
