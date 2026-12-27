# ADR-0203: 谱书动态数据绑定组件、编译期快照与双通道拖拽排版

- **状态**: 已采纳（2026-12-27）
- **关联**: ADR-0201（编辑态画布组件点选与撤销栈）、ADR-0202（组件注册表与约束式网格组件页）

## 背景

在完成 P1 组件注册表与自由拼装组件页（ADR-0202）后，除「家族概况统计卡」外其余 5 类组件均为静态录入，编修者仍需手动维护世系摘要、先贤人物卡片与字辈排布，且组件顺序仅能通过上移/下移按钮调整。为使谱书编辑器具备完整的无代码数据驱动与直觉化编排体验，同时坚守「Web 预览、小程序版本快照、印刷级 PDF 三端同源」原则，引入 P2 能力。

## 决策

1. **新增 3 类宗谱动态数据绑定组件（零数据库迁移）**
   - 在 `@yunpu/shared` 的 `BOOK_WIDGET_TYPES` 与 `BookWidgetInstanceSchema` 中扩展以下动态组件及其可选绑定字段，复用 `book.sections` JSONB 存储：
     - `lineage_excerpt`（**世系切片卡**）：绑定 `chartId` + `startMemberId` + `maxGenerations`（2–4 代），按世代聚合展示紧凑的先祖脉络（含字号、配偶、生卒年开关）。
     - `person_roster`（**族人名录 / 先贤卡**）：支持限定支系、按世代区间（`generationStart` / `generationEnd`）筛选或手动勾选特定族人（`personIds`），以 2 列或 3 列古籍卡片呈现。
     - `generation_poem`（**字辈派语卡**）：自动同步当前家族 `generationWords` 字辈表，支持古籍格律方阵（每行 4/5/7/8 字带世次标号）或匾额横排。
   - 配套新增 2 套开箱页面模板：`branch_spotlight`（支系源流展示页）与 `ancestors_gallery`（先贤 / 编委风采页）。

2. **编译期快照机制（`bookCanvasWidgetResolver.ts`）**
   - 所有动态数据组件均在 `bookCompiler.ts` 编译阶段一次性解析为不可变 `resolvedWidgets` 快照写入 `CompiledPage.canvasPage` 并透传至 `CanvasPageScene`。
   - 渲染层（Web `CompiledCanvasPageBody.tsx`、PDF `pdfCanvasPageRenderer.ts`、以及小程序版本快照）只消费该编译快照，不发起二次网络请求，确保数据源未绑定时优雅降级为古籍空态引导，且三端输出完全一致。

3. **双通道 `@dnd-kit/sortable` 拖拽重排与跨页剪贴板**
   - 复用 `@dnd-kit/core` 与 `@dnd-kit/sortable`，同时支持在**左侧组件大纲（`BookCanvasPageLayers.tsx`）**与**画布内组件卡片拖动手柄（`CompiledCanvasPageBody.tsx`）**拖拽排序，统一通过 `reorder_canvas_widgets` 目录命令提交，单次拖拽只计入 P0 撤销栈的 1 步；保留原有上移/下移按钮作为无障碍回退。
   - 在 `useBookSidebarSlotStore` 中维护会话级 `copiedWidget` 剪贴板，支持在画布悬浮微工具条、左侧大纲与右侧检查器一键复制组件并跨组件页粘贴（通过 `cloneBookWidgetInstance` 重新生成唯一 `id`）；目录树新增 `duplicate_canvas_page` 整页复制能力。
