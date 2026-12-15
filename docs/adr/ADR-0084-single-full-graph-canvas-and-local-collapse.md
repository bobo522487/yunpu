---
status: superseded by ADR-0092
---

# ADR-0084: 谱系画布回归单一全量加载模式与纯本地主脉单控折叠

2026-12-13，基于实际使用体验复盘，决定将谱系画布彻底回归为**单一全量图谱模式**，正式替代 `ADR-0081` 与 `ADR-0083` 中的窗口化子图加载机制（同时保留 `ADR-0083` 确立的主脉单控折叠、始祖横竖不可折与左下角搜索入口）。

## Context

在 `ADR-0081` 与 `ADR-0083` 引入 `/subgraph` 窗口化子图加载与边界增量展开后，画布层引入了高昂的分布式状态同步复杂度：

1. **前后端计数与投影口径极易失配**：后端 `child_counts` / `parent_counts`、窗口 `LIMIT` 截断、配偶深度排序、存量 `is_primary = false` 亲子边与前端本地 `collapsedNodeIds` 耦合在同一个 `+`/`-` 按钮上，任意一环出现偏差即导致按钮卡死或展开异常。
2. **实际业务规模已被支系拆分消化**：大宗族在云谱中已按支系拆分为多条独立谱系，单条谱系通常在数百人量级，配合 `<ReactFlow onlyRenderVisibleElements>` 视口裁剪即可流畅渲染，引入远端窗口状态机收益远低于其带来的脆弱性与维护成本。

## Decision

1. **单一全量 `/graph` 加载模式**：
   - 谱系画布面向所有谱系（无论人数多少）统一调用 `GET /api/v1/projects/:projectId/lineages/:lineageId/graph` 一次性拉取全量族人与亲属关系，默认全部展开。
   - 前端画布与 `LineageSession` 彻底移除 `subgraphMeta`、`expandBranch`、`recenterWindow`、`unexpandedChildCount` / `unexpandedParentCount` 及 `200` 人阈值等全部窗口化逻辑，仅保留纯本地的 `collapsedNodeIds` 状态机（与 `<ReactFlow onlyRenderVisibleElements>` 视口裁剪）。
2. **保留主脉单控折叠与始祖一致性**：
   - 主脉族人上的 `-`/`+` 按钮作为家庭/支系展开与收起的唯一权威开关，一键控制「全部依附配偶 + 全部子女」；
   - 单配偶家庭隐藏依附配偶上的冗余折叠按钮；多配偶家庭（≥ 2 位依附配偶）保留配偶分房折叠；
   - 始祖节点在竖向图与横向图均不显示折叠按钮，避免误操作将整张谱系折空。
3. **保留左下角本地族人搜索**：
   - 保留 `CanvasToolbar` 左下角放大镜搜索入口，改为纯本地过滤已加载的全量族人并直接高亮居中定位，无需远端搜索或窗口重定位。
4. **后端 `/subgraph` 路由暂留兼容**：
   - 后端 `GET /api/v1/projects/:projectId/subgraph` 路由与 OpenAPI 定义暂时保留为只读兼容接口，不破坏既有后端契约测试；前端画布不再调用。

## Consequences

- `ADR-0081` 与 `ADR-0083` 标记为 `superseded by ADR-0084`。
- 从 `GLOSSARY.md` 移除「谱系窗口（Lineage Window）」与「局部连续展开（Incremental Branch Expansion）」词条。
- 权衡代价：若未来单条未拆分谱系增长至数千人以上，首屏 `/graph` 请求体积与全图布局计算耗时会上升，届时应优先通过支系拆分或前端布局性能专项优化应对，而非恢复前后端耦合的窗口化状态机。
