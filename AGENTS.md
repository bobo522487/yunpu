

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
