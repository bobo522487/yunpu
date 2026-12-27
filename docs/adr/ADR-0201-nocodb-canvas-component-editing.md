# ADR-0201: NocoDB 风格谱书编辑态画布（组件点选、就地编辑、属性聚焦与撤销栈）

- **状态**: 已采纳（2026-12-27）
- **关联**: ADR-0196（画布优先工作台）、ADR-0199（扁平属性检查器）、ADR-0200（多级应用树与预览/分享/发布解耦）

## 背景

从第一性原理出发，谱书编排与无代码应用构建器同构：`谱书卷册 (App) → 文件夹/章节 (Folder) → 页面 (Page) → 画布组件 (Component)`。在完成四栏壳层、多级树与发布解耦（ADR-0199 / ADR-0200）后，中央书页画布仍停留在「页面级只读预览」，用户在画布上无法直接点选书名、堂号、版心或世系区块，也缺乏就地改字与会话级撤销能力。

## 决策

1. **全书统一画布组件粒度（Canvas Component Registry）**
   - 建立 `bookCanvasComponentRegistry.ts` 单一注册表，统一管理两类画布组件：
     - **装帧字段组件（`front_matter_field`）**：封面、扉页、版权页、封底上已埋点 `data-field` 的单字段元素（书名、副标题、郡望、堂号、卷次、编修日期、档号、编委会、印章、小程序码等）。
     - **内文语义区块组件（`interior_block`）**：内文页上的 `block.banxin`（版心/页眉页脚）、`block.toc`（目录）、`block.article`（谱文正文）、`block.lineage_tree`（世系吊线图）、`block.lineage_table`（行传表）、`block.index`（人名索引）。

2. **非侵入编辑态画布覆层（Design Canvas Chrome）**
   - 编辑态画布（`BookWorkspace` 中非 Launch 预览态）挂载 `BookCanvasDesignOverlay`：
     - **Hover**：1px 品牌主色虚线框 + 左上角 12px 组件名微型标签；
     - **Selected**：1.5px 实线框 + 组件上方（近顶边自动下翻）悬浮微工具条（编辑文字 / 隐藏 / 重置样式 / 跳转源数据 / 取消）；
     - 点击空白处或按 `Esc` 取消组件选中；进入 `BookLaunchPreviewOverlay` 沉浸预览态或导出 PDF 时完全不挂载编辑覆层，确保排版几何与 PDF 100% 同源。

3. **轻量化就地输入浮层（Inline Edit Popover）**
   - 装帧页短文本组件支持双击画布或点击悬浮条「编辑文字」弹出轻量化就地输入浮层（回车/失焦即刻保存并触发实时重排），避免对古籍竖排 `writing-mode: vertical-rl` 直接启用 `contentEditable` 导致的光标与排版错乱。
   - 长内容及数据驱动区块（谱文、世系图、行传表）通过悬浮条定位到对应编辑入口或右侧数据源/版式面板。

4. **右侧检查器组件聚焦视图 + 样式覆盖标识**
   - 画布选中装帧字段组件时，右侧 `BookContextualEditPane` 切入 `BookCanvasComponentInspector` 聚焦视图，顶栏展示面包屑返回（如 `封面 › 书名`），集中呈现内容编辑、字形样式（字族/字号/字距，已覆写时显示蓝点并提供一键「恢复默认」）与显隐开关。
   - 画布选中内文语义区块时，自动联动切换工作台目标至对应区块检查器。

5. **会话级 50 步撤销 / 重做栈（Undo / Redo）**
   - 引入 `useBookEditHistory` 管理当前编辑会话内最多 50 步的谱书快照历史（涵盖元数据、装帧字段、样式覆盖、组件显隐与目录命令），切换谱书或刷新后重置；支持 `Cmd/Ctrl + Z` 与 `Cmd/Ctrl + Shift + Z` / `Ctrl + Y`（输入框聚焦时不抢占浏览器原生撤销），并在 `BookWorkspaceTopBar` 卷名旁提供撤销/重做图标按钮。

## 权衡与边界

- **不做自由像素绝对定位拖拽**：保持约束式排版与 `bookCompiler` / `bookPageScene` 确定性分页引擎，避免破坏古籍装帧规范与印刷级 PDF 同源性。
- **P1 演进预留**：本 ADR 确立的 `CanvasComponentSpec` 与覆层交互协议可直接承接后续 P1 的自由页组件注册表（`BookWidgetRegistry`）与页面内组件大纲。
