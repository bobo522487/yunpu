# ADR-0131: 谱书 PDF 谱文页眉、图片尺寸与富文本样式三端对齐

- **状态**: Accepted
- **日期**: 2026-12-19
- **关联**: ADR-0114, ADR-0124, ADR-0126, ADR-0128, ADR-0130

## 背景

在完成谱文编辑器页边距与 5 套页眉同步（ADR-0128）以及 GB/T 标准字号与黑体标题规范（ADR-0130）后，导出 PDF 时的谱文页面仍与谱文编辑器及网页预览存在三类明显视觉割裂：

1. **页眉外框不一致**：`pdfChromeRenderer.ts` 中「古典一（`style_1`）」仅绘制裸字加独立小鱼尾，精装模式下底部还退化为实心黑条，且中段页码输出 `第一页` 而非紧凑版心页码 `〇〇一`；「现代单线（`style_3`）」使用深红 `#8b1e1e` 2px 粗线且忽略 `layout.borderStyle` 外边框。
2. **图片尺寸与对齐失真**：`tiptap-image-plus` 写入的 `flex-start` / `flex-end` 对齐未被 `parseAlignFromAttrs` 识别；`pdfArticleTocRenderer.ts` 将横向图片高度硬截断在 `rect.w * 0.72`（竖图无论宽度设置多大均被压扁），竖排图片额外乘以 `0.6` 系数；`CompiledPageBody.tsx` 对图片施加了 `max-h-[260px]` 硬上限并强制所有 `<figure>` 居中。
3. **富文本样式与默认字号丢失**：`PDF_TYPOGRAPHY_PT.article` 停留在旧版 12pt/16pt/14pt/13pt 体系，未对齐 ADR-0130 的编辑器默认字号；空段留白（`<p></p>` / `<p><br></p>`）被直接丢弃；删除线、荧光底色、行内批注（`data-annotation-mode`）以及列表项、表格单元格、图文混排段落中的行内样式均在解析阶段被剥离；竖排正文忽略字号、字体与引用样式。

## 决策

1. **PDF 页眉与编辑器 / 网页预览 1:1 对齐**（`pdfChromeRenderer.ts`、`bookTypesettingSpec.ts`）：
   - `style_1`（古典一）：统一采用上下鱼尾六角框（黑鱼尾为实心墨底 `#111827` 内嵌白色六角切口多边形，白鱼尾为白底上下墨线加细描边六角框）包裹顶部书名与底部堂号；中段底部页码统一使用紧凑 `chrome.pageCode` 与 `banxinSongFont`。
   - `style_2`（古典二）：保持上下对向双黑鱼尾与黑口横杠，中段页码与堂号统一使用 `chrome.pageCode` 与 `banxinSongFont`。
   - `style_3`（现代单线）：复用统一 `drawOuterFrame` 遵循 `layout.borderStyle` 外边框，页眉分隔线改为中性淡墨 `#b8b0a4` 1.2px 细线，并与 `computePageContentBox` 共享内缩几何公式。
   - 保留双面印刷左右页镜像（`banxinSide`）。

2. **图片宽比与对齐全链路保真**（`bookArticleBlocks.ts`、`bookArticleSplitter.ts`、`pdfArticleTocRenderer.ts`、`CompiledPageBody.tsx`）：
   - `parseAlignFromAttrs` 支持 `flex-start` → `left`、`flex-end` → `right` 与 `justify-content`。
   - 移除 `drawArticleImageBlock` 的 `rect.w * 0.72` 高度硬截断，仅以当前页剩余可用高度 `availH - capH` 封顶；移除竖排图片 `* 0.6` 缩放系数；分页估算同步放大图片高度上限以避免底端挤压。
   - `CompiledPageBody.tsx` 移除 `[&_img]:max-h-[260px]` 硬上限，并按 `figure[data-align='left'|'right']` 精确对齐。

3. **富文本样式全量保真与 GB/T 默认字号对齐**（`bookTypesettingSpec.ts`、`bookArticleBlocks.ts`、`bookArticleSplitter.ts`、`pdfArticleTocRenderer.ts`）：
   - 将 `PDF_TYPOGRAPHY_PT.article` 对齐至 ADR-0130 编辑器默认字号体系（`pageTitle: 22pt`, `h1: 21.75pt`, `h2: 15.75pt`, `h3: 15pt`, `bodyCompact: 12pt`, `bodyStandard: 14.25pt`, `bodyLoose: 16pt`, `author: 12pt`）。
   - 新增 `{ kind: 'spacer' }` 语义块保留空段留白；`ArticleTextRun` 扩展 `strike`、`backgroundColor`、`isAnnotation`，并在段落、列表项、表格单元格与图文混排中完整保留与绘制。
   - 竖排模式同步支持块级字号、字体、首段样式色/粗斜与引用竖线样式。

## 后果

- 谱文编辑器、网页双页预览与导出 PDF 在页眉形态、默认字号层级、图片宽比对齐及常见富文本样式上达到一致。
- 由于默认正文字号从 12pt 调整为 14.25pt（对齐 GB/T 仿宋/宋体 19px），同等字数的谱文在标准密度下的自动分页数会略有增加，与编辑器分页结果更贴近。
