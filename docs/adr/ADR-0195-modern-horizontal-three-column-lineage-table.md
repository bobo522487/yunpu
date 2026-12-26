---
status: accepted
---

# ADR-0195: 现代横排三列世系表（`modern_table`）与流式横排行传分离

- **日期**: 2026-12-26
- **关联**: ADR-0182、ADR-0192、ADR-0193、`GLOSSARY.md`

## Context

在 ADR-0192 / ADR-0193 落地 5 套标准 4 字体例后，「现代横排（`modern_horizontal`）」与「苏式横排（`su_horizontal`）」在世系表层均落入同一个无格线流式骨架 `modern_horizontal_flow`，存在两个问题：
1. 现代家谱精装横排最常见且最易扫读的世系表版式为「父亲谱名 | 本世谱名 | 行传」三列细线表格，原流式版式缺乏清晰的父子对齐参照列；
2. 现代横排与苏式横排在世系表视觉形态上缺乏区分。

## Decision

1. **扩展正交世系表样式枚举（零 SQL migration）**
   - `BOOK_REGISTER_STYLES` 扩展为 `['euler_grid', 'flow', 'modern_table']`，同步更新 `contracts/openapi.json` 及 Web / 小程序生成类型；
   - `RegisterLayoutKind` 新增 `'modern_horizontal_table'`：当 `registerStyle === 'modern_table'` 且 `registerDirection === 'horizontal'` 时解析为三列表格，竖排时回退 `su_vertical_flow`；
   - 「现代横排（`modern_horizontal`）」预设切换为 `registerStyle: 'modern_table'` 与 `generationTitleBorderStyle: 'none'`（无边框居中加粗世次行）；「苏式横排（`su_horizontal`）」保持 `registerStyle: 'flow'`（无格线流式横排）；
   - 历史已保存为 `lineageStyle: 'modern_double'` 且 `registerStyle: 'flow'` 的存量家族配置在 `modernDoubleStrategy.normalizeLayout()` 中无损升级为 `'modern_table'`。

2. **三列表格几何与排版规范（Web 预览 / PDF 矢量 / 分页估算三端一致）**
   - **统一细线表框**：最外层以细灰线（`#b8b2aa`）将「顶部通栏标题行（如 `某某世系 第一世-第四世`）→ 三列表头行 → 世次通栏行 → 人物三列数据行」包成完整表格；
   - **列宽与术语**：按 `10% : 10% : 80%` 分配，表头按 `GLOSSARY.md` 统一命名为 `父亲谱名`、`本世谱名`、`行传`，且每页续页顶部重复显示表头；
   - **世次通栏行**：横跨三列无内部竖线，复用 `GenerationTitlePlaque` / `drawPdfGenerationTitlePlaque`（默认 `none` 无边框居中加粗深墨色，亦兼容用户切换 `style_1`–`style_8`）；
   - **人物数据行**：`父亲谱名` 与 `本世谱名` 均加粗、水平居中、顶部对齐（始祖或无父记录时 `父亲谱名` 留空）；`行传` 列继续以家族 `biographyTemplate` 为唯一真相源，渲染层自动将内嵌 `P\d+` 互见页码以小号紧凑字号（约 `0.78em`、浅墨色）呈现；开启人物头像且有图时在行传列内紧凑展示，无图零占位；
   - **分页预算**：`paginateLineageTableEntries` 为 `modern_horizontal_table` 预留每页重复表头高度并按 `80%` 行传列宽计算折行，避免 PDF 溢出或大片留白。

## Consequences

- 五套标准 4 字体例在世系表层形成清晰视觉梯度：欧式（五世横格）、苏式（无格线流式）、现代横排（三列细线表格）。
- 严格遵循 ADR-0192 正交原则，世系表几何骨架仍由 `(registerStyle, registerDirection)` 唯一决定。
