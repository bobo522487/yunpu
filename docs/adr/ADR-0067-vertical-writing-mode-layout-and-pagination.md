# ADR-0067: 古籍竖排（vertical-rl）与上下 A4 分页第一性原理方案

- **状态**: 已采纳（修订 3）
- **日期**: 2026-12-04
- **关联**: ADR-0060, ADR-0063, ADR-0065

## 背景与根因分析

1. **修订 1（横向长卷）**：将 `vertical-rl` 设为水平滚动长卷后，页码虽然存在，但页面变成自右向左水平拼接，不符合用户上下翻阅 A4 纸张的直觉。
2. **修订 2（块级正交流）**：将宿主保持 `horizontal-tb` 而仅给每个 `<p>` 加 `writing-mode: vertical-rl; max-height: 860px` 后，产生两个致命问题：
   - CSS 规范中，正交流子元素（`vertical-rl` 位于 `horizontal-tb` 内）会强制建立独立 BFC，无法绕过 `tiptap-pagination-plus` 的 `.breaker` 浮动占位条，且每段沿垂直 inline 轴拉伸至近整页高度，导致**每一页只塞得下 1~2 段寥寥数十字，左侧 90% 全是空白**；
   - 段落之间变为上下堆叠而非从右向左紧密续排。

## 决策（第一性原理：沿 `vertical-rl` 行内轴的 CSS 多列纵向分页）

在 `writing-mode: vertical-rl` 坐标系中：
- **行内轴（inline axis）= 垂直方向（上 → 下）**
- **块轴（block axis）= 水平方向（右 → 左）**

因此，对 `.article-word-prose.is-vertical` 整体启用 `writing-mode: vertical-rl` + **CSS Multi-column**：
1. **严格对齐 `PAGINATED_SHEET_SPEC`（720×1020px，页间距 28px，步长 1048px）**：
   - 块轴尺寸（单页正文宽）：`width: 582px`（`720 - 96 marginLeft - 42 marginRight`）
   - 行内轴尺寸（单页正文高 / 列宽）：`height: 940px; column-width: 940px; column-count: 1; column-fill: auto; overflow: visible;`（`1020 - 40 topInset - 40 bottomInset`）
   - 列间距：`column-gap: 108px`（`40 bottomInset + 28 pageGap + 40 topInset`）
   - **恒等式**：`column-width (940) + column-gap (108) === pageHeight (1020) + pageGap (28) === 1048px`
2. **原生浏览器排版引擎自动满页续排与跨页折行**：
   - 所有标题、段落、列表、引用在每一页内连续从右向左排满全部 `582px`（约 18~20 竖列、500~600 字），写满后自动无缝折入正下方新一页 A4 纸的右上角（甚至支持超长单段跨页自动断列）；
   - 手动分页符（`.puwen-page-break`）通过 `break-after: column` 直接跳至下一页右上角；
   - 覆盖 `tiptap-pagination-plus` 的空行 `width: 100%` 样式，避免回车空行占满整页宽度。
3. **无损切换与统一纸张渲染**：
   - 切换至竖排时调用 `editor.commands.disablePagination()`（切回横排调用 `enablePagination()`），无需重挂载编辑器；
   - 竖排页数由 `computeVerticalStackedPageCount(root.scrollHeight)` 实时计算，背景层逐页渲染 `720×1020px` 白色 A4 纸张，前景层复用同一套 `BanxinPageOverlay`（双边框 + 鱼尾版心 + `〇〇一 / 〇〇二 / 〇〇三`）；
   - 滚动页码追踪（`scrollTop`）与矢量 PDF 切片打印与横排 100% 统一。

## 后果

- **正面**：单页满排密度与古籍/Word 竖排一致，段落连续右至左衔接，超长段落自动跨页，上下 A4 翻页 + 逐页版心 + 原生 `contenteditable` 跨页光标点击 + 矢量打印全部原生生效，零 DOM 拆分。
- **权衡**：竖排模式需维持 `height: 940px; overflow: visible` 与 `stageRef` 的显式 `minHeight` 同步，由 `MutationObserver` + `ResizeObserver` + TipTap `update` 事件共同保证实时性。
