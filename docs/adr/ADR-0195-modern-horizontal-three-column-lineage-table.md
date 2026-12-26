---
status: accepted
---

# ADR-0195: 现代横排三列世系表（`modern_table`）与配偶独立成行规范

- **日期**: 2026-12-26（同日 v2 修订为无表头三列 + 配偶独立成行；v3 修订为夫妻第 1 列不分栏 + 肖像移至谱名正下方 + 修复 `avatarKey` 媒体地址解析）
- **关联**: ADR-0182、ADR-0192、ADR-0193、`GLOSSARY.md`

## Context

在 ADR-0192 / ADR-0193 落地 5 套标准 4 字体例后，「现代横排（`modern_horizontal`）」与「苏式横排（`su_horizontal`）」在世系表层均落入无格线流式骨架 `modern_horizontal_flow`。现代精装横排家谱中，更清晰易读的版式是**无表头三列深墨细线表格**，并支持配偶独立成行、姓名下回指世系图页码与右侧立式人像照片。

## Decision

1. **扩展正交世系表样式枚举（零 SQL migration）**
   - `BOOK_REGISTER_STYLES` 扩展为 `['euler_grid', 'flow', 'modern_table']`，同步更新 `contracts/openapi.json` 及 Web / 小程序生成类型；
   - `RegisterLayoutKind` 新增 `'modern_horizontal_table'`：当 `registerStyle === 'modern_table'` 且 `registerDirection === 'horizontal'` 时解析为三列表格，竖排时回退 `su_vertical_flow`；
   - 「现代横排（`modern_horizontal`）」预设采用 `registerStyle: 'modern_table'` 与默认 `generationTitleBorderStyle: 'style_1'`（黑底白字圆角双线牌匾，用户可在设置中自由切换 `none` 或 `style_2`–`style_8`）；「苏式横排（`su_horizontal`）」保持 `registerStyle: 'flow'`；
   - 存量 `lineageStyle: 'modern_double'` 且 `registerStyle: 'flow'` 的家族配置在 `modernDoubleStrategy.normalizeLayout()` 中无损升级为 `'modern_table'`。

2. **三列表格几何与排版规范（Web 预览 / PDF 矢量 / 分页估算三端一致）**
   - **无表头深墨细线框**：不设三列表头行，最外层及单元格采用深墨色 `1px` 实线（`#1c1815`），表格直接由通栏世次牌匾行起头；
   - **世次通栏行**：横跨三列无内部竖线，复用 `GenerationTitlePlaque` / `drawPdfGenerationTitlePlaque`，文字采用简洁的 `一世`、`二世`（不带「第」字）；
   - **三列比例与双居中**：按 **`12% : 16% : 72%`** 分配，第一、二列均**水平与垂直双居中**：
     - **第一列（身份/排行 · 夫妻不分栏）**：主脉族人与其紧随的独立配偶行在第一列跨行合并（DOM 使用 `rowSpan`，PDF 跳过第一列内部横线），垂直居中显示始祖或 `{父名}\n{排行}`（如 `宝强\n长子`）；若因跨页拆分导致配偶行落在下一页首行，则自动回退展示该配偶的 `identityLabel`；
     - **第二列（配偶称谓 + 谱名 + 图页互见 + 肖像）**：独立配偶行在姓氏上方显示称谓（`配` / `继配` / `夫` / `继夫`）；主脉人物若有世系图对应节点，正下方展示回指世系图的页码 **`↖{页码}`**（`CompiledLineageEntry.chartPageRef`，纳入 `remapCompiledPageCrossRefs` 终审重映射）；开启人物头像且有图时，**3:4 立式肖像紧贴谱名/页码正下方居中展示**（无图零占位，边框 `#d6cfc7`）；
     - **第三列（行传全宽）**：恢复享有 100% 文本净宽（继续以家族 `biographyTemplate` 为唯一真相源，内嵌 `☞\d+` 与 `P\d+` 互见页码统一以小号浅墨色紧凑呈现；无传记回退时子女互见默认采用 `☞{页码}`）；
   - **人物肖像地址解析**：`bookLineagePages.ts` 统一通过 `resolveBookPortraitUrl` 调用 `getPersonAvatarUrl(projectId, person)`，将裸 `avatarKey` 解析为 `/api/v1/projects/:projectId/media/:key`（同时兼容已存在的 `http(s)://` / `data:` / `/` 绝对路径），同步修复现代横排与欧式世系表在 Web 预览与 PDF 导出中的图片显示。
   - **配偶独立成行（`supportsIndependentSpouseRows`）**：`bookLineagePages.ts` 在 `modern_horizontal_table` 下为主脉人物的每位配偶紧随其后生成独立 `isSpouseRow: true` 行（走 `biographyTemplate` 配偶角色模板及各自照片），主脉行传自动跳过 `spouses` 字段避免重复。

## Consequences

- 五套标准 4 字体例在世系表层形成清晰视觉梯度：欧式（五世横格）、苏式（无格线流式）、现代横排（无表头三列细线表格 + 配偶独立成行 + 右侧人像）。
- 严格遵循 ADR-0192 正交原则，世系表几何骨架仍由 `(registerStyle, registerDirection)` 唯一决定。
