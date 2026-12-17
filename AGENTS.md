

---

## Agent skills

### Issue tracker

仓库 Issue 托管在 GitHub（`bobo522487/yunpu`），统一使用 `gh` CLI 操作。详见 `docs/agents/issue-tracker.md`。

### Triage labels

采用默认 5 个标准分诊标签（`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`）。详见 `docs/agents/triage-labels.md`。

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
