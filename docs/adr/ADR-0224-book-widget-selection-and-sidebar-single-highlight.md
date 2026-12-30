# ADR-0224: 谱书标准组件选择属性对齐与侧边栏单高亮收敛

- **状态**: 已采纳
- **日期**: 2026-12-30

## 背景

1. **装帧页标准组件无法选中与拖拽**：`CompiledCanvasPageBody.tsx` 的 `FrontMatterCustomWidgetsOverlay` 原先将用户添加的文本/图片标准组件挂载为 `data-field="widget:<id>"`，而 `BookCanvasDesignOverlay.tsx` 的 `findCanvasTargetElement` 与 `queryComponentElement` 约定通过 `data-canvas-widget` / `data-canvas-widget-type` 识别自定义组件，且 `resolveCanvasComponentSpec` 不识别 `widget:*`，导致点击无法选中、无高亮框且无法拖拽或缩放。
2. **新建空白文本组件难点击**：PR #690（#689）将文本组件默认 `body` 设为空字符串且未设置最小高度，用户新增后几乎不可见、难以悬停点选。
3. **谱书侧边栏双高亮**：`BookListPanel.tsx` 外层谱书 `<Tree>` 无条件传递 `activeId={activeBookId}` 与 `allowFolderActive`，而通过 Portal 挂载的 `BookSidebarTree.tsx` 同时高亮选中的子节点（谱文、装帧页等），导致父级谱书行与子级谱文行同时高亮。

## 决策

1. **统一标准组件 DOM 选择器**：
   - `FrontMatterCustomWidgetsOverlay` 改挂 `data-canvas-widget={widget.id}` 与 `data-canvas-widget-type={widget.type}`，与自由组件页 `CompiledCanvasPageBody` 完全一致，直接复用 `BookCanvasDesignOverlay` 的选中框、悬停框、拖拽定位与八向缩放能力。
2. **恢复可见默认文本并保留最小可点高度**：
   - `bookWidgetRegistry.ts` 中标准文本组件默认 `body` 设为 `'文本组件'`。
   - `CompiledCanvasPageBody.tsx` 的文本组件容器增加 `min-h-[36px]`、`<p>` 增加 `min-h-[1.75em]`，确保清空正文后仍可正常点击与拖拽。
3. **侧边栏单高亮桥接**：
   - 在 `useBookSidebarSlotStore` 中新增 `activeItemBookId` / `activeItemKey`，由 `BookWorkspace` 同步 `resolveChecklistKeyFromTarget(selectedTarget)`。
   - `BookListPanel` 检测到当前谱书存在已选子节点时，取消外层谱书行的 `active` 高亮与 `text-primary` 图标染色（保留展开态）；仅在无子节点选中时高亮谱书行本身。

## 影响

- 装帧页与自由组件页上的文本、图片标准组件交互行为保持一致，无需为 `resolveCanvasComponentSpec` 增加临时分支。
- 左侧谱书目录树中同一时刻仅保留一个激活高亮节点，消除视觉双选中干扰。
