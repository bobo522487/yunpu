# ADR-0226: 统一设置页三栏壳层、谱书侧边栏精简与标准文本组件属性对齐

- **状态**: 已采纳
- **日期**: 2026-12-30

## 背景

1. **家族设置与谱书编辑器壳层割裂**：谱书编辑器采用统一的左（目录树）+ 中（预览/内容画布）+ 右（`border-l border-border/75` 属性抽屉）三栏结构；家族设置中仅「生成设置」通过 `BookStyleWorkbench` 接近该结构，「体例设置」为自建双栏，其余子页为单栏居中滚动。
2. **「移出本册」与行操作入口分散**：装帧固定页的「移出本册」同时出现在右侧检查器底部与左侧更多菜单内；组件列表与页面树的行内操作顺序不统一，且谱文/世系引用节点缺少一致的 `⋮` 重命名入口。
3. **谱书侧边栏信息过密**：顶部/卷级 `+` 菜单混入「新建组件页」「同步全族内容」「全部展开/全部折叠」等非核心项，组件区存在数量角标、「已自定义样式覆盖」蓝点及冗余「隐藏」文字徽标。
4. **标准文本组件缺少重置基准**：`BookStandardWidgetInspector` 已复用几何/外观/文本样式分组组件，但相比书名（`cover.title`）缺少顶部「恢复默认」样式重置按钮。

## 决策

1. **Q1 — 统一设置页三栏壳层（PR 2）**：
   - 抽出与 `BookWorkspace` 一致的左中右壳层（左导航树、中全宽内容区、右 `border-l border-border/75` 可收起/调宽抽屉槽位）应用于 `ProjectSettingsPage`。
   - 「体例设置」与「生成设置」接入统一右侧抽屉槽位；其余单栏子页在无选中项时自动收起右栏，保持中栏舒展。
2. **Q2 — 统一行内操作与移除检查器底部「移出本册」（PR 1）**：
   - 移除 `BookContextualEditPane` 底部的「移出本册」按钮。
   - 在 `BookSidebarTree` 与 `BookSidebarComponentTree` 中将行内操作统一为：`[Eye/EyeOff]`（组件/可隐藏项）→ `[Trash2]`（移出本册/移除章节/删除组件）→ `[MoreHorizontal ⋮]`（含「重命名」「复制组件」「移出本册/删除」）。
   - `Tree` / `StaticTree` 的 `renderActions` 支持可选第二参数 `helpers?: TreeMenuRenderHelpers`，使自定义行内动作菜单可直接触发 `startEditing` 内联重命名，并打通 `update_article_ref`、`update_lineage_ref`、`update_canvas_page` 与 `rename_chapter` 的 `displayTitle` 更新。
3. **Q3 — 谱书侧边栏精简（PR 1）**：
   - `BookListPanel` 与 `BookSidebarTree` 的 `+` 菜单严格只保留：**添加谱文**、**添加世系**、**添加文件夹**。
   - 移除「新建组件页」「添加自定义页面」「同步全族内容」「全部展开/全部折叠」、组件数量角标、「已自定义样式覆盖」蓝点及「隐藏」文字徽标（隐藏态统一仅用 `EyeOff` 图标与降透明表达）。
4. **Q4 — 标准文本组件属性对齐书名（PR 1）**：
   - 在 `BookStandardWidgetInspector` 的 `InspectorHeaderBar` 右侧补充 `恢复默认` 按钮（`data-testid="canvas-widget-style-reset-btn"`），检测到样式偏离 `getBookWidgetDefinition(type).createDefault()` 时可一键重置排版与填充属性，同时保留位置尺寸、正文与图层操作。

## 影响

- 谱书侧边栏操作路径收敛为单一一致模式，非核心视觉噪音显著降低。
- 装帧页与自由组件页上的标准文本组件具备与封面书名一致的样式重置与分组体验。
- PR 1 聚焦侧边栏与检查器，PR 2 聚焦家族设置三栏壳层，两者独立验证与合入。
