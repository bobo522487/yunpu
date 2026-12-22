# ADR-0134: 谱文 PDF 样式全量保真与跨端分页对齐

- **状态**: 已采纳
- **日期**: 2026-12-19
- **关联**: ADR-0124, ADR-0128, ADR-0131, ADR-0133

## 背景

在完成谱文编辑器分页稳定性修复（ADR-0133）后，用户反馈导出生成的 PDF 仍存在两类一致性问题：

1. **分页与编辑器对不上**：
   - 成书 PDF 切页器（`bookArticleSplitter.ts`）盲猜所有图片为 4:3 比例（`drawW * 0.75`），未读取图片真实宽高比，竖图溢出/截断、宽图高估留白；
   - 行内显式 `fontSizePx` 按 `0.75pt` 固定换算，而非按编辑器基准宽度（`720px`）与物理纸张宽度（`paperWidthMm`）的比例映射；
   - `computePageContentBox` 与 `drawPageChrome` 混用固定像素内边距（`10px` / `16px`），在不同 `pxPerMm`（预览 `4` / 校样 `5.5` / 印刷 `7`）下产生版心漂移；
   - 切页器按统一普通体估算行宽，未按真实富文本 `runs`（粗体/异号字/字体）逐字符测量；
   - 单篇谱文直接打印（`articlePdfExport.ts`）写死 `@page { size: A4 portrait }` 与 `zoom: 1.1005`，非 A4 谱书纸张（如 185×290mm）打印时纵向裁切。
2. **谱文富文本样式丢失或退化**：
   - `text-align: justify` 被 `parseAlignFromAttrs` 丢弃，且 Canvas 渲染未实现中文两端对齐；
   - 成书 PDF 导出前仅预热封面/扉页字体（`warmFrontMatterFonts`），未预热正文与行内自定义字体（楷体、仿宋、宋体等）；
   - 显式 `text-indent`、块级 `color`、列表悬挂缩进（`listMarker` / `listDepth`）与竖排跨页切分（`splitVerticalArticleBlocks`）中的行内样式未完整保留。

## 决策

1. **统一物理纸张换算与比例内边距**（`bookTypesettingSpec.ts`、`pdfChromeRenderer.ts`）：
   - 新增 `editorCssPxToCanvasPx(cssPx, paperWidthMm, pxPerMm)`，按 `cssPx * (paperWidthMm / 720) * pxPerMm` 将 720px 编辑器字号 1:1 映射到物理纸张；
   - 将古典版心内缩与无页眉边框内边距统一为 `resolveClassicInnerInsetPx(pxPerMm)`（1.8mm）与 `resolveNoneBorderPadPx(pxPerMm)`（2.8mm），消除跨 DPI 版心漂移；
   - 扩展 `shouldSuppressArticlePageTitle` 兼容与篇名同名的首行 `<h3>`，避免正文已有标题时重复注入。
2. **异步预读真实图片宽高比 + 正文字体预热 + 富文本 run 级分页测算**（`bookArticleSplitter.ts`、`pdfArticleTocRenderer.ts`、`bookPdfGenerator.ts`）：
   - 导出成书 PDF 前并发执行 `warmFrontMatterFonts`、`warmArticleFonts` 与 `preloadArticleImageAspectRatios`；
   - `splitHorizontalArticleBlocks` 消费真实 `ImageAspectRatioMap` 计算精确图文高度，并以 `measureRichHorizontalLines` 按每个 run 的真实字号、字重与字体测量折行；
   - `splitVerticalArticleBlocks` 跨页切分段落时复用 `buildSplitParagraphBlock`，保留 `runs`、`color`、`fontSizePx`、`fontFamily` 与引用标记。
3. **补齐谱文样式保真与出版级块样式**（`bookArticleBlocks.ts`、`pdfArticleTocRenderer.ts`）：
   - 完整解析并往返序列化 `align: 'justify'`、`indentEm`（显式 `text-indent`）、块级 `color`、`listMarker` 与 `listDepth`；
   - `drawRichHorizontalTextBlock` 实现中文两端对齐（非硬换行且余量合理时均匀分配字距，且保留 `left`/`justify` 首行缩进）；
   - 引用块（`blockquote`）采用暖纸底纹（`rgba(155, 138, 114, 0.08)`）+ 朱砂墨线左栏（`#8f3a2b`），列表项采用规范悬挂缩进；竖排模式升级为 `drawRichVerticalTextBlock` 支持逐 run 样式绘制。
4. **单篇打印 PDF 自适应谱书纸张**（`articleBookLayout.ts`、`articlePdfExport.ts`）：
   - `ArticleSheetSpec` 透出 `paperWidthMm` / `paperHeightMm`，`buildVectorPrintDocumentHtml` 按实际纸张毫米尺寸生成 `@page` 尺寸与动态 `printZoom`（A4 默认保持 `size: A4 portrait` 与 `1.1005` 向后兼容）。

## 后果

