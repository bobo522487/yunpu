# ADR-0126: 版式设置极简「版式范例」双页预览、扁平预设卡与筒子页页眉体系

- **Status**: Accepted
- **Date**: 2026-12-19
- **Supersedes (partially)**: ADR-0125 (right-side preview chrome & 3-option header list)

## Context

在 ADR-0125 完成双页谱书预览与「通用 / 检索表」分栏后，版式设置页面仍有三处明显的可用性与排版还原短板：

1. **右侧留白过多**：顶部工具栏、开本徽章、3 个对页 Tab 按钮、放大按钮与底部状态栏占据了大量纵向空间，压缩了核心双页谱书的显示比例；
2. **左侧版式卡片偏长**：每张卡片内嵌 3 行说明文案与较大线框图，导致左栏视觉冗长；
3. **详细设置分类顺序与古谱页眉覆盖不足**：「检索表」排在末尾、页眉分类仍称「谱眉」，且页眉仅含 3 种样式，缺少传统古谱高频使用的**古典二（双黑鱼尾对向夹排）**、**筒子页（外书口对折半裁）**与**筒子页-居中（中缝合页完整版心）**。

## Decision

1. **右侧极简「版式范例」双页预览（`BookLayoutStep.tsx`）**：
   - 移除顶部工具栏、开本/尺寸徽章、对页 Tab 胶囊、`放大`按钮及弹窗，以及底部状态摘要与页码栏；
   - 采用紧凑三层布局：顶部「版式范例」标题 + 中部铺满可视区的纯白双页黑框（框内左右悬浮半透明深灰圆形 `<` / `>` 翻页箭头）+ 底部一行当前版式说明（`activePreset.description`）；
   - 保留中栏 Tab 切换自动联翻（通用/检索表 -> 第 1 对页，页眉/谱系 -> 第 2 对页，行传 -> 第 3 对页）。
2. **左侧扁平化版式卡片（`BookLayoutStep.tsx`）**：
   - 保持 `w-full lg:w-[216px]` 与 `grid-cols-3 lg:grid-cols-1` 响应式结构，移除卡片内 3 行描述段落（已下沉到右侧预览底部），缩小线框图至 `22×28px` 并收紧内边距（`px-2.5 py-2`），卡片高度压缩至约 56–60px。
3. **中栏 Tab 重排、改名与 5 种页眉样式（`BookLayoutSettingsPanel.tsx` / `enums.ts` / `banxinChromeModel.ts` / `CompiledPageRenderer.tsx` / `pdfChromeRenderer.ts`）**：
   - Tab 顺序调整为：**通用 | 页眉 | 检索表 | 谱系 | 行传**，「谱眉」统一更名为「页眉」；
   - 扩展 `BOOK_HEADER_STYLES` 为 `["style_1", "style_2", "style_3", "tongzi", "tongzi_center"]` 并同步 OpenAPI 契约与生成类型：
     - `style_1`（古典一）：黑鱼尾完整外版心；
     - `style_2`（古典二）：升级为上下对向双实心黑鱼尾夹排支系/卷次名；
     - `tongzi`（筒子页）：外书口窄半栏以折边为轴半裁超大书名、双黑鱼尾与堂号，中段保留可读篇名与页码；
     - `tongzi_center`（筒子页-居中）：半版心置于内侧书脊边，双页摊开时在中缝无缝拼合为完整黑鱼尾版心；
     - `style_3`（现代单线）：顶栏单线页眉；
   - 网页渲染器（`CompiledPageRenderer.tsx`）与 PDF Canvas 渲染器（`pdfChromeRenderer.ts`）共用 `banxinChromeModel.ts` 统一决策，确保所见即所得。

## Consequences

- 右侧双页谱书可视面积显著增大，用户调整页眉、检索表、吊线图或行传设置时可读性更高；
- 历史存档中的 `style_1` / `style_2` / `style_3` 完全向后兼容，`su` 预设同步升级为 `style_2` 双黑鱼尾；
- `GLOSSARY.md` 与 `BookLayoutStep.test.ts` / `banxinChromeModel.test.ts` 同步更新以锁定新结构与 5 种页眉样式。
