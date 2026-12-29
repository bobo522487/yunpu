# ADR-0216: 目录格式设置与三级标题层级统一

- **状态**: 已采纳 (Accepted)
- **日期**: 2026-12-29
- **关联**: ADR-0214（家族生成设置 12 项与谱书右侧栏一致）、`BookInlineFamilyLayoutInspector.tsx`、`bookPageScene.ts`、`CompiledPageBody.tsx`、`pdfTocRenderer.ts`

## 背景

在「设置 → 生成设置 → 目录」与「谱书 → 目录」共用面板中，原目录设置仅提供「目录内容」「目录排向」「页码样式」与「字体字号设置（标题 / 章节 / 条目）」，缺少常见的目录排版控制：

1. 无法快速在「纯文本（无前导符）」与「点线（带制表符前导符）」两种视觉形态之间切换，也无法关闭页码或切换前导符线型（点线 / 虚线 / 实线）；
2. 目录条目仅区分两级（`level: 1 | 2`），卷标题、章节标题与章节下子条目未能拆分为清晰的「1级标题 / 2级标题 / 3级标题」，且不支持按级别开关显示与独立设置缩进；
3. 目录面板中单独维护的「字体字号设置」增加了配置冗余，实际应继承全书全局字体与字号配置。

## 决策

### 1. Schema 与规格扩展（向后兼容）

- 在 `packages/shared/src/schemas/books.ts` 的 `BookLayoutOverrideSchema` 与 `FamilyLayoutConfigSchema` 中新增：
  - `tocShowPageNumbers?: boolean`（默认 `true`）；
  - `tocLeaderStyle?: 'none' | 'dotted' | 'dashed' | 'solid'`（默认 `'dotted'`）；
  - `tocLevels?: { level1?: { visible?: boolean; indentMm?: number }; level2?: ...; level3?: ... }`（默认全部显示，缩进分别为 `0mm`、`6.3mm`、`12.7mm`）。
- 原 `tocTypography` 字段在 Schema 层保留为可选字段以兼容历史已存数据，但在目录 UI 面板中移除，目录字体与字号统一继承全局排版配置。
- 在 `apps/web/src/features/books/domain/bookTypesettingSpec.ts` 中提供单一规格解析入口 `resolveTocFormat(layout)` 与固定缩进选项 `TOC_INDENT_OPTIONS_MM = [0, 6.3, 12.7, 16, 20]`。

### 2. 三级标题体系

- 目录页顶部「目录」标题保持独立。
- `TocEntry.level` 扩展为 `1 | 2 | 3`：
  - `1级标题`：卷标题（`volume`）；
  - `2级标题`：章标题或顶层独立条目；
  - `3级标题`：章节下属子条目（`chapterTitle ? 3 : 2`）。
- 场景构建层 `bookPageScene.ts` 依据 `tocFormat.levels[level].visible` 过滤隐藏级别的目录项，并注入每项的 `indentMm`。

### 3. 目录设置面板 UI（NocoDB 统一风格）

在共用的 `BookInlineFamilyLayoutInspector.tsx`（`mode === 'toc'`）中重组为三段：

1. **目录内容**：`有目录` / `无目录`。
2. **格式设置**：
   - 两张并排缩略图卡片：**纯文本** 与 **点线**，与下方「显示制表符前导符」复选框双向同步（点击「纯文本」置 `tocLeaderStyle = 'none'`；点击「点线」开启页码并恢复最近使用的非空前导符，默认 `dotted`）；
   - **显示页码** 复选框（关闭时自动禁用前导符与页码样式）；
   - **显示制表符前导符** 复选框 + 右侧三样式下拉（`...........` 点线 / `---------` 虚线 / `_________` 实线）；
   - 保留 **目录排向**（横排 / 竖排）与 **页码样式**（阿拉伯数字 / 中文数字一〇六 / 中文数字一零六）。
3. **标题级别**：表头为「文档标题 / 缩进」，包含 `1级标题`、`2级标题`、`3级标题` 三行，每行提供显示复选框与 5 档缩进下拉（`0mm` / `6.3mm` / `12.7mm` / `16mm` / `20mm`）。

### 4. Web 实时预览与 PDF 导出双端同步

- **Web 实时预览（`CompiledPageBody.tsx`）**：横排目录通过 `paddingLeft: ${indentMm}mm` 体现缩进，前导符使用 `borderBottom`（`dotted` / `dashed` / `solid`）；竖排目录通过 `paddingTop: ${indentMm}mm` 体现缩进，前导符使用 `borderLeft` 竖向线条；`showPageNumbers === false` 时隐藏页码与前导符。
- **PDF 导出（`pdfTocRenderer.ts`）**：横排与竖排同步应用 `indentMm * pxPerMm`、`showPageNumbers` 与 `setLineDash`（点线 / 虚线 / 实线 / 无前导符），确保所见即所得。

## 影响

- 「设置 → 生成设置 → 目录」与「谱书 → 目录」共享同一组件与规格解析函数，修改任意一项即可实时反映到实时预览与 PDF 导出；
- 历史未配置新字段的家族与谱书自动回落到默认值（显示页码、点线前导符、三级全部显示、缩进 `0mm / 6.3mm / 12.7mm`），无破坏性变更。
