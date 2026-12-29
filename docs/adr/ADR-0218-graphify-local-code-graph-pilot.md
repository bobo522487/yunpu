# ADR-0218：Graphify 本地代码知识图谱（`--code-only` 轻量试点）

- **状态**：已采纳（Accepted — 2 周试点）
- **日期**：2026-12-29
- **关联**：[ADR-0215](./ADR-0215-ci-parallel-path-filtering-and-automerge.md)

## 背景

随着天天族谱（`yunpu`）演进至 **1,117 个 `.ts/.tsx` 源文件**（3 个应用 `apps/{api,web,miniprogram}` + 5 个共享包 `packages/{shared,book-engine,genealogy-core,db,design-tokens}`）、**227 份 ADR** 与 **66 KB `GLOSSARY.md`**，日常迭代逐渐暴露出两类上下文成本：

1. **跨包影响面追踪耗时**：改动 `packages/shared` 或 `packages/book-engine` 的类型、默认值或渲染逻辑时，AI 助手需要反复 `grep` 并逐个打开上游/下游文件，才能确认 `apps/api`、`apps/web`、`apps/miniprogram` 与单测的波及范围。
2. **历史决策召回成本高**：ADR 数量持续增长，仅靠关键字搜索容易漏掉代码注释中引用的历史架构约束。

开源工具 [Graphify](https://github.com/Graphify-Labs/graphify)（Apache-2.0，PyPI `graphifyy`）基于本地 `tree-sitter` AST 提供确定性代码图谱构建与极简结构查询（`callers` / `affected` / `chain` / `importers` / `query`），并可将代码中的 `# WHY:` / ADR 引用纳入节点，无需向量库且代码解析 0 LLM 消耗。但同时也存在边界与摩擦：

- 无法仅凭 AST 自动串联跨 HTTP/OpenAPI 的前后端调用及微信小程序 `.wxml` 模板；
- 若将 `graphify-out/graph.json` 提交入库，会与 ADR-0215 的高频 Auto-Merge 流程产生持续合并冲突；
- 若接入 Graphify 托管云端 MCP，需要向第三方 SaaS 授予私有仓库读权限；
- 若开启 `--strict` 拦截或 `post-commit` hook，会拖慢本机提交节奏并干扰无图环境（如云端会话）。

## 决策

以 **纯本地、零云端授权、零 Git 冲突、轻量软接入** 为前提，开展 2 周 Graphify 试点：

1. **纯本地开源 CLI + `--code-only` 优先**：仅使用本地安装的开源 CLI（`graphifyy`），默认运行 `--code-only` 模式。全部源码经 `tree-sitter` 本地解析，不上传任何代码，不消耗 LLM 额度，不接入第三方托管 MCP 服务。
2. **图产物不入库，仅配置入库**：
   - 将 `graphify-out/`、`.graphify_labels.json` 与 `.graphify_labels.json.sig` 加入 `.gitignore`，彻底避免 PR 合并冲突。
   - 将 `.graphifyignore` 与 `.graphifyrc` 提交入库，保证多机建图口径一致。
3. **高信噪比扫描边界（`.graphifyignore` + `.graphifyrc`）**：
   - 排除 `package.json`（避免 monorepo 清单制造超级枢纽噪音节点）、自动生成契约与客户端（`contracts/openapi.json`、`apps/web/src/lib/openapi.generated.ts`、`apps/web/src/routeTree.gen.ts`、`apps/miniprogram/lib/generated/`、`apps/miniprogram/lib/theme-presets.generated.js`、`packages/design-tokens/generated/`）、静态资源与测试快照。
   - `.graphifyrc` 默认设置 `query_budget=4000`、`query_depth=3`。
4. **轻量软接入 `AGENTS.md`（不破坏 ADR-0215）**：
   - 仅当本地存在 `graphify-out/graph.json` 时，鼓励 Agent 在跨包改动前先跑 `graphify callers / affected / chain / importers / query`；无图时照常检索源码，不阻塞。
   - **不启用** `--strict` PreToolUse 强制拦截 hook，也**不强制**安装 `post-commit` 自动重建 hook，改为大改动后按需手动刷新。

## 本机启用与维护（Windows 11）

```powershell
# 1. 安装 uv（如未安装）与 Graphify CLI（需 Python 3.11.5–3.14，uv 会自动管理）
winget install astral-sh.uv
uv tool install graphifyy

# 2. 在仓库根目录构建纯代码图谱（0 LLM 成本）
graphify extract . --code-only
graphify cluster-only

# 3. 按需注册本机 AI 助手 skill（以 Claude Code / Codex / Cursor 为例，任选其一，勿加 --strict）
graphify install --project
```

日常增量刷新（大改动或 `git pull` 后按需执行）：

```powershell
graphify update . --code-only
```

## 2 周试点复评标准

2 周后根据实际体感决定去留：

- **保留条件**：跨包重构或修 Bug 时，使用 `callers` / `affected` / `chain` 明显减少了反复 `grep` 和漏改次数，且维护图谱几乎无额外心智负担。
- **撤回条件**：若 TypeScript LSP + `rg` 已完全够用，或日常维护图谱反而产生摩擦，则执行 `graphify uninstall --purge` 卸载，并移除 `.graphifyignore`、`.graphifyrc` 及 `AGENTS.md` 中的可选段落，将本 ADR 状态更新为 `已废弃（Superseded / Deprecated）`。
