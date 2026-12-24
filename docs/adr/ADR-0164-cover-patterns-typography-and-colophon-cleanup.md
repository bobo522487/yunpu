# ADR-0164：封面暗纹扩展、版式字体统一继承与封面落款精简

- **状态**：已采纳（2026-12-23）
- **关联**：ADR-0102、ADR-0103、ADR-0154、ADR-0162、ADR-0163

## 背景
「家族管理 - 封面扉页」仍存在封面独立「标题字体」入口、暗纹命名不够直观、封面底部重复展示「主编 + 年代」落款以及表单存在多余提示语（placeholder）等问题。

## 决策
1. **暗纹扩展为 5 项并使用直观 2 字名称**：
   - 沿用 `pattern_1`/`pattern_2` 兼容历史快照，扩展为 `none`（无）、`pattern_1`（回纹）、`pattern_2`（菱纹）、`pattern_3`（云纹）、`pattern_4`（龟背）。
   - DOM 预览（SVG 平铺）与 Canvas PDF 导出同步支持全部 4 款纹样。
2. **颜色与暗纹合并为单行布局**：在「家族管理 - 封面扉页」中左右并排展示「颜色」色块与「暗纹」下拉选择器，减少表单纵向占用。
3. **封面字体统一继承「版式设置」的 `proseTypography`**：
   - 移除封面表单中的独立「标题字体」选择器。
   - 封面默认字体映射：`cover.title` → `proseTypography.h1`、`cover.junwang`/`cover.hall`/`cover.volume` → `proseTypography.h2`、`cover.subtitle`（修次+年份）→ `proseTypography.h3`、其余 → `proseTypography.body`。
4. **封面信息克制化**：
   - 封面原副标题位置改为显示 **`修次 · 年份`**（缺其一仅显示另一项，皆空则隐藏）。
   - 移除封面底部的「主编 + 年代」落款（DOM 与 PDF 同步移除）。
5. **移除表单提示语**：清空家族管理表单中的 `placeholder` 提示文案，保持界面清爽。

## 后果
- 零数据库表变更，完全兼容历史已发布快照。
- 字体体系全站收敛至唯一一份 `proseTypography`，封面预览与 PDF 输出严格同源。

## 修订（2026-12-24）：扉页字体统一继承 `proseTypography` 与显隐开关

1. **扉页与版权页字体同源**：`bookFrontMatter.ts` 将 `title.*` 纳入 `proseTypography` 派生默认值（`title.title` ← `h1`、`title.junwang / hall / volume` ← `h2`、`title.subtitle` ← `h3`、`title.compilationDate / editor / responsibleEditor / archiveCode` ← `body`），`copyright.title` 随 `title.title` 自动继承 `h1`；`publishingMeta.fieldStyles` 显式字段覆盖仍优先于派生默认值。DOM 预览中 `title.archiveCode`（领谱字号）与版权页正文行同步绑定对应 `fieldStyles` / `proseTypography.body` 字体，与 Canvas PDF 一致。
2. **扉页正面独立显隐开关**：在 `BookPublishingMetaSchema` 与 `BookLayoutConfigSchema` 新增 5 项默认开启的可选布尔开关——`showTitlePageBookName`（谱名）、`showTitlePageVolumeTitle`（卷名）、`showTitlePageVolumeNo`（卷号）、`showTitlePageJunwang`（郡望）、`showTitlePageHallName`（堂号），随家族默认母版继承并支持单册覆写与一键恢复；卷号与卷名均开启时以紧凑 `·` 合并渲染（如 `卷一·总谱`），关闭 `谱名` 不影响版权页/牌记页书名。
