# ADR-0210: 谱书侧边栏可拖动组件目录树、折叠去重、属性页首行直显与「标准组件」术语统一

- 状态：已采纳（Accepted）
- 日期：2026-12-28
- 关联决策：ADR-0200（NocoDB 风格谱书树）、ADR-0206（上下互斥属性检查器）、ADR-0207（统一组件属性检查器）、ADR-0208（统一单行属性栏与三段式页面属性）、ADR-0209（世系 / 谱文 / 谱书侧边栏统一）

## 背景与问题

在完成 ADR-0207～0209 后，谱书编辑器仍存在四处影响编辑效率与视觉一致性的结构性割裂：

1. **组件列表未树化且挤占右侧属性栏**：`BookPageComponentList` 仍以带边框卡片形式固定在右侧属性栏下半区（不可拖动调节高度），既与左侧目录树的视觉语言不统一，又挤压右侧单行属性栏的纵向可视空间。
2. **谱书收缩时弹出重复旧版内容编辑页**：当用户在左侧 `BookListPanel` 点击收起当前谱书时，`book-tree-pages-slot` Portal 宿主卸载，导致 `isPortaledToSidebar` 翻转为 `false`，从而在主工作区意外回退渲染旧版 `BookContentChecklist (standalone)` 面板。
3. **右侧属性栏首行存在冗余前缀**：切换页面或选中组件时，首行带有 `页面设置 /`、`组件页 /`、`封面（封一） · 族谱组件` 或返回面包屑前缀，信息密度偏低，未直接对齐当前选中对象名称。
4. **通用组件分类命名需收敛**：此前 ADR-0207 将通用文本/图片组件命名为「基础组件」，与实际业务直觉中的「标准组件」存在术语偏差。

## 决策

### 1. 左侧谱书侧边栏上下分栏 + 可拖动水平分隔条（Figma / 设计器布局）

- 在 `BookListPanel` 内将左侧栏拆分为：
  - **上半区（`book-sidebar-pages-pane`）**：谱书与页面目录树（沿用 ADR-0209 统一 `Tree` 原语）。
  - **水平分隔条（`book-sidebar-split-handle`）**：支持鼠标拖拽与键盘上下微调，限制高度比例在 `25%–80%`，双击恢复默认 `58%`，并持久化至 `localStorage`（`yunpu.bookSidebarSplitPercent`）。
  - **下半区（`book-sidebar-components-pane`）**：通过 `useBookSidebarSlotStore` 新增的 `componentPortalHost` 承接当前页组件目录树（`BookSidebarComponentTree`）。
- **无组件页面自动隐藏**：当左侧切换到纯流式页面（如谱文正文、世系图/表、目录、检索表、章节、全书设置）时，`hasComponents = false`，下半区与分隔条自动隐藏，将 `100%` 高度还给页面目录树；切回含组件页面时自动恢复上次拖拽比例。
- **右侧属性栏彻底释放**：移除右侧 `BookContextualEditPane` 下半区 `book-inspector-component-list-pane` 及 `BookCanvasPageInspector` 中重复的卡片式组件列表，右侧整栏专注展示单行属性。

### 2. 组件目录树全面复用 `components/common/Tree` 原语

- 新增 `BookSidebarComponentTree`，同时覆盖两类页面：
  - **装帧页组件（封面/扉页/封底可编辑槽位）**：使用 `StaticTree`（`28px` 行高、`13px` 字号、无边框卡片、悬停显示隐藏切换、自定义覆盖蓝点）。
  - **自定义组件页（`canvas_page`）画布组件**：使用 `Tree`（支持拖拽重排图层顺序、点击选中联动右侧属性栏、悬停显示复制/显隐/删除操作、顶栏提供 `+ 添加标准组件` 与跨页粘贴快捷按钮）。
- 保留 `BookPageComponentList` 作为兼容适配层，内部委托至 `BookSidebarComponentTree`。

### 3. 桌面端彻底杜绝谱书收缩时回退旧版编辑页

- 在 `useBookSidebarSlotStore` 新增 `sidebarMounted` 状态（由 `BookListPanel` 挂载/卸载维护），在 `useBookWorkspacePublishBridge` 派生 `isSidebarMounted = isDesktopLg && sidebarMounted`。
- `BookWorkspace` 改由 `!isSidebarMounted` 控制独立大纲回退分支：
  - 桌面端左侧栏存在时，收起当前谱书仅折叠左侧页面树，中间画布预览与右侧属性栏保持稳定，不再弹出旧版 `standalone` 面板。
  - 移动端窄屏（`< lg`）无桌面侧栏时，继续保留原有大纲切换面板，并在有组件时内嵌 `BookSidebarComponentTree`。

### 4. 右侧属性栏首行直显对象名称 + 「标准组件」术语统一

- **页面态首行**：`InspectorPaneShell` 与 `BookCanvasPageInspector` 根视图不再渲染 `section /` 前缀，直接展示当前页在左侧目录树中的名称（如 `陈国世系`、`检索表`、`目录`、`封底（封四）`、`修谱序言`）；下钻二级面板时仍保留 `← 当前页名 / 子面板名`。
- **组件态首行**：`BookCanvasComponentInspector` 与 `BookCanvasPageInspector` 组件详情视图直接显示 `<组件名>`（如 `文本`、`图片`、`堂号`、`书名`），不再拼接分类前缀或页面返回前缀。
- **术语统一**：将「基础组件」统一更名为「**标准组件（Standard Component）**」，同步更新 `BookWidgetPaletteModal`、`BookCanvasPageInspector`、领域注册表注释及 `GLOSSARY.md`。

## 后果与护栏

- 正向收益：左侧页面与组件共享同一套 `Tree` / `StaticTree` 交互与视觉密度，可自由拖拽分配高度；右侧属性栏获得完整纵向空间与最简首行标题；谱书折叠体验彻底干净无回退闪烁。
- 测试护栏：`BookSidebarComponentTree.test.ts` 锁定组件显示名推导、拖拽重排还原逻辑、左侧双 Portal 分栏、`sidebarMounted` 去重逻辑、右侧首行直显与 `GLOSSARY.md`「标准组件」术语一致性。
