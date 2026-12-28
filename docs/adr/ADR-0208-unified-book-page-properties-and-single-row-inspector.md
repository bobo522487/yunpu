# ADR-0208: 谱书属性栏单行 UI/UE 规范对齐与统一页面属性模型

- **状态**：已采纳（2026-12-28）
- **决策者**：产品与工程团队
- **关联决策**：ADR-0185、ADR-0198、ADR-0199、ADR-0206、ADR-0207

## 背景

ADR-0207 完成了谱书右侧组件检查器「基础组件（文本、图片）+ 族谱组件」模型统一，但存在两处体验与模型不一致：

1. **视觉与交互体系割裂**：世系人物详情页已确立 NocoDB 风格扁平单行属性栏规范（ADR-0198，`inspector-primitives.tsx`：40px 面包屑顶栏、纯白底面、无框无分割线的 `gap-5` 分组、`InspectorPropertyRow` 左 68px 标签 + 右 32px 单行控件、复杂项通过 `InspectorDrillButton` 原地下钻）；而谱书组件检查器及装帧页视觉区仍残留上下堆叠标签、2×2 网格、组间分割线与内联多行展开面板。
2. **页面级属性分散**：装帧 6 页（封一/封二/扉页正面/扉页反面/封三/封四）、组件页与谱文页的页面设置结构各不相同，缺少统一的「页面（预设、标题）+ 布局（排向：水平/垂直）+ 样式（背景颜色、背景图片）」心智模型，组件页和装帧页也缺少页面级背景颜色与排向的完整持久化及 PDF 同源渲染。

## 决策

### 1. 谱书属性栏全面遵循世系人物详情单行 UI/UE 规范（ADR-0198）
- 所有页面属性与组件属性（位置 X/Y、尺寸宽/高、隐藏、背景颜色、背景图片、文本内容、字体、字号、颜色、对齐、加粗、斜体、字间距、图片来源、填充方式等）统一复用 `inspector-primitives.tsx`：
  - `InspectorSection`：`gap-5` 分组节奏，无外框、无组间分割线、13px/550 标题；
  - `InspectorPropertyRow`：左 68px `13px/500/#374151` 标签 + 右 32px 单行控件；
  - 数值型字段（起点 X、起点 Y、宽度、高度、字号、字间距）逐行单行展现，右侧附 `mm`/`pt`/`em` 单位与 `自动` 占位；
  - 枚举切换（排向、对齐、填充方式）使用单行 `InspectorSegmentedControl`；开关型（隐藏、加粗、斜体）使用单行 `InspectorSwitchRow` 或分段控件；
  - **复杂项下钻**：背景图片、图片来源（三源：本地上传 / 内置预设 / 外部链接）与多行文本内容在主面板以 `InspectorDrillButton` 单行摘要呈现，点击原地进入面包屑子视图编辑（顶栏 `← 返回 / 字段名`），保持主面板纯粹单行节奏。

### 2. 统一页面属性三分组模型
画布型页面（装帧 6 页与组件页）共享同一套统一页面属性组件，谱文页同步对齐三分组结构；世系页与总目维持自动排版专属参数：
- **页面**：
  - `预设`：装帧页切换该页的视觉版式预设（封一/封二/扉页正面/扉页反面/封三/封四各自对应预设）；组件页可选「空白页」或套用装帧视觉预设；切换预设不改变页面在目录树中的槽位身份；
  - `标题`：页面显示标题（组件页绑定 `displayTitle`，谱文页绑定 `displayTitle`，装帧页展示标准页名）。
- **布局**：
  - `排向`：`horizontal`（水平横排） / `vertical`（垂直竖排），与 ADR-0185 谱文排向语义统一，作为该页文本内容的默认书写排向。
- **样式**：
  - `背景颜色`：单行色块 + Hex 输入（支持清空回退预设默认底色）；
  - `背景图片`：单行下钻（本地上传 / 内置预设 / 外部链接 / 清除）。

### 3. 全链路 Schema 与 Web / PDF 同源渲染
- `packages/shared` / `packages/book-engine` / `packages/genealogy-core`：
  - `publishingMeta` 新增 `customPageBackgroundColors` 与 `customPageDirections`（按 `FrontMatterBgPageKey` 映射），与既有 `customPageImages` 并列；
  - `CatalogCanvasPageNode` 新增 `preset`、`direction`、`backgroundColor`、`backgroundImage` 字段；组件页属性栏移除旧的 `gridLayout`（单栏/双栏/首行通栏）控件，Schema 保留旧字段兼容存量数据；
  - `CatalogArticleNode` 扩展支持页面级 `backgroundColor`、`backgroundImage`（复用 `writingMode` 作为排向）。
- Web 画布（`FrontMatterCoverViews`、`FrontMatterTitleViews`、`FrontMatterCopyrightViews`、`CompiledCanvasPageBody`、`CompiledPageBody`）与 PDF 渲染器（`pdfFrontMatterRenderer`、`pdfCanvasPageRenderer`）同步读取页面级背景颜色、背景图片与排向。

## 影响与取舍
- **收益**：世系与谱书两大核心工作台的右侧属性栏彻底统一为同一套单行 + 下钻交互语言；页面属性在装帧页、组件页与谱文页之间心智一致，Web 与 PDF 所见即所得。
- **代价**：单行展现下，位置与尺寸（X/Y/宽/高）纵向空间较 2×2 网格略增，但换取了显著更低的视觉噪声与更高的对齐扫视效率；复杂图片与长文本编辑多一次点击下钻，由面包屑与 `Esc` 键提供极低成本返回。