- **正面**：成书 PDF 与单篇打印 PDF 均按物理纸张比例与真实图文尺寸分页，且富文本样式（两端对齐、字号、字体、颜色、首行缩进、引用块、列表、竖排样式）完整保真。
- **权衡**：成书 PDF 导出前增加了图片宽高比与正文字体的并发预加载阶段（字体预热设 1200ms 上限、图片并行加载并容错回退 4:3），在弱网下不会阻塞导出。

## Rev 2（2026-12-19）：96dpi 物理画布与国标字号精确收敛

- **根因定位**：
  1. 谱文编辑器固定 `720px` 纸宽，却沿用 96dpi（`1pt = 4/3px`，A4 应为 `794px`）定义中文字号（二号 `29px`、四号 `19px`），导致 210mm 纸上编辑器视觉字号偏大为 `23.98pt / 15.71pt`，且按 `paperWidthMm / 720` 换算后将 PDF 显式字号也放大为 `24.22pt / 15.46pt`；
  2. 工具栏选中默认字号时调用 `unsetFontSize()`，存盘为裸 `<h1>` / `<p>`，在成书 PDF 中被 `density`（`compact 12pt / standard 14.25pt / loose 16pt`）覆盖，偏离国标 `22pt / 14pt`。
- **修订决策**：
  1. `articleBookLayout.ts` 将编辑器纸张画布改为真实 96dpi 物理像素宽（`widthMm * 96 / 25.4`：A4/大16开=`794px`、185mm=`699px`），古典版心轨宽与内边距与 `computePageContentBox` 保持同一毫米比例；
  2. `bookTypesettingSpec.ts` 新增 `GB_CSS_PX_TO_PT` 精确国标映射表（`29px→22pt`、`21px→16pt`、`20px→15pt`、`19px→14pt`），并将 `PDF_TYPOGRAPHY_PT.article` 收口为精确国标 `h1: 22`、`h2: 16`、`h3: 15`、`bodyCompact/bodyStandard/bodyLoose: 14`（`density` 在谱文页仅调节行距 `1.4 / 1.5 / 1.75`，不篡改四号正文字号）。

## Rev 3（2026-12-22）：谱文编辑器奇偶页真源版式与逐页 Float 占位槽

- **根因定位**：
  1. 谱文编辑器旧版 `resolveArticlePageFramePadding` 为避免单列 ProseMirror 文字撞上偶数页版心，强行偏移偶数页外框，导致偶数页左右边距严重失真、`style_3` / `none` 不镜像；若改为对奇偶页 `contentBox` 取交集（`max(left, right)`），虽消除了外框畸变，却在每页版心侧留下 `62–68px` 死空白且正文列宽缩窄 ~14%（如线装 `497px → 429px`），导致编辑器实时分页与预览/PDF 脱节；
  2. `tongzi_center`（筒子页-居中）在编辑器硬编码 `mirrorCenterTongzi: false`（预览/PDF 为 `true`），半版心落在了外侧而非内侧中缝；
  3. `BanxinPageOverlay.tsx` 遗留的竖排分支仅硬编码渲染单页 `pageNo: 1, banxinSide: 'left'`，未按多页叠排交替奇偶版式。
- **修订决策**：
  1. **奇偶页双侧真源几何（`chromeGeometryBySide`）**：`resolveArticleSheetSpec` 同时以 `mirrorCenterTongzi: true` 调用 `resolvePageChromeGeometry('left')` 与 `resolvePageChromeGeometry('right')`，`resolveArticlePageFramePadding(spec, banxinSide)` 直接透出对应侧物理 `marginTopPx / marginRightPx / marginBottomPx / marginLeftPx`，编辑器外框、装订边距与版心 100% 同源于在线预览（`CompiledPageRenderer`）与 PDF（`pdfChromeRenderer`）；
  2. **并集外边距 + 逐页奇偶 CSS Float 占位槽（`articleBookLayout.ts`、`StablePaginationPlus.ts`、`puwen-prose.css`）**：
     - ProseMirror 外容器左右边距设为奇偶页 `contentBox` 的**并集**（`marginLeft = min(oddLeft, evenLeft)`，`marginRight = min(oddRight, evenRight)`）；
     - `StablePaginationPlus` 将 `.rm-first-page-header` 置于 `#pages` 之前，并在每页 `.rm-page-break` 内按页码奇偶性注入精确宽度 `oddExtraMargin*` / `evenExtraMargin*`、高度 `contentHeight` 的左/右透明 `float` 占位槽；
     - 奇偶页实际可用文本列宽 1:1 等于 `computePageContentBox().w`（线装 `497px`、精装 `582px`），正文距版心精确等于 `contentPadPx`（约 `15–17px`），跨页长段落自动随下一页 float 平移对齐，实时分页与预览/PDF 完全一致；`blockquote` 与 `hr` 设为 `display: flow-root` 防止底纹延伸进占位槽；
  3. **竖排全宽与横/竖排逐页收敛（`articleVerticalLayout.ts`、`BanxinPageOverlay.tsx`、`WordEditorStage.tsx`）**：竖排模式恢复真实单页物理宽度 `chromeGeometry.contentBox.w`；`resolveArticleOverlayChromeSpec` 统一开启 `mirrorCenterTongzi: true`；`BanxinPageOverlay` 统一按逐页叠排交替奇偶版式渲染。
