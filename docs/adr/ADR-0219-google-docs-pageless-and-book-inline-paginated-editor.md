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

1. **谱文 → 谱文编辑器：固定纯不分页写作模式**（*注：2026-12-30 经 [ADR-0220](./ADR-0220-google-docs-single-row-toolbar-page-setup-and-outline.md) 修订，独立谱文编辑器通过双页签「页面设置」弹窗重新支持「页面 / 不分页」双模态与单篇独立纸张/边距，且与入书排版严格隔离；谱书内嵌编辑器与真浏览器组件测试门禁继续有效。*）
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

4. **纯白纸所见即所得（去掉编辑器画布顶部的标题、作者与日期）**：谱文标题在新建谱文时已落库并在左侧目录树、面包屑及「编辑属性」中管理，最后更新时间位于右上角「⋮ 更多菜单」底部。不分页画布（`FlowArticleStage`）与谱书内实时编辑器（`BookInlineArticleEditor`）均不渲染额外的大标题输入框、自动注入标题头（`ArticleInjectedHeader`）、作者行或日期行——一张白纸，用户输入什么就呈现什么；`isSaving` 保存中状态轻量化置于顶部控制栏按需展示。

## 增补决策（2026-12-29）：谱书侧边栏、装帧页标准组件、预设与目录无目录态收敛

1. **谱书侧边栏选中态高亮**：`BookSidebarTree` 通过 `matchesChecklistItemKey` 将 `activeItemKey`（如 `article:<nodeId>`）稳定映射至真实节点 ID，且切换目标时清理 URL 中残留的 `panel` 查询参数，确保选中谱文/装帧/世系节点即时高亮。
2. **装帧页标准组件（文本、图片）**：在 `BookPublishingMeta.customPageWidgets`（及家族母版 `FamilyFrontMatterDefaults.customPageWidgets`）扩展 6 个装帧页（`cover`、`cover_inside`、`title_page`、`copyright`、`back_cover_inside`、`back_cover`）的标准组件数组；左侧组件框在装帧页开放 `+` 添加与粘贴按钮，画布层通过 `FrontMatterCustomWidgetsOverlay` 叠加渲染并复用选中/拖拽/缩放、右侧 `BookStandardWidgetInspector` 检查器与 PDF 导出。
3. **封二/封三预设「无」、封一切换生效与扉页真图缩略图**：`BookPageTemplatesSchema` 增补 `cover_inside` / `back_cover_inside` 的 `'none'` 预设；任意装帧页切换预设时同步重置 `customPageBgModes`、`customPageImages`、`customPageBackgroundColors`（单册范围显式写空串覆盖家族母版自定义色/图）；`BookPageCommonPropertySections` 扉页正面 `palace_dragon` 与 `song_landscape` 缩略图直接展示真实底图。
4. **目录「无目录」态**：`layout.showToc === false` 时，左侧目录行渲染 `EyeOff` 隐蔽图标并淡化主图标；选中目录时主画布完全清空（不展示引导卡或「选择谱文页/选择世系页」按钮），仅保留右侧「有目录 / 无目录」切换入口。
5. **谱书内嵌谱文编辑栏去重**：`BookInlineArticleEditor` 锁定分页实时编辑，移除冗余的「分页 / 不分页」切换与重复的「成书预览」按钮。
6. **真浏览器回归门禁**：新增 `BookSidebarAndFrontMatterPolish.test.tsx` 并更新 `BookInlineArticleEditor.test.tsx`，由 CI `web-browser` 在真实无头 Chromium 中验证。
