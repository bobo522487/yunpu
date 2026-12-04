# ADR-0067: 古籍竖排（vertical-rl）与分页引擎轴向解耦方案

- **状态**: 已采纳
- **日期**: 2026-12-04
- **关联**: ADR-0060, ADR-0063, ADR-0065

## 背景

在引入 `tiptap-pagination-plus`（ADR-0063）后，切换至「竖排」模式时出现严重排版错乱：
1. `WordArticleEditor` 直接将 `.is-vertical`（`writing-mode: vertical-rl`）挂在 `editor.view.dom`（即 `.ProseMirror.rm-with-pagination`）上，导致 `tiptap-pagination-plus` 注入的分页占位节点（`.rm-page-break` / `.rm-pagination-gap`）随块级轴旋转到水平方向，页高测算（`scrollHeight`）失效并与纵向叠放的 `BanxinPageOverlay` 严重错位。
2. 段落、标题、列表等样式使用了物理方向外边距（`margin-bottom` / `padding-left`），在 `vertical-rl` 下方向错位。

## 决策

1. **竖排模式旁路 `PaginationPlus`，采用原生古籍通栏竖排画布**
   - 当 `writingMode === 'vertical'` 时，向 `createArticleExtensions` 传入 `withPagination: false`，彻底消除 `PaginationPlus` 的横向占位与内联样式冲突；切换横/竖排时无损保留当前编辑器 JSON 内容。
   - 正文区域固定为古籍单页可用高度（`964px`），使用 `writing-mode: vertical-rl; text-orientation: upright;`，文本从右上角起自上而下成列、自右向左通栏延展；段落、标题、列表、引用在竖排态切换为逻辑方向间距（`margin-inline` / `margin-block`），确保首行缩进（`text-indent: 2em`）与列距符合传统古籍规范。

2. **按单页可用列宽（`582px`）自动计算页数与版心框**
   - 单页可用宽度 `582px`（`720 - 96 - 42`），通过 `ResizeObserver` / `MutationObserver` 监听正文 `scrollWidth` 实时计算竖排总页数 `pageCount = max(1, ceil((scrollWidth - 8) / 582))`。
   - 画布总宽为 `96 + pageCount * 582 + 42`（单页时恰好为标准 `720×1020px`），外层由 `BanxinPageOverlay` 渲染完整双边框与左侧鱼尾版心，多页时每满 `582px` 从右向左绘制浅色虚线分栏页界标尺（第 1 页、第 2 页……），避免正文压住版心且保证光标与选区 100% 原生流畅。

3. **矢量打印按列自右向左切分为独立 A4 页**
   - `printPaginatedStageVector` 支持 `writingMode: 'vertical'`，打印时按 `pageIndex = 0 .. pageCount - 1` 从右向左每 `582px` 切出独立视口并分别套用当页 `BanxinPageOverlay`（页码 `〇〇一`、`〇〇二`……）输出标准 A4 矢量 PDF。

## 后果

- **正面**：横排继续享受 `tiptap-pagination-plus` 自动跨页，竖排彻底恢复真实线装古籍通栏体验，编辑、预览与矢量打印三态完全一致。
- **权衡**：切换横排/竖排会重新初始化 TipTap 实例以挂卸载 `PaginationPlus`（内容通过内存快照无缝保留），属于低频显式操作，用户无感知。
