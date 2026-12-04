# ADR-0063: 引入 tiptap-pagination-plus 实现编辑即预览的真所见即所得分页

- **状态**: 已采纳
- **日期**: 2026-12-04
- **涉及范围**: `apps/web/package.json`、`apps/web/src/features/articles/`

## 背景

1. 评估了 TipTap 官方 `DOCX Editor` 模板与 `Tiptap Pages`，确认其强依赖闭源付费的 Tiptap Pro（Team plan 订阅）及云端 Conversion API，且不支持浏览器本地打印与中式古籍双黑框版心，不适合云谱直接采用。
2. 此前自研的 `BlockPagination.ts` 仅做块级粗测，长段落无法自然拆行，且预览仍通过 `articleProofHtml.ts` 另起一套 DOM 渲染，导致「编辑与预览页数/换行/视觉存在明显落差」。

## 决策

1. **接入 MIT 开源的 `tiptap-pagination-plus@tiptap-v2`**：替换自研 `BlockPagination.ts`，由社区成熟的 ProseMirror 浮动占位分页引擎统一负责自动按高度分页、跨页光标移动、撤销/重做与多页独立白纸呈现（`pageWidth: 720`, `pageHeight: 1020`, `pageGap: 28`, `marginLeft: 96` 为左侧版心与内边距预留精确空间）。
2. **编辑态即所见（100% 同源 DOM）**：在分页画布上同步渲染 `N` 组与 `PaginationPlus` 页数 1:1 对齐的**外围双线版框 + 左侧双黑框鱼尾版心**（自动填充家族谱名、卷次、篇目名、三位汉字页码 `〇〇一`/`〇〇二`…与堂号）。
3. **预览 = 编辑的纯净只读打印态**：点击顶栏正中「预览」不再另起 iframe 重新拼装 HTML，而是直接将当前分页画布切为只读纯净阅读态；点击「打印 / PDF」通过精确 `@media print` 规则直接输出同一套分页书稿，彻底做到 **编辑 === 预览 === 打印 PDF**。
4. **右侧「页面」列表实时绑定真实页数**：通过 `MutationObserver` 监听 `PaginationPlus` 生成的 `.rm-page-break` 节点数量，保证右侧页卡数量、版心页码与中心画布绝对一致，点击精准滚至对应页。
