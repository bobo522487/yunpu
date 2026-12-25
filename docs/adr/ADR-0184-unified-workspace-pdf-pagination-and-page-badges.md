# ADR-0184: 谱书编辑工作台与导出 PDF 统一实测分页真源及印刷页码徽章

- **状态**: 已采纳
- **日期**: 2026-12-25
- **相关**: ADR-0134, ADR-0135, ADR-0176

## 背景

此前谱书工作台（「谱书 - 编辑内容」）与实际导出 PDF 存在三处页码不一致：

1. **分页管线分裂**：`BookWorkspace` 仅消费 `compileBookEdition` 的同步估算分页，而 `bookPdfGenerator` 在导出 PDF 前会再执行 `paginateArticlePagesForPdf`（结合真实字体预热、图片自然宽高比与 Canvas 文本测量重切谱文及世系表）。当长谱文或图文页面在 Canvas 实测中溢出续页时，实际 PDF 中的页码区间与总页数会顺延，导致编辑态看到的页码与 PDF 对不上。
2. **徽章格式硬编码**：`BookContentChecklistVolume` 与 `CatalogToolbar` 硬编码输出 `P.1` / `P.1-3`，与谱书版式中的 `pageNumberStyle`（纯中文 `一 / 十六` 或纯阿拉伯数字 `1 / 16`）不统一。

## 决策

1. **单一实测分页真源（`bookPdfPagination.ts`）**：
   - 抽取共享函数 `paginateCompiledPagesWithPdfMetrics`，以印刷级分辨率 `PRINT_PDF_PX_PER_MM = 7` 执行字体预热、图片宽高比预加载与 `paginateArticlePagesForPdf` 实测分页。
   - `BookWorkspace` 保留 `compileBookEdition` 作为同步首帧基线（避免白屏闪烁），随后以 120ms 防抖异步调用 `paginateCompiledPagesWithPdfMetrics`（支持 `AbortSignal` 取消过期任务），将实测分页后的 `pages` 与 `pageCount` 注入 `liveEdition`。
   - 左侧清单的 `pageRanges`、`physicalPageRanges`、顶部总页数、右侧 `BookUnifiedReaderStage` 翻书预览以及 `generateEdition` 快照均从同一份实测 `liveEdition` 派生，确保与实际导出 PDF 100% 零偏差。
2. **印刷页码口径与样式统一**：
   - 左侧「编辑内容」清单继续以 **PDF 印刷页码**（正文/世系/附录从 `startPageNo` 起编；封面、扉页、卷首、目录、封底不印页码故留空）为唯一展示口径，点击跳转继续使用 `physicalPageRanges` 精准定位。
   - 抽取共享纯函数 `formatCatalogPageRange(range, pageNumberStyle)`，去掉英文 `P.` 前缀，按当前谱书 `pageNumberStyle` 输出 `一` / `一-三` 或 `1` / `1-3`，与目录、版心、检索表及页脚保持全书一致。

## 权衡与影响

- **权衡**：相比纯同步估算，工作台在内容变更后会多一次约 120ms 防抖后的离屏 Canvas 测量；通过 `AbortSignal` 取消过期计算并在非浏览器（SSR/Node）环境自动降级为同步基线，兼顾了首帧响应速度与分页零漂移。
- **幂等性**：`paginateArticlePagesForPdf` 对已按相同 `PRINT_PDF_PX_PER_MM` 切分好的页面具有幂等性，导出 PDF 时不会重复拆分已适配页。
