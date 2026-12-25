# ADR-0189: 谱书内嵌谱文编辑与预览所见即所得对齐

- 状态：已接受
- 日期：2026-12-25
- 关联：[ADR-0134](ADR-0134-article-book-layout-and-print-parity.md)、[ADR-0185](ADR-0185-article-writing-direction-and-vertical-typesetting.md)、[ADR-0188](ADR-0188-book-contextual-edit-preview-workspace.md)

## 背景

在 ADR-0188 将谱书右侧切换为「编辑 | 预览」单态上下文工作台后，选中谱文进行编辑与预览对比时暴露出两类明显不一致：

1. **竖排左侧留空、未撑满页面**：
   - 分页器 `bookArticleSplitter.ts` 对列距使用逐列 `Math.ceil(pFont * Math.max(1.35, m.lineRatio))` 且忽略 `block.lineHeight`，在 ~20 列上产生累计取整漂移并提前断页；
   - 分页器与 PDF 渲染器硬减 `16px` 高度（`box.h - 16`、`box.y + 8`），`CompiledPageBody.tsx` 在物理预览容器额外叠加 `paddingTop: 8px; paddingBottom: 8px`，而编辑器竖排容器为 `padding: 0`；
   - `puwen-prose.css` 在 `.article-word-prose` 上设置了 `text-spacing-trim: space-all`，竖排继承后压缩标点间距，与分栏/PDF 的 `1.08em` 均匀步长不一致；
   - 嵌入编辑器默认固定 `zoomPercent = 125`，未按右侧容器宽度自适应（`page-width`）。
2. **编辑态与预览态分页不一致（横排与竖排均存在）**：
   - 预览与 PDF 在首页标题未被正文首块覆盖时会额外绘制 `article.title` + `article.author`，占用 2–3 竖列或 ~90px 横排高度，而编辑器从未显示该注入标题头；
   - `CompiledPageBody.tsx` 横排预览硬编码 `[&_h1]:text-[29px]`、`[&_h2]:text-[21px]`、`[&_h3]:text-[20px]` 且额外加 `topInsetPx = Math.round(EDITOR_CSS_PX_PER_MM * 2)`，分页器与 PDF 也同样加了 `2mm` 顶部偏移；
   - 内嵌 `WordArticleEditor` 始终从第 1 页与默认奇数版心侧开始，与谱书实际 `startPageNo` / `initialBanxinSide` 不一致。

## 决策

1. **统一横竖排物理度量单一真相源**：
   - 在 `bookTextMeasurer.ts` 新增精确浮点 `computeVerticalColumnPitch(fontPx, lineRatio)`，去除 `Math.ceil` 累计漂移，并暴露 `headingFontFamilies`（`h1`/`h2`/`h3`）。
   - `bookArticleSplitter.ts` 与 `pdfArticleRenderer.ts` 移除竖排 `box.h - 16` / `box.y + 8` 与横排 `2mm` 顶部偏移，改用 `computeVerticalColumnPitch`（段落读取 `block.lineHeight ?? m.lineRatio`）及 `Math.floor((availW - quoteRuleW + 0.5) / stepX)` 浮点容差。
2. **Web 预览与编辑器 CSS 1:1 对齐**：
   - `CompiledPageBody.tsx` 竖排物理预览移除 `8px` 上下内边距并设置 `textSpacingTrim: 'normal'`；横排物理预览移除 `2mm` 顶部偏移；两者统一注入并使用 `--pv-h1/h2/h3-font` 与 `--pv-h1/h2/h3-size` 动态变量。
   - `puwen-prose.css` 在 `.article-word-prose.is-vertical` 显式覆盖 `text-spacing-trim: normal`，并新增 `.puwen-injected-header` 只读标题头样式。
3. **只读注入标题头 Widget（零污染 `contentJson`）**：
   - 新增 TipTap 扩展 `ArticleInjectedHeader.ts`，通过 ProseMirror `Decoration.widget(0, ..., { side: -1, ignoreSelection: true })` 复用 `shouldSuppressArticlePageTitle` 在首页按需渲染只读标题与作者，不修改文档内容。
4. **内嵌编辑器自适应视口与真实页码/版心侧**：
   - `useWordArticleViewport.ts` 新增可选 `defaultFitMode`，嵌入态传 `page-width` 并在 `useLayoutEffect` 首帧同步计算缩放。
   - `BanxinPageOverlay.tsx` 与 `WordEditorStage.tsx` 支持 `startPageNo` 与 `initialBanxinSide`；竖排模式对齐 `chromeGeometryBySide[initialBanxinSide]` 避免压字；横排模式在奇偶翻转时同步交换 `oddExtraMargin*` / `evenExtraMargin*`。
   - `BookContextualEditPane.tsx` 从 `compiledPages` 解析首篇匹配页的真实 `startPageNo` 与 `initialBanxinSide` 传入 `WordArticleEditor`。

## 影响与权衡

- `ArticleInjectedHeader` 仅作视觉装饰渲染，避免向用户原始 `contentJson` 写入冗余标题块。
- `computeVerticalColumnPitch` 使用精确浮点列距，单列误差归零，竖排右侧到左侧填满率显著提升。
- 预留回归验证点：持续关注 `StablePaginationPlus` 与 `Decoration.widget(0)` 共存时是否引发横排高度震荡。
