# ADR-0213: 分层测试架构重构、Playwright E2E 门禁与探索性 QA 闭环

- **状态**: 已采纳
- **日期**: 2026-12-29
- **关联 ADR**: ADR-0105, ADR-0209, ADR-0212

## 背景与问题

在 PR #654 集中修复 WorkBuddy 实测发现的 10 个谱书与界面缺陷（`#644`–`#653`）后，我们对全仓测试架构做了系统盘点，暴露出四处结构性短板：

1. **CI 漏跑核心领域包**：`packages/book-engine`（4 个测试文件）与根目录 `tests/book`（1 个测试文件）未纳入 `pnpm test:all` 及 `.github/workflows/verify.yml`。
2. **前端测试形态严重倒挂**：`apps/web/src` 共 207 个测试文件中，190 个为 `.test.ts`、仅 17 个为真实 React 运行时组件测试（`.test.tsx`）；其中高达 **44 个文件（超 21%）** 采用 `readFileSync` 读取业务源码做字符串/正则匹配，无法覆盖真实 DOM 渲染、Hook 生命周期、URL 同步或 CSS 盒模型溢出。
3. **浏览器与 E2E 层在 CI 中失明**：`verify-web` 中的 `pnpm run test:web:browser` 因 runner 硬指系统 `/usr/bin/google-chrome` 与 Playwright 协议不匹配，长期以 `continue-on-error: true` 跳过阻断；`apps/web/e2e/` 仅有 7 个 Playwright 用例（**世系、谱文、谱书核心编辑闭环缺失，其中谱文与谱书为 0**），且完全未接入 CI。
4. **缺少探索性 QA 到确定性回归的闭环**：人工触发浏览器 Agent 巡检非常擅长捕捉视觉溢出（`#648`、`#649`）、文案克制与术语一致性（`#650`–`#652`）及跨页交互盲区，但 AI 浏览器巡检具有非确定性与耗时成本，不能替代阻塞式 PR 门禁，若不建立“缺陷毕业机制”，同类问题仍会反复回归。

## 决策

### 1. 双轨分层测试架构
确立「确定性 PR 门禁（轨 1）+ 人工触发探索性浏览器 QA（轨 2）+ 缺陷毕业闭环」的分层模型：

- **轨 1（确定性 PR 门禁，合并前必须全绿）**：
  1. **纯领域与引擎单测**：`packages/genealogy-core`、`packages/book-engine`（含 `typecheck`）、`apps/web` 纯函数领域逻辑，毫秒级反馈。
  2. **后端与契约集成测试**：`apps/api/test` 与根目录 `tests/{env,auth,api,book,console,genealogy,miniprogram,runtime,security}`，连真实 Postgres 与对象存储运行。
  3. **前端运行时组件测试（Vitest Browser Mode）**：在真实 Chromium 中渲染 React 组件并校验交互状态与真实布局尺寸（如 `scrollWidth <= clientWidth`、`getBoundingClientRect()`），**升级为 CI 阻塞门禁**（移除 `continue-on-error: true`）。
  4. **核心业务 Playwright E2E（独立并行 `e2e-web` Job）**：每个 PR 与 `main` 推送必跑，基于 `scripts/env.sh up test`（真实 Postgres + API）与 `vite preview`（真实生产构建产物），单 Job 目标控制在 **3–5 分钟**，失败自动上传 Playwright HTML Report、Trace 与失败截图 Artifact。
- **轨 2（探索性 AI 浏览器 QA 巡检）**：
  - 由维护者人工按需触发（例如发版前或大模块改版后），不强绑 PR 阻塞门禁；
  - 重点发现传统断言难以预判的视觉/排版瑕疵、文案克制违背（ADR-0105）和探索式交互死角，通过 `.github/ISSUE_TEMPLATE/qa-e2e-bug.yml` 提报带复现步骤与截图的 GitHub Issue（标签 `bug` + `qa-exploratory`）。
- **缺陷毕业规则（Bug Graduation）**：
  - 修复任何 `bug` 或 `qa-exploratory` Issue 的 PR，**必须附带至少一条运行时确定性回归测试**（Vitest Browser 组件测试或 Playwright E2E），严禁再以 `readFileSync` 源码字符串匹配替代行为回归。

