# ADR-0199: 谱书右侧属性页 NocoDB 风格重构与全站共享检查器原语

- **状态**: 已采纳
- **日期**: 2026-12-27
- **关联**: [ADR-0198](./ADR-0198-nocodb-person-inspector-panel.md)（个人详情 NocoDB 扁平属性面板规范）、ADR-0196（谱书三栏上下文工作台）

## 背景

在 `ADR-0198` 中，我们参照 NocoDB Classic Apps 右侧属性面板确立了个人详情面板的视觉与交互规范（`#FFFFFF` 纯白面板、固定 `40px` 单行面包屑顶栏、无卡片框 `gap-5` 扁平分区、`32px` 水平键值行与面板内面包屑下钻）。

谱书编排器的右侧属性页（`BookContextualEditPane` 及其承载的 `BookSettingsPage`、`FrontMatterSettingsForm`、`WorkbenchFormRows`、`BookInlineFamilyLayoutInspector`、`BookLayoutSettingsPanel`）仍停留在旧视觉体系：
1. 顶栏高度与样式不统一，缺乏面板内下钻返回导航；
2. 大量嵌套 `rounded-xl border bg-card divide-y` 卡片盒与隐形右对齐输入框；
3. `BookInlineFamilyLayoutInspector` 堆叠多行换行胶囊墙，面板冗长碎片化；
4. `BookLayoutSettingsPanel` 点击任意选项/输入/字号都弹出屏幕居中的 `ModalShell` 遮挡中间实时成书预览。

## 决策

### 1. 抽离全站共享原语层（`components/ui/inspector-primitives.tsx`）
将原 `lineage/components/PersonInspectorPrimitives.tsx` 提升为全站共享原语 `apps/web/src/components/ui/inspector-primitives.tsx`，统一提供：
- `InspectorHeaderBar`：固定 `40px` 单行面包屑顶栏（`#FFFFFF` 底、`1px #E7E7E9` 底边，支持根视图 `分节 / 当前项` + 最右侧 `20px` 极简灰底微徽标，以及下钻视图 `← 返回 / 字段名`）。
- `InspectorSection`：无外框、无折叠箭头、无组间分割线，仅以 `13px / 550 / #1F293A` 标题与父容器 `gap-5`（`20px`）建立视觉节奏。
- `InspectorPropertyRow` / `InspectorSwitchRow`：`32px` 最小行高，左侧 `13px / 500 / #374151` 标签，右侧 `32px` 控件。
- `INSPECTOR_INPUT_CLASS`：`32px` 高、`8px` 圆角、`1px #E7E7E9` 显式边框输入框。
- `InspectorSegmentedControl`：`32px` 高、`#F3F4F6` 槽底、`26px` 白底主色描边激活项。
- `InspectorDrillButton`：`32px` 高、值左对齐 + 右侧 `ChevronRight` 下钻按钮。

`PersonInspectorPrimitives.tsx` 改为直接重导出该共享层，确保族谱与谱书两大核心工作台的右侧属性面板长期一致。

### 2. 全面去卡片化与控件分级收敛
- 拆除 `BookContextualEditPane`（谱文、支系节点、章节、自动补白页、只读摘要）、`FrontMatterSettingsForm`（封一~封四六页）、`BookStyleWorkbench`（全局信息）、`BookInlineFamilyLayoutInspector` 与 `SettingsFieldDialog`（`SettingsGroupCard`）中的所有 `rounded-xl` 卡片框和 `divide-y` 分割线，统一为 `#FFFFFF` 纯白底、`border-l border-[#E7E7E9]`、`pb-16` 底部留白与 `gap-5` 扁平分区。
- `WorkbenchFormRows` 中的 `MiniInputRow` 升级为 `InspectorPropertyRow` + `INSPECTOR_INPUT_CLASS` 显式边框输入框。
- `BookInlineFamilyLayoutInspector` 彻底移除多行 `CompactPill` 胶囊墙，按选项数量收敛：
  - **2–3 个短选项**（装订方式、目录内容、目录排向、检索表排向、行传样式、图录形态、显示照片、题签框、页背景等）统一使用 `32px` 满宽 `InspectorSegmentedControl`；
  - **4 个及以上或带说明/预览图的选项**（标准体例、纸张尺寸、页面边框、页眉样式、页码样式、目录页码样式、世数边框等）使用 `InspectorDrillButton`（面板内下钻选择列表）或 `32px` 紧凑下拉 `FormSelect`。

### 3. 嵌入式面板内面包屑下钻替代居中弹窗
- 新增 `BookInspectorDrillContext`（`BookInspectorDrillProvider` + `BookInspectorChoiceSubView` / `BookInspectorInputSubView` / `BookInspectorProseStyleSubView`），挂载于 `BookContextualEditPane`。
- 在谱书右侧属性页（`embedded` 模式）中，点击版式选项、单值输入（起始页码/卷号）或正文字号/字体配置时，在右侧面板内直接下钻切换子视图，顶栏切换为 `← 原标题 / 字段名`，支持 `Esc` 返回；选项点击即时生效并刷新中间成书预览，零遮罩不遮挡预览画布。
- 仅保留 `BiographyTemplateModal`（行传字段拖拽排序与男女分类配置，需要较宽操作面）为独立弹窗。
- 独立「家族默认版式设置页」同步受益于共享组件的去卡片化与扁平控件，但在非嵌入式模式下保留既有弹窗交互以防回归。

## 影响

- **正面**：谱书与族谱右侧属性面板实现 100% 视觉与交互统一；用户调参时中间成书预览不再被弹窗遮挡；多行胶囊墙消失，纵向阅读效率显著提升。
- **风险与缓解**：保留所有既有 `data-testid`、`aria-label` 与表单写入语义，并新增静态与渲染回归测试验证无卡片回归与原语复用。
