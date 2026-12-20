# ADR-0135: 统一排印切片在线预览与 PDF 导出管线

- **状态**: 已采纳
- **日期**: 2026-12-20
- **关联**: ADR-0102, ADR-0103, ADR-0109, ADR-0128, ADR-0134

## 背景

云谱中封面（`BookMetaModal`）、谱文（`WordArticleEditor`）、谱系（`LineagePage`）与整本谱书（`BookWorkspace`）原本分散在不同出口：

- 只有整本谱书具备完整的在线翻页预览与 `CompiledPage[] → generateBookPdfBlob` 直接 `.pdf` 下载；
- 谱文编辑器仍依赖浏览器打印 iframe（`printPaginatedStageVector`），受浏览器打印弹窗、页眉页脚与缩放差异影响，与成书渲染割裂；
- 封面视图与谱系视图缺少统一的在线预览与直接 PDF 下载能力；
- `buildFrontMatterPages` 仅产出 `封面 / 扉页正面 / 扉页版权 / 封底` 4 页，缺少实体书衣背面必需的**封面内页（封二）**与**封底内页（封三）**，且未对奇数页正文末尾做双面打印奇偶补白，导致整本谱书 PDF 实际少 2 页、双面打印时扉页与正文错面。

从第一性原理看，封面、谱文、谱系与谱书的在线预览和 PDF 输出本质上共享同一条管线：**确定版式 → 分页编译为 `CompiledPage[]` → 统一预览 / PDF 渲染输出**，差异仅在于输入集合（切片 vs 全集）。

## 决策

1. **统一四端排印切片管线与 PDF 引擎**
   - 定义 **排印切片（Typeset Slice）** 概念：封面、单篇谱文、单棵谱系、整本谱书全部编译为 `CompiledPage[]`，统一交由同一套前端预览壳（复用 `BookPageViewer` / `CompiledPageRenderer`）与 `generateBookPdfBlob` 直接输出 `.pdf` 文件，淘汰浏览器打印 iframe（`printPaginatedStageVector`）。
   - 保留 `CompiledPage[] → PDF` 的输出层接缝，使未来将底层渲染从光栅 Canvas 演进为矢量 PDF 时四端同步受益。

2. **四级版式解析与预览区轻量切换**
   - 将谱文已验证的 4 级谱书/版式回落解析（引用本项的谱书 → 当前选中/首部谱书 → 项目默认版式）提升为项目级共享解析器，同时服务谱文与谱系独立视图（不强迫用户先建谱书）。
   - 独立视图的统一预览弹窗顶栏提供「套用谱书版式」下拉切换与「下载 PDF」按钮；无目录页的切片自动隐藏目录侧栏。
   - 独立切片始终从第 1 页起编（不反推整书全局页码），保证独立视图毫秒级即时出图；独立视图一键下载默认输出 `mode: 'proof'`，整本谱书保留高清印刷规格（`mode: 'print'`）。

3. **谱系三件套完全由 `BookLayoutConfig` 驱动（预览区零额外开关 UI）**
   - 在 `BookLayoutConfig` 中补齐 `showDiaoxian`（显示吊线图）与 `showShixi`（显示谱系表），与现有 `showIndexTable`（显示检索表）对齐，三者缺省均为 `true` 以向后兼容历史草稿。
   - 谱系视图独立预览与 PDF 导出直接套用版式设置中这三部分的开关与样式，不在预览弹窗中叠加重复勾选框；整本谱书编译时统一采用 `resolvedLayout.showXxx && leaf.xxxConfig.enabled` 交集语义（版式为全局开关，目录节点仅做单条谱系局部关闭）。

4. **严格隔离即时切片与 `BookEdition` 持久化边界**
   - 封面、谱文、谱系视图的在线预览与 PDF 下载均为纯内存无状态即时产物，不落库、不占用 `BookEdition` 每部谱书 9 版本的配额，也不可发布至微信小程序。
   - `BookEdition` 保持专职承载整本谱书的持久化成书快照与发布状态。

5. **补齐封面内页（封二）、封底内页（封三）与双面印刷奇偶补白**
   - 在 `buildFrontMatterPages` 唯一真源中补齐 `cover_inside`（封二）与 `back_cover_inside`（封三），两者均为纯素净空白内衬页（仅保留纸底色，无版心、页眉、页码与文字）。
   - 封面视图独立切片固定输出完整 6 页：`封面 → 封面内页 → 扉页正面 → 扉页版权 → 封底内页 → 封底`。
   - 整本谱书编译时，若正文（含目录、谱文、谱系等内页）总页数为奇数，在正文末页与「封底内页」之间自动补 1 页空白衬页，确保双面打印时封一/封二同纸、扉页正/反同纸、封三/封四同纸。

## 备选方案与取舍

- **保留谱文浏览器打印 iframe（已否决）**：虽可免费获得矢量文字，但受制于浏览器打印对话框、纸张边距拦截与自定义字体差异，无法提供一键 `.pdf` 下载，且与谱书版心/页眉/分页双轨维护成本高。
- **在谱系预览弹窗提供吊线图/谱系表/检索表复选框（已否决）**：会导致版式配置散落在多处，违反单一真相源原则；统一收口到 `BookLayoutConfig` 后，谱系视图与整本谱书行为完全一致。
- **将独立切片纳入 `BookEdition` 管理（已否决）**：会污染版本历史并挤压 9 份成书快照配额，也引入不必要的数据库写入与清理负担。

## 影响

- `packages/shared/src/schemas/books.ts` 需新增 `BookLayoutConfig.showDiaoxian`、`showShixi` 及 `CompiledPage.type` 对 `cover_inside` / `back_cover_inside`（及正文末补白页）的支持，且向后兼容既有快照。
- `buildFrontMatterPages` 与 `bookCompiler.ts` 变更会令既有整本谱书的新编译结果在封面后、封底前各多 2 页（奇数正文再多 1 页补白），需同步更新相关单测。
- `articlePdfExport.ts` 中的 `printPaginatedStageVector` 可在四端迁移完成后正式退役。
