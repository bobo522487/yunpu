# ADR-0127: 谱书物理毫米默认页边距（仿古线装 / 硬壳精装）与大度 16 开纸张规格

- **Status**: Accepted
- **Date**: 2026-12-19

## Context

此前谱书 PDF 渲染（`pdfChromeRenderer.ts`）与谱文/行传分页盒模型（`bookTypesettingSpec.ts` -> `computePageContentBox`）均按纸张宽高百分比写死四边对称边距（左右约 13–14mm，上下约 14–15mm），且网页双页预览（`CompiledPageRenderer.tsx`）未按物理边距留白，导致：

1. 实体印刷装订时书脊吃口不足，容易出现订线压字；
2. 仿古线装与硬壳精装未区分天头、地脚、书脊与外书口（页眉侧）的非对称印刷比例；
3. 缺少硬壳精装常用的大度 16 开 `210mm × 285mm` 纸张规格。

## Decision

1. **新增大度 16 开纸张规格（`d16_210x285`）**：
   - 在 `BOOK_PAPER_SIZES`、`packages/db/src/schema/documents.ts`、迁移 `0074_book_paper_size_d16_210x285.sql`、OpenAPI 契约与 `BookMetaBindingCard` 中新增 `d16_210x285`（`210 × 285mm`）；
   - 欧式与苏式预设默认使用 `thread_185x290`（`185 × 290mm`），现代书籍预设默认使用 `d16_210x285`（`210 × 285mm`），历史 `a4_210x297` 与 `k16_185x260` 保持兼容。
2. **固化按装订方式区分的默认物理页边距（`bookTypesettingSpec.ts`）**：
   - **仿古线装（`bindingStyle: 'thread'`）**：天头 `30mm`、地脚 `38mm`、书脊 `30mm`、页眉侧 `0mm`（`185 × 290mm` 下正文外框为 `155 × 222mm`）；
   - **硬壳精装（`bindingStyle: 'hardcover'`）**：天头 `30mm`、地脚 `25mm`（采用安全印刷地脚替代参考图中的 3mm 极窄底边，防止裁切吃框）、书脊 `30mm`、页眉侧 `0mm`（`210 × 285mm` 下正文外框为 `180 × 230mm`）；
   - **现代单线无框页眉（`headerStyle: 'style_3'`）**：自动回退至安全无框边距（`22 / 22 / 26 / 18mm`），避免无框正文贴纸边；
   - **筒子页-居中（`headerStyle: 'tongzi_center'`）**：将 `0mm` 贴边置于内侧中缝，确保双页摊开时左右半版心无缝拼合；
   - 在 `BookLayoutConfigSchema` 预留可选 `pageMarginsMm`（`topMm / bottomMm / spineMm / foreEdgeMm`）覆盖字段，界面暂不暴露输入框以保持简洁。
3. **三端同源贯通**：
   - `computePageContentBox`（谱文分页与行传分页）、`pdfChromeRenderer.ts`（PDF 外框与正文区）与 `CompiledPageRenderer.tsx`（网页双页预览与电子谱阅读，按 `mm / paperMm` 百分比映射外层 `padding`）统一消费 `resolvePageEdgeMarginsMm()`，并按纸张真实纵横比渲染网页双页预览。

## Consequences

- 新生成的谱书版本与 PDF 自动按物理毫米页边距重算谱文/行传分页与页码；
- 已生成的历史谱书版本（`BookEdition`）不受影响；
- 网页「版式范例」双页预览与导出 PDF 在天头、地脚、书脊留白及页眉贴边比例上完全一致。


## Rev 2 (2026-12-19) — 收敛至三种标准谱书开本 & 封面组实时物理尺寸预览

- **移除标准 A4（`a4_210x297`）**：谱书开本枚举（`BOOK_PAPER_SIZES`）、数据库约束（`0075_remove_a4_paper_size.sql`）、OpenAPI 契约、内置模板及装订设置卡片统一收敛为 **标准线装（185×290mm）**、**大度16开（210×285mm）**、**正度16开（185×260mm）** 三种标准族谱开本。
- **封面 / 封底 / 扉页 / 版权四页实时物理尺寸预览**：`BookMetaModal` 右侧双页预览舞台改用 `resolveFrontMatterPreviewGeometry`，以最大物理包络（`210 × 290 mm`）作为统一缩放基准（保持同一 `px/mm` 比例尺），切换三种开本时四页实时呈现真实长宽比与相对大小差异，并在舞台顶部显示当前开本与毫米尺寸。
