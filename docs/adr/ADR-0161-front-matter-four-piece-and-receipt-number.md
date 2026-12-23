# ADR-0161：谱书四件套默认留白策略与领谱字号（打印层）

- **状态**：已采纳（2026-12-23）
- **关联**：ADR-0102、ADR-0103、ADR-0154、ADR-0155

## 背景
对照《中华族谱的结构和编撰规则》及民间修谱实务，重新审视云谱既有「谱书四件套」（封面、扉页、版权页、封底）的模型归属与默认渲染策略，确保不重复建模且保持界面克制。

## 决策
1. **复用既有三层模型（不新建重复实体）**：继续沿用 `FamilyFrontMatterDefaults`（家族公共默认）→ `book`（单本可编辑谱书，`BookPublishingMeta`）→ `book_edition`（不可变发布快照，`layoutSnapshot`），不额外新建 `BookEdition` 或 `BookVolume` 表。
2. **封底默认策略按装帧区分**：
   - 传统线装模板（`thread`）：当 `publishingMeta.summary` 未显式设置时，默认**留白**。
   - 现代精装模板（`hardcover`）：当 `publishingMeta.summary` 未显式设置时，默认显示「内部资料 · 妥善珍藏」。
   - 用户显式填写或清空 `summary`（`""`）时始终以其为准。
3. **版权页保持简洁，不新增印刷/隐私声明块**：版权页不强制渲染在世族人隐私保护声明或额外印刷声明；不新增 ISBN / CIP / 印厂 / 印数 / 印张等低频出版字段。
4. **纪年保持单文本字段**：`compilationDate` 继续作为单一自由文本字段由用户人工填写，不拆分 `ganzhiYear` / `gregorianYear` 双字段。
5. **领谱字号先落打印层**：在 `BookPublishingMeta` 中新增可选 `receiptNoMode?: "hidden" | "blank" | "manual"`，复用既有 `archiveCode` 保存手工字号：
   - `hidden`（默认）：不渲染。
   - `blank`：在扉页背面（版权页）渲染手写留白框 `领谱字号：____字第____号`。
   - `manual`：渲染 `archiveCode`（如 `天字第捌号`）。
   - 暂不建立独立的 `book_receipt` 批量发谱台账表。

## 后果
- 零数据库表变更，完全兼容历史已发布 `book_edition` 快照。
- 传统线装与现代精装均符合各自的出版实务与审美习惯，后续如需批量发谱台账可独立演进。
