# ADR-0124: 谱文编辑器与谱书 PDF 统一排版比例与富文本保真（修订 ADR-0111 / ADR-0114）

- **状态**: 已采纳
- **日期**: 2026-12-19
- **关联**: ADR-0063, ADR-0111, ADR-0113, ADR-0114

## 背景

ADR-0111 将谱文编辑器默认正文设为 `22px`（行高 `1.85`）、H1/H2/H3 设为 `36 / 30 / 26px`，同时在谱书编译阶段通过 `normalizeBookArticleHtml` 剥离全部内联 `font-size`、`line-height`、`font-family`，并将正文拍平为纯文本以 `12pt`（行高 `1.5×`）重排。实际使用中，用户在谱文编辑器看到的字号、行距、加粗/斜体/下划线/颜色、引用块及手动分页符与生成的谱书 PDF 存在明显落差，违背「编辑器所见即 PDF 所得」的预期。

## 决策

1. **统一单一物理排版比例（编辑器默认字号对齐谱书 PDF，屏幕阅读改由缩放承接）**：
   - 谱文编辑器默认字阶调整为与谱书标准物理 `pt` 一致的 `96dpi` 像素值：正文 `16px`（`12pt`）/ 行高 `1.5` / 段距 `0.4em`，H1/H2/H3 为 `21 / 19 / 17px`（`16 / 14 / 13pt`）。
   - 编辑器默认视图缩放设为 `125%`（屏幕视觉等效 `20px`），兼顾老年编委阅读舒适度与纸面物理排版 1:1 比例。
2. **谱书成书链路不再剥离谱文排版样式**：
   - `normalizeBookArticleHtml` 保留用户在谱文编辑器中主动设置的 `font-size`、`line-height`、`font-family`、`color`、`text-align` 等样式；粘贴外部脏 HTML 仍由编辑器 `transformPastedHTML` 清洗。
   - `bookArticleBlocks` 升级支持行内 `ArticleTextRun`（`bold`、`italic`、`underline`、`color`、`fontSizePx`、`fontFamily`）、块级 `lineHeight`/`fontSizePx`/`fontFamily`/`isQuote` 以及手动分页符 `pageBreak` 节点，并在 `articleBlocksToHtml` 完整往返。
3. **分页器、网页预览与 Canvas PDF 三端同源渲染**：
   - `bookArticleSplitter` 与 `pdfArticleTocRenderer` 均按 `px * 0.75 → pt` 换算编辑器自定义字号、遵循自定义行距与引用块缩进，遇到手动 `pageBreak` 立即强制换页且不输出「分页符」占位条。
   - `CompiledPageBody` 同步补充 `blockquote` 样式，保证谱文编辑器、谱书预览与谱书 PDF 三端视觉一致。

## 后果

- **正面**：用户在谱文编辑器中看到的字号、行距、富文本样式、引用块与手动分页在谱书预览和 PDF 中均得到保留，A4 标准版式下分页与编辑器高度一致。
- **权衡**：同一篇谱文编入 16 开或线装等非 A4 开本时，仍会按目标开本版心宽度自动重排折行，但保留全部字号、行距、富文本样式、图片宽度与手动分页符。
