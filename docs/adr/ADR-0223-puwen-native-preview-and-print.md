# ADR-0223: 独立谱文编辑器原地原生只读预览与浏览器原生打印

- **状态**: 已采纳
- **日期**: 2026-12-30
- **关联 ADR**: ADR-0135, ADR-0219, ADR-0220

## 背景

独立谱文编辑器（`WordArticleEditor`）此前在顶部栏提供了「预览」和「PDF」两个动作，均桥接到谱书切片排印管线（`compileTypesetSlice` → `/book-reader/slice` 及 `downloadTypesetSlicePdf` → `bookPdfGenerator`）。这导致两个问题：

1. 独立谱文的写作心智被谱书概念入侵：预览与 PDF 自动套用谱书名、眉名、卷次、版心、页码、眉批、堂号与校样水印，与编辑器纯白纸所见即所得不一致。
2. 谱文编辑器内部本已具备 TipTap 原生只读态（`viewMode === 'preview'` / `editable: false`）和 `@media print` 样式基础，额外跳转切片阅读器和走 Canvas PDF 生成器增加了多余链路。

## 决策

1. **Q1 原地原生只读预览**：谱文编辑器「预览」改为当前页原地切换 `viewMode = 'preview'`（复用 TipTap `editable: false`），隐藏工具栏、大纲抽屉与编辑态控件，与编辑态共享纯白纸分页排版；不再调用 `compileTypesetSlice` 或打开 `/book-reader/slice`。
2. **Q2 浏览器原生打印**：原「PDF」按钮改名为「打印」（打印机图标），直接调用 `window.print()`（用户可在系统打印对话框打印或另存 PDF），配合纯净 `@media print` 样式隐藏应用侧边栏、顶栏、工具栏、大纲、缩放胶囊与版心覆层，彻底剥离所有谱书信息。
3. **Q3 严格所见即所得**：编辑、预览、打印三态严格一致，不额外注入篇名标题、作者或日期。
4. **Q4 作用域隔离**：仅改动独立谱文编辑器（`WordArticleEditor` / `ArticleHeaderControls`），不改动谱书工作台自身的成书 PDF 导出与切片阅读器（`/book-reader/slice` 仍保留供谱书使用）。
5. **Q5 动态 `@page` 规则**：原生打印时 `@page` 的纸张尺寸、方向与四边页边距严格由当前谱文自身的 `pageSetup` 动态注入 `<style id="yunpu-article-print-page-style">`（`buildArticlePrintPageCss`），不读取、不回退任何谱书设置；`puwen-prose.css` 移除写死的 `@page` 默认值以免覆盖动态注入。
6. **Q6 顶部栏精简**：进入原生预览后，顶部栏仅保留「返回编辑」和「打印」；编辑态顶部栏保留直达「预览」与「打印」按钮。
7. **Q7 冗余导出与死代码清理**：右上角「⋮ 更多 → 导出为」移除调用谱书 PDF 生成器的 `PDF 排版稿 (.pdf)`（保留 Markdown / HTML）；删除无生产引用的 `apps/web/src/features/articles/domain/articleProofHtml.ts` 及其孤立单测 `articleProofHtml.test.ts`，清理 `articlePagination.ts` 中的过期注释引用。

## 后果

- 独立谱文编辑器与谱书排印管线职责边界清晰，写作→预览→打印/另存 PDF 形成零谱书依赖的原生闭环。
- 谱书工作台的 `/book-reader/slice` 切片预览与 `bookPdfGenerator` 成书 PDF 导出完全不受影响。
- `GLOSSARY.md` 中既有「排印切片」「电子版 PDF」「印刷级 PDF」词条仍准确描述谱书管线，无需修改术语定义。
