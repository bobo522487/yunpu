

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

### Mini-program copy style（小程序文案硬约束）

`apps/miniprogram/**/*.wxml` 的面向用户文案禁止出现"AI 味"。新增或修改页面时必须遵守：

- **按钮只留核心动作**：不写"并继续…""，进入…""立即…"这类解释性尾巴。例：`登录并继续填写资料`→`登录`、`登录并绑定微信`→`登录`、`扫一扫登录电脑端`→`扫一扫`、`提交资料，进入身份认证`→`提交资料`、`完成验证并加入家族`→`完成验证`、`转发微信邀请卡片`→`转发`、`复制邀请链接`→`复制链接`、`返回家族首页`→`返回`。
- **输入框 placeholder 一律留空**：`placeholder=""`，保留 `placeholder-class`。禁止"请输入…""如：贵州桐梓""选填，如：…"等提示。
- **说明性长句整句删除**：`hero-desc`、`empty-desc`、`card-sub`、`state-desc`、`login-tip` 等长句直接删掉，只留短标题、字段名、按钮；不要改写成短句。
- **允许保留**：加载态短提示、`{{errorMsg}}` 等功能性错误反馈、含真实数据的动态文案（如"共 X 部已归档谱书"）、本身已是核心动词的短按钮（`保存`、`取消`、`重试`）。
- 改动后用 `wechatide compile_wxml` 校验改动文件，并跑 `tests/miniprogram/invite-onboarding.test.ts`。
