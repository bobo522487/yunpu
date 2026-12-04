# ADR-0061: 谱文编辑态视觉重构与编辑/预览排版 1:1 对齐

- **状态**: 已采纳
- **日期**: 2026-12-03
- **涉及范围**: `apps/web/src/features/articles/`

## 背景

在 ADR-0060 落地后，预览态的 PDF 印刷稿已达到理想效果，但编辑态仍存在明显的排版错乱问题：

1. **页缝占位符负边距撑破纸面**：`.puwen-auto-page-break` 使用了 `margin-inline: -34px`（竖排 `-32px`），在纸张缩放或竖排时容易把容器撑歪或产生多余横向滚动。
2. **竖排编辑态横竖混排且溢出纸张**：标题输入框仍保持横排占满顶部，而正文固定 `width: 628px` 未锁定竖排列高，导致竖排文字直接溢出纸张边界。
3. **编辑态与预览态正文 CSS 不一致**：行距（`1.85` vs `1.9`）、段间距（`0.65em 0` vs `0 0 0.75em`）与首行缩进（`2em` vs 无）存在细微偏差，导致同一段文字在编辑和预览中的换行与占高不完全一致。
4. **分页插件未响应尺寸与排向变化**：`BlockPagination` 仅在 `doc.eq` 变化时重新测算，未监听 `ResizeObserver` 和排向切换。

## 决策

1. **零负边距的纯净分页线**：移除 `.puwen-auto-page-break` 的负边距与双层背景盒，改为干净的纸内分页标尺（`border-top: 1px dashed` + 居中「第 X 页 结束 · 第 Y 页」胶囊），不破坏任何容器盒模型。
2. **编辑态竖排整体流**：当 `writingMode === 'vertical'` 时，纸面内容区与标题协同进入 `vertical-rl` 布局（标题位于右侧首列，正文向左列式流淌，锁定纸面列高 `860px`），彻底消除横竖混排与文本溢出。
3. **正文 CSS 100% 同源**：编辑态 `.article-word-prose` 与预览态 `.article-proof-body` 统一采用 `font-size: 16px; line-height: 1.9; p { margin: 0 0 0.75em; text-indent: 2em; }`。
4. **补充分页重算信号**：`BlockPagination` 通过 `ResizeObserver` 与排向变更立即重新测高，保证编辑区页数、右侧页卡与 PDF 预览始终严格一致。
