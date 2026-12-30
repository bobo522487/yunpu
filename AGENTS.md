

---

## Agent skills

### Issue tracker

仓库 Issue 托管在 GitHub（`bobo522487/yunpu`），统一使用 `gh` CLI 操作。详见 `docs/agents/issue-tracker.md`。

### Domain docs

Single-context 布局：统一术语表位于仓库根目录 `GLOSSARY.md`，架构决策位于 `docs/adr/`。详见 `docs/agents/domain.md`。

### Production deployment

修改生产部署编排（`compose.prod.yaml`、`docker/`）、Podman 脚本（`scripts/prod/`）、ACR 镜像发布或数据库角色迁移时，先读 `docs/production-docker-deployment.md`。

### UI copy style（双端文案硬约束，见 ADR-0105）

`apps/web/src/**` 与 `apps/miniprogram/**/*.wxml` 的面向用户文案禁止出现「AI 味」。新增或修改页面时必须遵守 `docs/adr/ADR-0105-ui-copy-restraint.md`：

- **按钮收口为 2–4 字核心动词/动宾短语**：不写「前往…」「并继续…」「，进入…」「立即…」「确认同意并…」等解释性尾巴。例：`前往族人绑定`→`去绑定`、`提交资料并下一步`→`提交资料`、`验证并立即入族`→`确认验证`、`登录工作区`→`登录`、`返回工作台概览`→`返回概览`。
- **有 label 的输入框不写 placeholder**：Web 省略 `placeholder`，小程序留空 `placeholder=""`（保留 `placeholder-class`），禁止「请输入…」「如：…」「选填」等提示。仅无独立 label 的搜索框或强格式字段允许 ≤ 6 字极简提示（如 `搜索族人`、`手机号`、`6 位口令`）。
- **说明性长句整句删除**：页头副标题、`DialogDescription`、`hero-desc`、`empty-desc`、`card-sub`、`state-desc`、`login-tip` 等直接删掉；必要空态/加载态 ≤ 12 字（如 `暂无谱系`、`加载中…`）。对无权操作的普通成员不展示不可执行的未绑定路径提示条。
- **允许保留**：功能性错误反馈（`{{errorMsg}}` / 校验原因）、破坏性删除确认、隐私合规弹窗（`privacy-popup`）及含真实数据的简短动态摘要。
- 小程序改动后用 `wechatide compile_wxml`（或 `tests/miniprogram/` 契约测试）校验。

### Mini Program UI/UX（小程序视觉与外观规范，见 ADR-0151）

新增或调整小程序页面（`apps/miniprogram/**`）时须遵守 `docs/adr/ADR-0151-miniprogram-ui-ux-and-appearance-spec.md`：

- **色彩单一真相源**：四套令牌（「青灰[默认] / 暖宣」×「浅色[默认] / 深色」）均由 `packages/design-tokens/tokens.json` 生成，深色卡片靠明度阶梯与 `1rpx` 内分割线区分，禁止手写硬编码色值或叠加厚重外框/阴影。
- **置外分组与双模板列表行**：分组标题置卡片外部上方（无装饰图标），列表行严格收口为「一级入口行（左图标 + 单行标题 + 可选摘要/角标）」与「二级键值/单选行（左标签 + 右值/勾选）」，最小行高 `104rpx`，统一配置 `hover-class="list-row-hover"`。
- **微信原生栏位**：保持原生导航栏与原生 TabBar，由 `lib/theme.js` 同步色彩。

### Fast PR & Auto-Merge workflow（极速提交流程，见 ADR-0215）

- **本地仅做增量预检**：提交前只跑改动域的快速校验（如改动前端跑 `pnpm --filter @yunpu/web typecheck` + 受影响的单测文件；改动后端跑 `pnpm run lint:api` + 受影响的测试文件；**凡涉及编辑器分页、排版或 CSS 样式改动，必须加跑 `pnpm --filter @yunpu/web run test:browser` 真浏览器组件测试**），不再在每次提交前本地阻塞等待全量 `test:unit`，全量回归交由并行 CI（`ci-gate`）兜底。
- **PR 挂 Auto-Merge 即脱手**：推送分支并创建 PR 后立即执行 `gh pr merge <num> --auto --squash --delete-branch`，由 GitHub 在 `ci-gate` 通过后自动合入 `main` 并清理远端分支；默认不再阻塞轮询等待 CI，仅在用户要求盯 CI 或 CI 失败时介入修复。
- **禁止直推 main（ADR-0225）**：任何变更（含 Agent / 管理员）都必须「推分支 → `gh pr create` → Auto-Merge」，禁止 `git push origin main`；`main` 分支保护已开启 `enforce_admins=true`，必选检查 `ci-gate`（含静态守卫 `guards`）。
- **Issue 完成定义（ADR-0225）**：Issue 仅在修复合入 `main` 且 PR 门禁通过后视为完成；在 PR 描述写 `Closes #N` 交由合并自动关单，禁止合并前手动 `gh issue close`。若合并后 main 全量 CI 失败，`post-merge-verify` 会自动评论并重开关联 issue，须修复后再行合入。

### Local code graph（可选 Graphify 本地图试点，见 ADR-0218）

- **按需软接入**：`graphify-out/` 不入库 Git。若当前工作目录存在 `graphify-out/graph.json`，在修改共享包（`packages/shared`、`packages/book-engine`、`packages/genealogy-core`、`packages/db`）或排查跨包影响面时，优先使用极简结构查询（`graphify callers`、`graphify affected`、`graphify chain`、`graphify importers`、`graphify query`）缩小范围后再精读源码；若本地无图（如云端会话），直接按常规检索流程执行，不阻塞。
- **不破坏极速提交**：保持 `--code-only` 零 LLM 成本模式，不启用 `--strict` 拦截 hook，也不强制绑定 `post-commit` 自动重建；大改动后由本机按需手动执行 `graphify update . --code-only`。
