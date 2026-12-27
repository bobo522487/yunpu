# ADR-0202: 谱书组件注册表（BookWidgetRegistry）与约束式网格组件页（Canvas Page）

- **状态**: 已采纳（2026-12-27）
- **关联**: ADR-0196（画布优先工作台）、ADR-0200（多级应用树）、ADR-0201（编辑态画布组件点选与撤销栈）

## 背景

在完成编辑态画布的组件点选与就地改字（ADR-0201）后，谱书内文仍局限于「固定装帧页 + 流式谱文页 + 世系页」。参照无代码应用平台「应用 → 页面 → 组件」的第一性原理，需要引入可由用户自由增删、排序与配置组件的**组件页（Canvas Page）**，同时坚守云谱「Web 预览、小程序版本快照、印刷级 PDF 三端同源」的架构底线。

## 决策

1. **一等目录节点模型（`CatalogCanvasPageNode`）**
   - 在 `@yunpu/shared` 的 `CatalogLeafNodeSchema` 联合类型中新增 `nodeType: 'canvas_page'` 节点，直接随 `book.sections` JSONB 持久化，零数据库表结构迁移。
   - 每个组件页包含 `displayTitle`、`inToc`、`pageBreakBefore`、`gridLayout`（`single` / `two_col` / `hero_two_col`）与有序数组 `widgets: BookWidgetInstance[]`。
   - `CompiledPageSchema.type` 新增 `'canvas_page'`，编译结果与版本快照天然兼容小程序与在线阅谱。

2. **首批 6 个宗谱高频内置组件（`bookWidgetRegistry.ts`）**
   - `heading_plaque`（标题牌匾）：主标题、副标题、对齐与装饰线；
   - `rich_text`（题词 / 文本块）：段落与古籍引文框模式；
   - `family_stats`（家族概况统计卡）：编译期实时汇总全族入谱族人数、传承世代、支系数与收录谱文数，支持勾选指标；
   - `timeline`（修谱大事记时间轴）：结构化年代 + 标题 + 简述条目，支持增删编辑；
   - `qr_card`（扫码阅谱卡）：嵌入当前谱书微信小程序码与引导文案；
   - `seal_divider`（印章 / 装饰分割）：朱文方印落款或古籍装饰分割线。
   - 同步提供 3 个开箱页面模板：空白组件页、家族概况页、修谱大事记页。

3. **约束式栅格 + 左/中/右三方联动**
   - 页面内采用约束式栅格（`single` / `two_col` / `hero_two_col`）与组件列跨度（`span: 1 | 2`），避免自由像素拖拽破坏古籍版心边距。
   - 左侧树在激活组件页下方展开**页面内组件大纲（Layers）**，支持点选、显隐、上移/下移、删除与 `+ 添加组件`；画布中点击 `[data-canvas-widget]` 同步高亮并弹出微工具条；右侧 `BookContextualEditPane` 切入 `BookCanvasPageInspector`（支持页面栅格设置与单组件面包屑聚焦配置）。

4. **Web 与 PDF 同源渲染**
   - Web 端由 `CompiledCanvasPageBody.tsx` 渲染，PDF 端由 `pdfCanvasPageRenderer.ts`（接入 `bookPdfGenerator.ts`）按相同栅格几何绘制矢量版面，杜绝「浏览器可见、PDF 丢失」的幻觉组件。
