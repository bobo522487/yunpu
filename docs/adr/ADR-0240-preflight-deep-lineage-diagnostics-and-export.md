# ADR-0240: 谱书印前体检深度世系诊断与体检清单导出

- 状态：Accepted
- 日期：2027-01-02
- 关联：[ADR-0238](ADR-0238-book-preflight-audit-center.md)

## 背景

ADR-0238 建立了谱书印前体检中心，已覆盖谱书结构、生卒倒挂、父子生年倒挂、单人孤立与同父重名。但在真实修谱印前校对中，仍有三类高频隐蔽问题容易漏网：

1. **多人数断链分支（`disconnected_branch`）**：若一对父子或一家三口之间存在连线，但整体与世系主树断开，单人孤立规则（`isolated_person`）不会触发，印谱时会导致整支莫名漏印。
2. **代际年龄与寿命笔误（`implausible_parent_age`、`implausible_lifespan`、`likely_deceased_living`）**：录入年份时常见把 `1950` 误输为 `1980`（父子差 10 岁或 90 岁）、卒年少输/多输百年（寿逾 120 岁），或早年长辈仍保留默认「在世」状态（距今超 115 岁）。
3. **跨房支协同校对**：总编在印前常需将体检发现的问题清单发到家族微信群，让各房支负责人分头核对。

## 决策

1. **扩展 `runBookPreflightAudit`（纯函数，零外部依赖）**：
   - 新增 `implausible_parent_age`（warning）：父母早于子女出生，但年龄差 `< 12` 岁或 `> 75` 岁。
   - 新增 `implausible_lifespan`（warning）：生年不晚于卒年，但 `deathYear - birthYear > 120`。
   - 新增 `likely_deceased_living`（warning）：人物标为在世且 `nowYear - birthYear > 115`（支持注入 `nowYear` 保证测试确定性）。
   - 新增 `disconnected_branch`（warning）：按父母/子女/配偶无向图做连通分量分析，将除最大主连通分量之外所有人数 `>= 2` 的断链分支列出，并附可展开的成员直达跳转列表（单人仍归 `isolated_person`，不重复报告）。
2. **新增体检清单导出（`formatBookPreflightReportMarkdown`）**：
   - 在 `BookPreflightCard` 展开工具栏右侧提供「导出清单」按钮，将当前全部严重问题与建议完善项导出为纯文本 Markdown（`.md`），复用 `downloadBlob` 零依赖下载，便于总编直接分发校对。

## 后果

- 印前体检从“硬错误兜底”升级为覆盖拓扑断链与年代合理性的“修谱总编级校对助手”，且全部保持在浏览器端纯内存计算，零后端与数据库改动。
