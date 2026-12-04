# ADR-0067: 古籍竖排（vertical-rl）与上下分页统一方案

- **状态**: 已采纳（修订版）
- **日期**: 2026-12-04
- **关联**: ADR-0060, ADR-0063, ADR-0065

## 背景

此前将 `writing-mode: vertical-rl` 直接挂在 `editor.view.dom`（`.ProseMirror.rm-with-pagination`）上时，会导致 `tiptap-pagination-plus` 轴向错乱；而若改为横向自右向左展宽单张长卷，又与用户预期的「上下一页一页翻阅（每页独立 `720×1020px` 纸张与独立版心页码）」不符。

## 决策

**纸张级保持上下分页（`horizontal-tb`），块级正文内部启用古籍竖排（`vertical-rl`）**：

1. **宿主容器保持 `writing-mode: horizontal-tb`**
   - `.article-word-prose.is-vertical` 自身保持 `horizontal-tb`，横排与竖排共用同一套 `tiptap-pagination-plus` 上下分页引擎（每页固定 `720×1020px`，页间距 `28px`）与 `BanxinPageOverlay`（每页独立双边框、鱼尾版心与繁体页码 `〇〇一`、`〇〇二`、`〇〇三`）。
   - 横排与竖排切换无需重新挂载编辑器，零闪烁即时生效。

2. **每个正文块内部采用 `writing-mode: vertical-rl`**
   - 对 `.article-word-prose.is-vertical` 下的直接子块（`p`、`h1`–`h3`、`blockquote`、`ul`、`ol`）应用 `writing-mode: vertical-rl; text-orientation: upright; width: 100%; max-height: 860px;`（严格小于单页可用高度 `940px`），使每段文字在纸张内自上而下成列、自右向左排布，超出单页高度时由 `tiptap-pagination-plus` 自动推入下一页，实现真正的**上下分页 + 页内古籍竖排**。

3. **滚动页码与矢量打印完全统一**
   - 底部状态栏 `页面: X/Y` 统一按 `scrollTop` 实时联动；矢量打印统一按上下 A4 视口切片，编辑、预览与打印 100% 一致。

## 后果

- **正面**：上下翻页直觉统一，零横向滚动条，每页独立版心页码，横/竖排切换 0ms 无损即时响应。
- **权衡**：极短段落之间会按块自上而下排布，而非跨段横向拼接为单一长卷，换取与 `tiptap-pagination-plus` 的 100% 原生上下分页兼容。
