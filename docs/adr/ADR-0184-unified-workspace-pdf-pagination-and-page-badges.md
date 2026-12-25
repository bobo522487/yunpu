# ADR-0184: 谱书编辑工作台与导出 PDF 统一实测分页真源、阿拉伯数字徽章及目录卡片

- **状态**: 已采纳（已修订）
- **日期**: 2026-12-25
- **相关**: ADR-0108, ADR-0134, ADR-0135, ADR-0176

## 背景

谱书工作台（「谱书 - 编辑内容」）与实际导出 PDF 曾存在以下体验与一致性问题：

1. **分页管线分裂**：`BookWorkspace` 仅消费 `compileBookEdition` 的同步估算分页，而 `bookPdfGenerator` 在导出 PDF 前会再执行 `paginateArticlePagesForPdf`（结合真实字体预热、图片自然宽高比与 Canvas 文本测量重切谱文及世系表）。当长谱文或图文页面在 Canvas 实测中溢出续页时，实际 PDF 中的页码区间与总页数会顺延，导致编辑态看到的页码与 PDF 对不上。
2. **百页以上中文数字断层与编辑态混排**：`toChineseNumeral` 此前仅支持 `1–99`，遇到 `>= 100` 直接退回阿拉伯数字，导致超过 100 页的谱书在中文页码模式下出现「前 99 页中文、跨百页范围中阿混排、百页后全阿拉伯」的异常；同时在编辑清单中混用中文与阿拉伯数字也不利于快速定位。
3. **自动生成目录缺失入口**：成书编译管线会在「卷首」之后、「正文」之前自动生成 `toc` 目录页，但左侧「编辑内容」清单未展示该目录卡片，用户无法像「封面」一样在清单中点击跳转目录预览或一键「改样式」。

## 决策

1. **单一实测分页真源（`bookPdfPagination.ts`）**：
   - 抽取共享函数 `paginateCompiledPagesWithPdfMetrics`，以印刷级分辨率 `PRINT_PDF_PX_PER_MM = 7` 执行字体预热、图片宽高比预加载与 `paginateArticlePagesForPdf` 实测分页。
   - `BookWorkspace` 通过 `usePdfAlignedLiveEdition` 保留 `compileBookEdition` 作为同步首帧基线，随后以 120ms 防抖异步执行实测分页（支持 `AbortSignal` 取消过期任务），使左侧清单 `pageRanges`、`physicalPageRanges`、顶部总页数、右侧 `BookUnifiedReaderStage` 翻书预览以及 `generateEdition` 快照与导出 PDF 100% 零偏差。
2. **编辑界面统一纯阿拉伯数字 + 完整支持百页以上中文数字**：
   - 左侧「编辑内容」清单继续以 **PDF 印刷页码**（正文/世系/附录从 `startPageNo` 起编；封面、扉页、卷首、目录、封底不印页码故留空）为唯一展示口径，点击跳转继续使用 `physicalPageRanges` 精准定位。
   - `formatCatalogPageRange(range)` 固定输出纯阿拉伯数字（如 `1`、`1-3`、`98-102`），不含 `P.` / `第` / `页`，编辑界面不再随版式切换中文页码。
   - 同步完善 `packages/genealogy-core` 的 `toChineseNumeral` 至 `1–9999`（如 `100 → 一百`、`105 → 一百零五`、`110 → 一百一十`、`128 → 一百二十八`），确保实际成书和 PDF 在选「中文页码」时百页以上完全统一。
3. **编辑内容清单新增自动生成「目录」固定卡片**：
   - 与「封面」「封底」同款样式，严格按成书顺序（ADR-0108）排在「卷首」之后、「正文」之前，显示 `目录 (页数)` 及不可拖拽行「目录（自动生成）」，点击直达目录首页预览并与翻页双向高亮。
   - 标题栏右侧提供「改样式」按钮，点击后左栏切至「设置版式」并自动打开「目录样式」选择弹窗，同时右侧预览自动定位到目录首页。

## 权衡与影响

- **权衡**：编辑界面页码固定为阿拉伯数字，成书与 PDF 仍忠实遵循 `book.layoutConfig.pageNumberStyle`（纯中文或纯阿拉伯），兼顾了编辑态的扫码定位效率与古籍印本的传统排印风貌。
- **幂等性**：`paginateArticlePagesForPdf` 对已按相同 `PRINT_PDF_PX_PER_MM` 切分好的页面具有幂等性，导出 PDF 时不会重复拆分已适配页。
