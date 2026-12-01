---
status: accepted
---

# ADR-0037: 横向谱系图（左树右展缩进大纲 + 横向人物卡片 + 世代标尺）

2026-12-01，基于 `ADR-0036` 预留的谱系视图切换入口，正式设计并实现**横向谱系图**视图，融合中式修谱大纲的阅读效率与横向人物卡片的现代质感。

## Decision

1. **拓扑形态：左树右展缩进大纲，复用 ReactFlow 画布视口**：
   - 采用自左向右逐代缩进的大纲树（`1世` 在最左，子女位于父节点下方并向右缩进一列，同代兄弟竖向依次排布，配偶同行紧随本人右侧）；
   - 通过纯函数 `buildHorizontalGenealogyGraph` 计算节点坐标与直角折线，复用现有 ReactFlow 视口与左下角 `CanvasToolbar`（缩放、平移、`Home` 重置视图、打印与右侧 `PersonDetailPanel` 全链路共用）。
2. **横向人物卡片与激活态快捷操作**：
   - 新增 `HorizontalPersonNode`（`216px × 64px`）：左侧 `4px` 性别色条（`ADR-0023` 令牌）+ `40px` 圆形头像，右侧两行依次展示「姓名 + 始祖/排行徽标」与「生卒年份」；
   - 卡片本身不放右上角 `+` 按钮，保持未选中画布纯净；**仅当某位人物节点被激活/选中时**，在其上下文位置按需呈现虚线幽灵操作项：**+ 添加配偶**（同行右侧）、**+ 添加儿女**（下方右缩进一世）、**+ 添加兄妹**（有父母时在同世下方），点击直接复用既有 `AddRelativeModal`；
   - 不引入外部编号（如 PID）、「Ctrl+点击切换过世」隐蔽热键或右键复制粘贴菜单。
3. **顶部世代标尺与共享折叠状态**：
   - 横向视图顶部常驻**世代标尺**（`1世 | 2世 | 3世 …`），通过 `useViewport()` 与画布横向平移/缩放实时对齐，选中人物时高亮其所在世代；
   - 有子女分支提供独立画布节点 `HorizontalCollapseNode`（与竖向 `UnionNode` 共用 `CollapseToggleButton` 圆形减号/加号样式，展开态与折叠态外观一致、无彩色填充背景，横向采用 `24×24` 紧凑尺寸），共享同一份 `collapsedNodeIds` 状态；中心精确锚定在父干线与当前人物水平入线的连接线交叉点（`(parentX + 24, y + 32)`，始祖落在 `(x - 24, y + 32)`），点击递归折叠当前人物的所有后序后代，展开/折叠原地不跳动且不遮挡人物卡片；打印态自动隐藏。
4. **解锁视图切换与偏好持久化**：
   - 在 `CanvasToolbar` 中解锁「横向谱系图」（移除禁用与「待开发」标签）；默认视图仍为「竖向谱系图」，用户切换偏好持久化至 `localStorage`，切换后自动触发 `fitView` 居中适配。

## Considered Options

- **独立可滚动 HTML 嵌套树（不用 ReactFlow）**：否决。会与左下角缩放/平移/重置视图工具栏割裂，需要重复实现手势缩放与打印适配。
- **左右对称 LR 流程图**：否决。多子女分支纵向发散后难以对齐顶部固定世代标尺，信息密度低于缩进大纲。

## Consequences

- `CanvasToolbar.tsx` 恢复 `viewDirection` 与 `onChangeViewDirection` 受控属性；
- `GenealogyCanvas.tsx` 注册 `horizontalPerson` 与 `horizontalAction` 节点类型，按视图方向在 `buildGenealogyGraph` 与 `buildHorizontalGenealogyGraph` 间切换。
