# ADR-0133: 谱文编辑器图片自动分页防振荡熔断与 PDF 图注/行内字号保真

- **状态**: Accepted
- **日期**: 2026-12-19
- **关联**: ADR-0063, ADR-0064, ADR-0128, ADR-0131

## 背景

在谱文编辑器中插入图片（尤其竖图、未设宽大图或文末插图）时，偶发自动分页死循环，表现为整页以 ~60fps 持续闪烁。同时，导出 PDF 时会出现两类视觉异常：
1. 图片下方意外打印出原始文件名（如 `IMG_xxx.jpg`），而谱文编辑器中并无图注；
2. 用户在编辑器中通过行内 mark（`<span style="font-size: ...">`）设置的大字号段落，在 PDF 中行高与基线仍按默认正文字号计算，导致上下行重叠，且图文混排段落会丢弃块级行高/字号。

## 根因

1. **图片高度穿透单页上限**：`tiptap-image-plus` 在容器与 `<img>` 上仅设置了 `max-height: 100%`，因父容器 `.image-plus-wrapper` 只有 `max-height` 而无定高（且 `overflow-y: visible`），竖图在 CSS 下高度封顶失效、撑破单页内容区并顶撞 `PaginationPlus` 浮动分页符 `.breaker`。
2. **分页器 `N ↔ N+1` 振荡与同步钩子放大**：`PaginationPlus` 在 `view.update` 中无滞回保护，每次页数变化均销毁并重建 `[data-rm-pagination]` DOM 树；`useWordPaginationSync.ts` 的 `ResizeObserver` 每次观测到高度变化又将 `refreshCount` 重置为 `0`，使防死循环上限失效。
3. **文件名误入图注**：`WordArticleEditor.tsx` 插入素材库图片时将 `asset.title || fileName` 写入了 `caption`，且 `ArticleImagePlus.ts` 的 `caption.parseHTML` 会 fallback 到 `alt`，而 `tiptap-image-plus` 在编辑器内不渲染图注，导致编辑器不可见但编译预览与 PDF 渲染出文件名。
4. **行内大字号行高未联动**：`pdfArticleTocRenderer.ts` 仅读取 `block.fontSizePx` 计算行高与基线，忽略了 TipTap 实际写在 `block.runs` 内的 `fontSizePx`。

## 决策

1. **编辑器图片单页高度封顶**（`puwen-prose.css`）：对 `.puwen-paginated-stage .rm-with-pagination` 内的 `.image-plus-wrapper` / `.image-plus-container` / `.image-plus-img` 显式施加 `max-height: calc(var(--rm-max-content-child-height, 640px) - 28px)`、`height: auto` 与 `object-fit: contain`，保持存储的 `width` 百分比属性不变。
2. **双层自动分页防振荡熔断**（`StablePaginationPlus.ts`、`useWordPaginationSync.ts`）：
   - 封装 `StablePaginationPlus`（保持扩展名 `PaginationPlus`），在 `filterTransaction` 中引入 `PaginationOscillationGuard`：同一文档状态下若出现 `A → B → A` 往复跳页或超过单次编辑 8 次重排上限，收敛并锁定至 `max(A, B)`，直至下次真实 `docChanged` 或显式 `paginationReset`。
   - `useWordPaginationSync.ts` 移除 `ResizeObserver` 对 `refreshCount` 的清零，增加 `H1 → H2 → H1` 高度回弹锁定，并将并发图片 `load` 事件合并为单帧重排。
3. **插图默认布局稳定与去文件名图注**（`WordArticleEditor.tsx`、`ArticleImagePlus.ts`、`bookArticleBlocks.ts`）：
   - 素材库插入图片默认宽 `60%` 居中、`caption: ''`（仅保留 `alt`），文末插图自动追加空段落避免 `.image-plus-wrapper` 成为裸尾节点。
   - `ArticleImagePlus` 的 `caption.parseHTML` 仅读取 `data-caption`，不再 fallback 至 `alt`；`bookArticleBlocks.ts` 解析裸 `<img>` 时自动过滤原始图片文件名形态的 `data-caption`（兼容已保存的旧文档），显式 `<figcaption>` 照常保留。
4. **PDF 行内字号行高与图文样式补全**（`pdfArticleTocRenderer.ts`、`bookArticleBlocks.ts`）：
   - `pdfArticleTocRenderer.ts` 通过 `resolveEffectiveBlockFontPx` 综合 `block.fontSizePx` 与 `block.runs` 最大字号计算行高与首行缩进，并在 `drawRichHorizontalTextBlock` 中按每行最大 `seg.fontPx` 动态推进基线与行距；
   - `bookArticleBlocks.ts` 支持百分比 `line-height` 并在 `pushTextWithImages` 中透传块级 `lineHeight`/`fontSizePx`/`fontFamily`。

## 后果

- 插入任意尺寸横/竖图、文末插图或缩放图片时不再触发 60fps 分页闪烁。
- 新旧谱文在成书预览与 PDF 中均不再把图片文件名渲染为图注；显式手写图注与全量富文本字号/行高/样式完整保真。
