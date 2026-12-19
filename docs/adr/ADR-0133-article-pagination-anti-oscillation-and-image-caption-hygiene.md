# ADR-0133: 谱文编辑器图片自动分页防振荡熔断与 PDF 图注/行内字号保真

- **状态**: Accepted (Rev 2)
- **日期**: 2026-12-19
- **关联**: ADR-0063, ADR-0064, ADR-0128, ADR-0131

## 背景

在谱文编辑器中插入图片（尤其竖图、未设宽大图或文末插图）时，偶发自动分页死循环，表现为整页以 ~60fps 持续闪烁。同时，导出 PDF 时会出现两类视觉异常：
1. 图片下方意外打印出原始文件名（如 `IMG_xxx.jpg`），而谱文编辑器中并无图注；
2. 用户在编辑器中通过行内 mark（`<span style="font-size: ...">`）设置的大字号段落，在 PDF 中行高与基线仍按默认正文字号计算，导致上下行重叠，且图文混排段落会丢弃块级行高/字号。

## 根因

1. **图片高度穿透单页上限**：`tiptap-image-plus` 在容器与 `<img>` 上仅设置了 `max-height: 100%`，因父容器 `.image-plus-wrapper` 只有 `max-height` 而无定高（且 `overflow-y: visible`），竖图在 CSS 下高度封顶失效、撑破单页内容区并顶撞 `PaginationPlus` 浮动分页符 `.breaker`。
2. **上游 `tiptap-pagination-plus` 缩页 off-by-one 与 CSS `zoom` 错配（Rev 2 根因确认）**：
   - 上游 `PaginationPlus.js` 在 `calculatePageCount` 中统计位于末尾元素下方的 `.breaker` 数量 `removePage` 时，把有内容的最后一页自带的 `.breaker` 也计入，却直接返回 `currentPageCount - removePage`（正确应为 `currentPageCount - (removePage - 1)`），导致只要出现 1 页空白页（如 3 页停在第 2 页），直接缩回 `1` 页再扩回 `3` 页，陷入 `1 ↔ 3` 死循环；
   - 编辑器默认缩放为 `125%`（CSS `zoom: 1.25`），`getBoundingClientRect()` 返回放大后像素，而 `pageContentAreaHeight` 是未缩放逻辑像素，导致插图后 `lastPageGap` 被虚高 1.25 倍并多加页，直接触发上述 `1 ↔ 3` 振荡；
   - 上游 `state.apply` 在每次点击、移动光标等非分页事务中均重新执行算页并重建 `[data-rm-pagination]` DOM，仅靠外层 `filterTransaction` 无法阻断选区事务触发的闪烁。
3. **同步钩子放大**：`useWordPaginationSync.ts` 的 `ResizeObserver` 每次观测到高度变化曾将 `refreshCount` 重置为 `0`，使防死循环上限失效。
4. **文件名误入图注**：`WordArticleEditor.tsx` 插入素材库图片时将 `asset.title || fileName` 写入了 `caption`，且 `ArticleImagePlus.ts` 的 `caption.parseHTML` 会 fallback 到 `alt`，而 `tiptap-image-plus` 在编辑器内不渲染图注，导致编辑器不可见但编译预览与 PDF 渲染出文件名。
5. **行内大字号行高未联动**：`pdfArticleTocRenderer.ts` 仅读取 `block.fontSizePx` 计算行高与基线，忽略了 TipTap 实际写在 `block.runs` 内的 `fontSizePx`。

## 决策

1. **编辑器图片单页高度封顶**（`puwen-prose.css`）：对 `.puwen-paginated-stage .rm-with-pagination` 内的 `.image-plus-wrapper` / `.image-plus-container` / `.image-plus-img` 以及历史 `.puwen-figure` / `.puwen-figure img` 显式施加单页 `max-height`、`height: auto` 与 `object-fit: contain`，保持存储的 `width` 百分比属性不变。
2. **接管核心分页插件 + 双层防振荡熔断（Rev 2）**（`StablePaginationPlus.ts`、`useWordPaginationSync.ts`）：
   - `StablePaginationPlus`（保持扩展名 `PaginationPlus`、全部命令、CSS 变量与 `brDecoration` 插件）直接替换上游 `pagination` ProseMirror 插件，内置 `computeNextPageCount`：
     - **与 CSS `zoom` 解耦**：通过 `editorDom.getBoundingClientRect().width / editorDom.offsetWidth` 计算实际视觉缩放比，所有 `getBoundingClientRect()` 差值先换算为逻辑像素再与 `pageContentAreaHeight` 比较，并加入 2px 亚像素容差；
     - **修复缩页 off-by-one**：可移除空白页数为 `Math.max(0, breakersBelowContent - 1)`，永不误删有内容的最后一页；
     - **选区事务零重排**：`state.apply` 仅在显式目标页数变更或版式配置变更时重建分页装饰；选区/点击/聚焦事务直接复用原 `DecorationSet`，严禁触发 DOM 重建。
   - 保留 `PaginationOscillationGuard` 滞回熔断器（`A → B → A` 收敛至 `max(A, B)` 锁定）作为兜底；`useWordPaginationSync.ts` 不再在 `ResizeObserver` 中清零 `refreshCount`，保留高度回弹锁定与并发图片 `load` 单帧合并。
3. **插图默认布局稳定与去文件名图注**（`WordArticleEditor.tsx`、`ArticleImagePlus.ts`、`bookArticleBlocks.ts`）：
   - 素材库插入图片默认宽 `60%` 居中、`caption: ''`（仅保留 `alt`），文末插图自动追加空段落避免 `.image-plus-wrapper` 成为裸尾节点。
   - `ArticleImagePlus` 的 `caption.parseHTML` 仅读取 `data-caption`，不再 fallback 至 `alt`；`bookArticleBlocks.ts` 解析裸 `<img>` 时自动过滤原始图片文件名形态的 `data-caption`（兼容已保存的旧文档），显式 `<figcaption>` 照常保留。
4. **PDF 行内字号行高与图文样式补全**（`pdfArticleTocRenderer.ts`、`bookArticleBlocks.ts`）：
   - `pdfArticleTocRenderer.ts` 通过 `resolveEffectiveBlockFontPx` 综合 `block.fontSizePx` 与 `block.runs` 最大字号计算行高与首行缩进，并在 `drawRichHorizontalTextBlock` 中按每行最大 `seg.fontPx` 动态推进基线与行距；
   - `bookArticleBlocks.ts` 支持百分比 `line-height` 并在 `pushTextWithImages` 中透传块级 `lineHeight`/`fontSizePx`/`fontFamily`。

## 后果

- 在默认 `125%` 缩放及任意缩放比下插入/缩放横竖图、删图缩页、点击移动光标，分页数均单步收敛、不再发生 `1 ↔ 3` 或 `N ↔ N+1` 闪烁。
- 确立两条长期架构约束：分页 DOM 测量必须与 CSS `zoom` 解耦；严禁在选区/点击事务中重建分页装饰。
- 新旧谱文在成书预览与 PDF 中均不再把图片文件名渲染为图注；显式手写图注与全量富文本字号/行高/样式完整保真。
