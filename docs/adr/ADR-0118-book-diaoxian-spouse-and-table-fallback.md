# ADR-0118：谱书吊线图配偶附注开关与谱系表配偶兜底称谓

- **日期**：2026-12-18
- **状态**：已采纳（Accepted）

## 背景

谱书编译模块（`bookCompiler.ts`）通过 `sliceLineagePersons` 沿直系血缘子女边切片，外姓配偶（挂靠配偶）不作为独立直系节点进入切片：

1. **吊线图（`lineage_tree`）**：节点仅包含姓名、世次、父节点与排行，无法在树图上直观查看夫妻配对。
2. **谱系表（`lineage_table`）**：开启「显示传记」时配偶附载于本宗族人传记正文（由传记模板生成）；但在关闭传记或传记为空时，现代版式硬编码兜底前缀为 `妣 <配偶名>`（未区分配偶性别与在世/已故），传统/古籍版式则完全不显示配偶，且编译器先前对配偶使用 `getPersonGivenName` 会意外剥离外姓配偶姓氏（如 `王氏` 被截成 `氏`）。
3. **族丁检索表（`lineage_index`）**：按传统家谱索引体例仅收录直系入谱成员。

## 决策

1. **吊线图增加可选开关 `layoutConfig.showTreeSpouse`（默认 `false`）**：
   - 在 `@yunpu/shared` 的 `BookLayoutConfigSchema` 与前端 `BookLayoutSettingsPanel`（「谱系结构」区）新增「吊线图显示配偶」开关，默认关闭以兼顾大族版面紧凑度。
   - 编译阶段在 `treePersons` 节点保留完整外姓配偶文本 `spousesText`（不剥离姓氏）；开启开关后，网页预览（横/竖排）、PDF 导出（横/竖排）与校样 HTML 均在直系节点内以小字附注 `配XXX`（超长截断），不改变原有树形连线拓扑。
2. **谱系表保持「夫主妻附、配偶入传」，统一修补兜底称谓与古籍版式**：
   - 新增纯领域模块 `apps/web/src/features/books/domain/bookSpouseFormat.ts`，统一配偶全名拼接（`formatBookSpouseName`）与兜底称谓解析（`resolveSpouseFallbackPrefix`）：男配偶用 `夫`，已故女配偶用 `妣`，在世女配偶用 `妻`，混合或未知性别/状态用 `配`；历史快照缺失 `spouseFallbackPrefix` 时默认回退 `配`（不再硬编码 `妣`）。
   - 现代版式与传统/古籍版式（网页预览、PDF 导出、校样 HTML 及分页估算）在关闭传记或传记为空时，均统一按 `formatSpouseFallbackLine` 展示配偶兜底行。
3. **族丁检索表保持不收录外姓配偶**：维持现有直系族丁索引口径。

## 影响

- **向后兼容**：`showTreeSpouse` 与 `spouseFallbackPrefix` 均为可选字段，不影响存量谱书草稿与历史已发布快照。
- **预览 / PDF / 校样同源**：横竖排吊线图与现代/古籍谱系表的配偶呈现统一复用 `bookSpouseFormat.ts`。
