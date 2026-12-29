# ADR-0219：谱文编辑器纯不分页模式与谱书内分页实时编辑（借鉴 Google Docs）

- **状态**：已采纳（Accepted）
- **日期**：2026-12-29
- **关联**：[ADR-0214](./ADR-0214-family-generation-settings-full-master-and-book-parity.md)、[ADR-0217](./ADR-0217-generation-settings-three-pane-and-global-consolidation.md)

## 背景

此前「谱文 → 谱文编辑器」与「谱书 → 谱书编辑器」的职责边界仍不够彻底：

1. **谱文编辑器**虽已切为流式画布，但顶部仍保留「参考谱书版式」等重排版控件，且缺少类似 Google Docs「不分页」模式的背景色与多档内容宽度偏好，编辑宽表格与宽图片时不够顺手。
2. **谱书编辑器**选中谱文节点时，中央画布仅渲染只读编译页（`BookFocusedFlowStream`），用户发现错别字或版面溢出时必须跳回谱文库修改后再切回谱书，无法在所见即所得的分页版面里直接实时编辑。

## 决策

借鉴 Google Docs「页面 / 不分页」双模态思路，按场景彻底划清两端编辑器职责：

1. **谱文 → 谱文编辑器：固定纯不分页写作模式**
   - 仅保留不分页模式，无分页符、页眉、页脚与版心干扰；宽表格自动支持横向滚动，宽图片自然展示。
   - 新增「页面设置」弹层（参考 Google Docs 不分页页签）：支持 **背景色**（纯白 / 暖宣 / 护眼灰）、**内容宽度**（标准 772px / 宽幅 960px / 全宽）与 **阅读字体**（默认 / 宋体 / 楷体），偏好持久化至本地 `localStorage`（仅影响写作视图，不污染入书排版）。
   - 从谱文编辑器「排版」弹层移除「参考谱书版式」重排版切换，将排版精修统一收口到谱书编辑器。
2. **谱书 → 谱书编辑器：选中谱文默认分页模式 + 实时编辑**
   - 有写权限且处于编辑态（`canWrite && designMode`）时，在左侧目录选中任意谱文节点（含空白新谱文），中央画布直接挂载内嵌实时编辑器 `BookInlineArticleEditor`，**默认进入分页模式**（每次切换谱文均默认回归分页）。
   - 分页模式复用既有 `WordEditorStage` + `StablePaginationPlus` + 版心/页眉覆层，实时继承当前谱书的纸张尺寸、页边距、横/竖排与全局字体字号，并承接整本谱书算出的**真实起始页码（`startPageNo`）与单双面版心位置（`initialBanxinSide`）**，在单篇隔离高性能的前提下提供「正在改整部谱书真实页码」的连贯体感。
   - 顶部提供紧凑控制条：**分页 / 不分页** 轻量切换（方便速改超宽表格或竖排长段）、页码与整书起页指示、缩放、可折叠格式栏（`WordToolbar`）、保存状态与「成书预览」入口。
   - **单一真相源自动保存**：编辑直接写回家族谱文库同一篇谱文（本地零延迟分页 + `imeGuard` 保护中文输入法 + 防抖自动保存 + 失焦/切篇即时落盘），缓存更新后自动触发整书目录与后续页码顺延重算。
   - 无写权限或进入「成书预览」时，继续走只读编译页视图，不挂载编辑器。

## 权衡与边界

- 采用「左侧切篇 + 中央单篇分页实时编辑 + 整书页码与版心透传」，而非把整部异构谱书（封面/目录/世系图/行传/几十篇谱文）塞进单一巨型富文本编辑器，避免百页级 DOM 卡顿、中文输入法掉帧以及跨模块撤销栈冲突。

## 修订与验证护栏（2026-12-29）

`v1.4.1` 首次上线后发现两处真实浏览器排版缺陷并立即修复：

1. **分页模式 `.ProseMirror` 必须挂 `article-word-prose` 类名并按模式重建扩展**：`BookInlineArticleEditor` 在 `paginated` 模式下必须给 `editorProps.attributes.class` 传入 `article-word-prose min-h-[820px]`，并在 `viewMode` 切换时以 `withPagination: viewMode === 'paginated'` 干净重建扩展（保留当前文档 JSON），否则横排失去白底/排版样式、竖排失去 `.article-word-prose.is-vertical` 多栏几何导致文字溢出纸张框外。
2. **不分页画布背景色不得被 `bg-card` 层叠覆盖**：`FlowArticleStage` 必须按 `pagelessBackground` 显式切换背景类名（纯白 / 暖宣 / 护眼灰），避免无条件 `bg-card` 压过 `data-pageless-bg`。
3. **真浏览器组件测试强制门禁**：凡涉及编辑器分页、排版或 CSS 样式改动，提交 PR 前必须执行并通过 `pnpm --filter @yunpu/web run test:browser`（headless Chromium + `vitest-browser-react`），验证横排/竖排正文几何边界落在 `[data-article-paper="true"]` 内，以及不分页背景色与三档内容宽度在计算样式中真实生效。
