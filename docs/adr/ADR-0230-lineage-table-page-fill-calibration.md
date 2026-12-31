# ADR-0230: 世系表行传页面利用率校准与同源内边距对齐

- **Status**: Accepted
- **Date**: 2026-12-31

## Context

在「现代三列表格（`modern_horizontal_table`）」「现代流式行传（`modern_horizontal_flow`）」与「苏式竖排流式（`su_vertical_flow`）」世系表中，用户反馈每页行传内容未能撑满版心、页底空出一大段空白。根因来自三层保守折损叠加：

1. `paginateLineageTableEntries` 硬编码 `usableH = box.h * 0.84`，直接舍弃 16% 的版心高度；
2. 估算行高写死 `1.62` 系数与高额单元格附加留白，未复用 `regTypo.lineHeight` 与实际 `padY`，导致实际仅填充 60%–72%；
3. `CompiledPageRenderer` 对非欧式世系表额外叠加 Tailwind `p-5`（上下多扣 40px），未与文章页、欧式五层格及 PDF 渲染统一使用 `previewGeometry.contentPadPx`。

## Decision

1. **三类流式/表格式世系表统一校准**：
   - 将横排世系表（`modern_horizontal_table`、`modern_horizontal_flow`）的垂直可用高度预算从 `0.84` 校准为 `0.96`，保留 4% 安全余量以兼容 Web DOM 与 Canvas PDF 字体度量差异；
   - 分页行高估算直接复用 `resolveRegisterTypography` 的 `lineHeight` 及与 `pdfLineageRenderer` 同源的 `padX / padY / plaqueTotalH / branchHeaderH`；
   - 将 `su_vertical_flow` 的水平可用宽度系数由 `0.90` 校准为 `0.95`，列高底部预留由 `24px` 对齐为与 PDF 一致的 `12px`。
2. **统一版心内边距**：`CompiledPageRenderer` 中所有 `lineage_table` 变体统一使用 `previewGeometry.contentPadPx`（与 `railWidthPx`），移除多余的 `p-5`，确保 Web 预览与 PDF 导出同源不裁切。
3. **现代表格自然收口、整条不拆页**：三列表格底边随实际内容自然收口（不强行拉高最后一行或拉伸单元格行距）；分页时保持单人行传（含紧随合并的配偶行）作为整体单元跨页，不将同一族人行传硬拆两页（仅当单个单元超过整页高度时降级为逐行排布以防死循环）。

## Consequences

- 每页世系表行传通常可多排 2–4 条，版心利用率由约 60%–72% 提升至 90%–96%，页底大段留白消除；
- Web 预览、电子 PDF 与高清印刷 PDF 共享同一分页结果与版心内边距，不发生底部裁切，且单人/夫妻合并行保持完整。
