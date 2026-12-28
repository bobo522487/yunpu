# ADR-0209: 世系、谱文、谱书三大模块侧边栏统一 UI/UX 与共享树组件架构

- **状态**: 已采纳（2026-12-28）
- **关联**: ADR-0197（NocoDB 风格工作台壳层）、ADR-0200（谱书多级树与发布流）

## 背景与问题

此前世系（`LineageTreePanel`）与谱文（`ArticleTreePanel`）已共用 `components/common/Tree/Tree.tsx`（`TreeItem.tsx`）与顶部全宽「新建」边框按钮，形成一致的视觉与交互心智：`28px` 行高、`13px` 字号、`NocoFolderIcon` / `NocoFolderOpenIcon` 无左置折叠箭头、`24px` 缩进、悬停 `24×24` `+` / `...` 操作按钮与阴影块拖拽。

而谱书侧栏（`BookListPanel` + `BookContentChecklist` 的 `sidebar-tree` 分支 + `BookContentChecklistVolume`）仍维护另一套自绘 DOM：淡蓝居中新建按钮、多卷内联搜索框、`32px` 谱书行、左置 Chevron 箭头、Lucide `Folder` 图标、`12px` 字号与独立 `DndContext`，导致三大业务侧栏呈现明显的视觉与交互割裂。

## 决策

1. **三端真正共用同一套组件原语**：
   - 抽离共享顶部按钮 `components/layout/sidebar-create-button.tsx`（`SidebarCreateButton`），由 `LineageTreePanel`、`ArticleTreePanel`、`BookListPanel` 统一复用；移除谱书侧栏冗余的内联筛选搜索框，搜索统一收口至侧栏顶栏全局搜索（`Ctrl+K`）。
   - 扩展 `components/common/Tree/Tree.tsx`、`StaticTree.tsx` 与 `TreeItem.tsx`，增加轻量的通用扩展点：`renderTrailing`（右置元信息插槽，支持 `hideTrailingOnHover` 在悬停出现操作按钮时自动让位）、`renderAfterRow`（行下附属槽位，用于激活谱书按 `24px` 缩进承接子页面树）、`getRowTestId`、`allowFolderActive`、`canDragItem`。
   - `BookListPanel` 使用 `Tree` 渲染顶层谱书列表，支持拖拽排序；激活谱书展开时通过 `renderAfterRow` 承接 `BookSidebarTree`（同样基于 `Tree` 渲染内部「封面 / 扉页 / 卷段 / 章节 → 页面」树）。
2. **保持谱书侧栏 3 层结构（不引入外层谱书分组文件夹）**：
   - 顶层直接平铺谱书（`谱书 → 文件夹（封面/扉页/卷段/章节）→ 页面`），避免 4 层缩进挤压侧栏标题可读性；后端 `folder.kind = 'book'` 与 `book.folderId` 保留向后兼容。
3. **谱书特有元信息克制呈现**：
   - 仅保留高价值状态信号：谱书行未发布/待同步蓝点（`6px`）、断链异常告警图标、页面行右侧弱化页码（悬停让位于操作按钮）；去除文件夹右侧数量角标与灰底文字徽章。
4. **阅读器大纲侧栏同步对齐**：
   - `BookUnifiedReaderSidebar` 的大纲标签页改用 `StaticTree`（与 `TreeItem` 共享 `28px` 行高、`13px` 字号、`NocoFolderIcon` 与右置页码样式），使编辑态与阅读态视觉一致。

## 权衡与后果

- **正面**：世系、谱文、谱书侧边栏在字号、行高、文件夹图标、缩进、悬停按钮、拖拽阴影块与无障碍键盘交互上天然保持 100% 同源，后续调整只需修改一处。
- **代价**：`BookContentChecklist` 仍暂时保留 `standalone` 回退模式供窄屏/无 Portal 场景使用，待后续移动端抽屉全面切换后可进一步精简。