### 2. 统一真实 Chromium 底座
- `verify-web` 在 GitHub Actions 中切换为版本锁定的 Playwright 官方容器 `mcr.microsoft.com/playwright:v1.59.1-noble`（与 `apps/web/package.json` 中的 `playwright` 版本保持严格一致），彻底消除系统 Chrome 协议不匹配与 `apt` 卡死问题。
- 组件测试保留 Vitest Browser Mode（真实 Chromium），不降级至 `happy-dom`，从而在组件层直接锁定真实布局与溢出缺陷。

### 3. 一次性清零 `readFileSync` 源码正则测试并加硬门禁
- 分模块将 `apps/web/src` 存量 44 个 `readFileSync` 测试文件**彻底清零**：
  - 假行为测试迁移至 Vitest Browser 运行时组件测试（`.test.tsx`）或 Playwright E2E（`.spec.ts`）；
  - 极少数真正属于跨文件静态规范的检查，上移至 ESLint / Biome 或 `scripts/` 静态守卫脚本。
- 清零完成后，在前端 ESLint 规则中启用硬门禁：**禁止 `apps/web/src` 下的测试文件导入 `node:fs` 读取业务源码**，防止回潮。

### 4. Playwright E2E 数据隔离与首批三域范围
- **API 建数 + 独立租户隔离 + UI 断言**：新增 `apps/web/e2e/fixtures/workspace-fixture.ts`，通过 `page.request` 调用 `/api/v1/auth/sign-up` 与业务 API 快速创建独立测试账号、家族项目及最小种子数据，自动写入浏览器会话 Cookie，跳过重复 UI 注册前置并消除 spec 间状态串扰。
- **首批重点覆盖 3 条核心业务域黄金路径**：
  1. **世系（`lineage`）**：新增/编辑族人、添加亲属关系、目录与视图切换及刷新持久化。
  2. **谱文（`articles`）**：新建谱文、富文本编辑与自动保存、刷新校验持久化、重命名与删除。
  3. **谱书（`books`）**：新建谱书、添加谱文（验证已入册禁用 `#646`）、全书设置钻取页自动保存（`#644`）且画布不跳回封面（`#653`）、目录撤销/重做落库（`#645`）、全屏预览缩略图渲染与退出清 URL（`#647`/`#648`）、右侧属性面板无横向溢出（`#649`）。

## 落地路线

为保持每次变更风险可控、CI 独立可验证，按 4 个连续 PR 推进：

1. **PR 1（文档与 CI 底座）**：落地本 ADR 与 `.github/ISSUE_TEMPLATE/qa-e2e-bug.yml`；补齐 `packages/book-engine` 与 `tests/book` 进 `test:all` / CI；升级 `verify-web` 使用 Playwright 官方容器并将 `test:web:browser` 改为阻塞门禁；接入并行 `e2e-web` Job、`vite preview` 代理配置及 API Fixture 底座。
2. **PR 2（三域核心 Playwright E2E）**：补齐世系、谱文、谱书 3 域确定性 E2E 并在 `e2e-web` 阻塞门禁通过。
3. **PR 3（清零非谱书模块源码测试）**：将 `lineage`、`articles`、`components`、`dashboard`、`census`、`project`、`lib` 共 20 个 `readFileSync` 测试迁移清零。
4. **PR 4（清零谱书模块源码测试 + 启用硬门禁）**：将 `books` 模块剩余 24 个 `readFileSync` 测试清零，并在前端 ESLint 启用禁止测试导入 `node:fs` 的硬规则。

## 后果

- **正面**：前后端联调、路由状态、自动保存队列与真实 CSS 溢出类缺陷将在 PR 合并前被确定性门禁拦截；人工 AI 浏览器巡检专注于高价值的探索与体验审计，且每次发现都会永久增强回归网。
- **权衡**：`verify-web` 与 `e2e-web` 均依赖真实 Chromium，需在升级 `playwright` 版本时同步更新 `.github/workflows/verify.yml` 中的容器镜像标签；短期内需投入 3 个后续 PR 完成 E2E 建设与 44 个历史源码测试迁移。
