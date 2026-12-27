# ADR-0197: NocoDB 风格工作台 App Shell 与统一四段式右侧框架

- **状态**: Accepted
- **日期**: 2026-12-26
- **相关**: ADR-0016, ADR-0022, ADR-0078, ADR-0085, ADR-0099, ADR-0174, ADR-0180, ADR-0194, ADR-0196

## 背景

云谱桌面端已经具备 `ProjectMiniRail` + `ProjectSidebar` 双栏外框（含可拖拽调宽、`⌘\` / `Ctrl+\` 收起与移动端抽屉），但在视觉层次与右侧主区组织上存在四处割裂：

1. **多层灰阶堆叠**：图标轨（`--surface-rail`）、谱文侧栏（灰底）、侧栏标题栏（`--surface-subtle`）与其他侧栏（`bg-background`）色值不统一，缺乏 NocoDB 工作台「纯白结构面 + 1px 细线切分 + 微灰画布」的清爽秩序感。
2. **图标轨偏宽、顶栏高度不齐**：图标轨宽 `75px`、桌面端顶栏为 `56px`（`md:h-14`），与谱书工作台 `48px`（`h-12`）单顶栏无法形成贯通全屏的水平基准线。
3. **侧栏收起按钮悬浮遮挡**：侧栏收起后使用 `absolute top-3 left-3` 浮出展开按钮，容易遮挡主工作区左上角标题或操作条。
4. **右侧主工作区缺乏统一骨架**：各业务页各自拼装顶栏、工具条与状态栏，后续迁移 NocoDB 紧凑视图工具条与高频交互模式缺少统一承载层。

## 决策

### 1. 外框中性表面色 Token（`packages/design-tokens/tokens.json`）

在 `default-light` 模式中升级外框中性表面色与细线边框（保留云谱青蓝主色 `oklch(0.5427 0.1035 225.72)`，小程序同步兼容 `bg` / `border` 校验）：

- 结构面纯白：`--surface-rail`、`--sidebar`、`--card` 统一为 `oklch(1.0000 0 248)`（`#ffffff`）；
- 微灰画布：`--background`、`--surface-subtle` 调整为 `oklch(0.9821 0.0014 255)`（`#f8f9fa`）；
- 悬浮与网格细线：`--surface-hover`、`--border-subtle` 调整为 `oklch(0.9674 0.0013 255)`（`#f4f4f5`）；
- 统一 1px 结构边框：`--border` 调整为 `oklch(0.9278 0.0029 255)`（`#e6e7e9`），`--border-strong` 为 `oklch(0.8712 0.0055 255)`（`#d2d5d8`）；
- 选中态底色：`--surface-active` 调整为 `oklch(0.946 0.022 220)`，保证与 `--accent-foreground` 对比度满足 WCAG AA（`>= 4.5:1`）。

### 2. 左侧双栏瘦身与全站 48px 顶栏基准线

- `ProjectMiniRail` 宽度由 `75px` 收窄至 **`56px`**（同步更新 `ProjectShellLayout` 的 `useResizable` `leftOffset: 56`），顶部家族切换区高度锁定 **`48px`**（`h-12`），底部保持极简头像菜单；
- 导航项收紧为 `44×46px`（图标 `18px` + `12px` 两字标签，守住 ADR-0099 `>= 12px` 字号底线），去掉选中态外边框，保留左侧 `2.5px` 滑动指示条与淡色选中底；
- `ProjectSidebar` 全模块统一使用 `bg-sidebar`（取消 `articles` 单独灰底），标题栏高度锁定 **`48px`**（`h-12`），与图标轨顶栏和右侧顶栏齐平。

### 3. `ProjectShellContext` 与收起按钮内嵌归位

- 新增 `ProjectShellContext`，由 `ProjectShellLayout` 向右侧主区提供 `hasBusinessSidebar`、`isSidebarOpen`、`renderSidebarExpandButton()` 与 `registerEmbeddedHeader`；
- 当右侧页面挂载 `<WorkspaceFrame>` 或 `BookWorkspaceTopBar` 时，业务侧栏收起态的展开按钮（`data-testid="nc-sidebar-toggle-btn"`）自动内嵌到 `48px` 顶部栏最左侧；仅在未挂载内嵌顶栏的极简页面上保留左上角悬浮兜底按钮。

### 4. 统一四段式右侧工作区骨架（`<WorkspaceFrame>`）

新增 `apps/web/src/components/layout/workspace-frame.tsx`，提供 NocoDB 风格纵向四段切分：

1. **顶部轻量面包屑栏（`48px`）**：自动内嵌侧栏展开按钮 + 面包屑/标题 + 可选中部搜索 + 右侧主/次操作；
2. **视图专属工具栏（`40px`，可选）**：纯白底 + `1px` 底线，配套 `WorkspaceToolbarButton`（`28px` 高、`12px` 字号、无边框幽灵态 + `--surface-hover` 悬浮底）；
3. **主内容区（`flex-1 min-h-0`）**：支持独立纵向滚动（列表/设置页）或独占全高画布（世系图、谱文编辑器）；
4. **底部状态汇总条（`32px`，可选）**：承载记录总数、状态提示或辅助快捷说明。

### 5. 首批页面接入范围

- 全站 5 个核心工作台（`首页`、`世系`、`谱文`、`谱书`、`设置`）统一对齐到 `56px` 图标轨、`48px` 顶栏基准线与纯白细线外框；
- `世系（LineagePage）`、`谱文（ArticlesPage）` 与 `设置（ProjectSettingsPage）` 率先接入 `<WorkspaceFrame>`；
- `谱书（BookWorkspaceTopBar）` 保留 ADR-0196 的 `48px` 单顶栏专注模式，仅对齐纯白细线边框并接入收起态侧栏展开按钮。

## 影响与后续

- 所有 Web 与小程序设计令牌产物通过 `pnpm tokens:check` 校验一致；
- 后续步骤（全量组件紧凑密度覆写、10 色低饱和胶囊标签、以及 `census` 标杆页四项高频交互模式）将直接复用本 ADR 建立的外框 Token 与 `<WorkspaceFrame>` / `<WorkspaceToolbarButton>` 底座。


## 增补修订（2026-12-27：品牌徽标、分离式图标轨与 NocoDB 风格家族切换器）

基于预发环境实测与 NocoDB `nc-sidebar-base-Base-options` 交互对照，对 App Shell 做以下精细化增强：

1. **左侧 56px 迷你图标轨（`ProjectMiniRail`）**：
   - 顶部 `48px` 槽位改为独立的 **32×32px 云谱品牌徽标**（`YunpuBrandLogo`，`data-testid="nc-mini-sidebar-brand-logo"`），与右侧家族切换器形成清晰的品牌/项目层级。
   - 业务导航项采用 **图标与文字分离** 布局：图标置于独立 `32×32px` 圆角底盒（`data-slot="rail-icon"`，仅此盒承载 `--surface-hover` / `--surface-active` 背景），下方 `12px` 两字标签（`data-slot="rail-label"`）无背景盒。
   - 导航 `<Link>` 为首页补充 `activeOptions={{ exact: item.key === 'home' }}`（品牌徽标补充 `activeOptions={{ exact: true }}`），消除子路由下重复 `aria-current="page"`。
2. **NocoDB 风格家族切换下拉菜单（`FamilySwitcherDropdown`）**：
   - 置于品牌 Logo 右侧的 `48px` 顶栏中：有二级侧栏的模块位于 `ProjectSidebar` 顶栏（`/account` 保留「个人设置」），无二级侧栏的 `FamilyHomePage` 通过 `WorkspaceFrame` `headerLeading` 呈现，跨路由零跳动。
   - 菜单结构严格对齐 NocoDB Base 菜单：顶部「家族 ID + 一键复制」、分组「切换家族」（当前勾选 + 超过 5 个内部滚动 + 切换保留当前模块 +「管理 / 新建家族」）、分组「家族」（重命名家族、分享与邀请）、分组「数据」（导入数据）、底部「家族设置」与权限门控的红色「删除家族」。
3. **跨模块细节与 `1280px` 视口防裁切**：
   - `ProjectSettingsPage`：移除正文顶部重复 `<h1>` 与 `[家族名]` 胶囊，仅保留 `sr-only` 标题与紧凑副标题，收紧顶部留白（`py-5`）。
   - `ArticlesPage`：移除卷目视图重复「新建谱文」按钮，并将 `doc.updatedAt` 格式化为可读本地时间（`YYYY-MM-DD HH:mm`）。
   - `GenealogyCanvas`：移除内层多余 `border border-border` 与右下角 `React Flow` 英文水印（`proOptions={{ hideAttribution: true }}`）。
   - `WordToolbar` & `BookWorkspace`：谱文工具栏将横向滚动隔离在中间编辑区以固定右侧「预览 / PDF」按钮；谱书左栏允许在窄宽下平滑退让至 `MIN_BOOK_LEFT_PX`，防止 `1280px` 视口下右栏检查器裁切。

## 增补修订二（2026-12-27：22px 图标居中指示条、设置分隔线与 NocoDB 点阵世系画布）

1. **迷你图标轨精调（`ProjectMiniRail` & `useSlidingIndicator`）**：
   - 左侧滑动竖线改为 `4px × 22px`、右侧圆角 `0 3px 3px 0`，`useSlidingIndicator` 锚定 `[data-slot="rail-icon"]` 图标盒垂直居中对齐（不再拉满整个导航项）。
   - 在「设置」入口上方增加 `32px` 宽 `1px` 居中横线分隔符（`data-testid="nc-mini-rail-settings-divider"`），并将顶部品牌徽标 `activeProps={{ 'aria-current': undefined }}` 去重。
2. **世系画布 NocoDB 工作流风格重构**：
   - `default-light` 的 `--lineage-canvas-bg` 统一为 NocoDB 中性浅灰 `oklch(0.9821 0.0014 255)`（`#f8f9fa`），新增四主题令牌 `--lineage-canvas-dot`，在 `<ReactFlow>` 中启用 `<Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--lineage-canvas-dot)" />`（打印态自动隐藏）。
   - `CanvasToolbar` 升级为底部居中白色悬浮胶囊（`rounded-xl` + 柔和阴影）；移除 `LineagePage` 顶部 `40px` `workspace-frame-toolbar`，为画布释放最大纵向视野。
3. **预发巡检收口**：
   - `ArticlesPage` 移除二级工具栏重复「新建谱文」按钮；`FrontMatterSettingsForm` 与 `WorkbenchFormRows` 适配 `240px` 窄右栏排版，消除 `1280px` 视口下「题签框」「颜色」「谱名」「年份」裁切。

## 2026-12-27 修订（NocoDB 数据目录树重构 & 世系图标统一）

基于 NocoDB 数据侧边栏（文件夹 + 文档树）实测样式，进一步统一谱文目录、世系目录与世系图标：

1. **共享目录树组件升级（`Tree` / `StaticTree` / `TreeItem`）**：
   - 行高由 `32px` 收紧至 **`28px`**（`h-7`）、`6px` 圆角、行间距 `2px`，每层缩进统一为 **`22px`**，无左侧竖向引导线。
   - 统一 `24×24px` 节点图标槽位，消除文件夹与同级叶节点错位；文件夹默认显示中性色图标，行悬浮/聚焦时淡出图标并淡入旋转 `ChevronRight` 箭头切换展开/收起。
   - 选中态移除外框线，改用纯净 `--surface-active` 底色 + 主色文字与图标；行尾 `⋯`（`MoreHorizontal`）与 `+` 按钮统一为 `24×24px` 悬浮显隐。
2. **谱文目录 & 世系目录顶部操作区与文案统一**：
   - 移除原有计数条与小方框图标组，改为 NocoDB 同款通栏 `32px`「**+ 新建**」下拉菜单按钮（谱文：`新建谱文` / `新建文件夹`；世系：`新建世系图` / `新建文件夹` / `导入 GEDCOM`）；文件夹 `⋯` 菜单内置「展开全部 / 收起全部」。
   - 原「卷目」「分组」文案在目录树、默认文件夹命名及谱文页空态/工具栏中统一收口为「**文件夹**」。
3. **世系图标统一（`LineageTreeIcon`）**：
   - 将 `YunpuBrandLogo` 中的三分支谱系树 SVG 抽离为 `LineageTreeIcon`（`apps/web/src/components/icons/lineage-tree-icon.tsx`），同步替换 `ProjectMiniRail` 世系导航项（原 `GitBranch`）与 `LineageTreePanel` 世系节点（原 `GitFork`），`YunpuBrandLogo` 继续保留主色圆角底块复用该图标。

## 2026-12-27 修订（路线图第 3 步：全站控件高度、Ghost 按钮与细线网格密度覆写）

1. **全站基础表单与按钮高度收紧至 32px / 28px 紧凑基准**：
   - `Button`：`default` 由 `36px` 收紧至 **`32px`**（`h-8`，`13px` 字号），`sm` 为 **`28px`**（`h-7`，`12px` 字号），新增 `xs`（`24px`）、`icon-sm`（`28×28px`）、`icon-xs`（`24×24px`）；`ghost` 变体改为中性悬浮底色（`text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground`），`outline` 改为 `1px` 细线边框 + 克制悬浮底色。
   - `Input`、`PasswordInput`、`Select`、`FormSelect`、`Tabs` 默认高度统一收紧至 **`32px`**（`h-8`，`13px` 字号；`sm` 为 `28px`）；`DropdownMenu` 菜单项收紧至 `rounded-md px-2 py-1 text-[13px]` 并使用 `--surface-hover` 聚焦底色。
2. **细线网格表格密度原语（`Table`）**：
   - `Table` 外框统一为 `rounded-lg border border-border bg-card`，表头 `32px`（`h-8 bg-[var(--surface-subtle)]`）、数据行 `36px`（`h-9`），单元格启用 `1px` 细线纵横网格分隔（`border-r border-border/60 last:border-r-0`）与 `--surface-hover` / `--surface-active` 交互态。
   - `ProjectMembersDirectorySection` 成员名录表切换至统一 `Table` 细线网格原语。

## 2026-12-27 修订（默认主题色完全对齐 NocoDB 品牌蓝 `#3366FF`）

从 NocoDB 实测 `:root` 样式表提取完整品牌色阶（`--color-brand-500: #3366ff`、`--color-brand-600: #2952cc`、`--color-brand-50: #f0f3ff`），更新单一设计令牌源 `packages/design-tokens/tokens.json` 并同步 4 份派生产物：

- **浅色默认主题（`default-light`）**：
  - `--primary` / `--ring`：`oklch(0.5726 0.2338 265.28)`（精确 `#3366ff`，与纯白对比度 `4.68:1`，满足 WCAG AA）。
  - `--primary-foreground`：`oklch(1.0000 0 0)`（纯白 `#ffffff`）。
  - `--surface-active`：`oklch(0.9654 0.0164 274.82)`（精确 `#f0f3ff`，NocoDB `--nc-bg-brand` 选中浅蓝底）。
  - `--accent` / `--accent-foreground`：`#e4ecff` / `#2952cc`（NocoDB `--color-brand-600`，在 `#f0f3ff` 与纯白底上对比度 `5.98:1` / `6.62:1`）。
  - `--shadow-focus-halo` / `--shadow-field-focus`：`0 0 0 2px rgb(51 102 255 / 0.18)`。
- **深色默认主题（`default-dark`）**：
  - `--primary` / `--ring`：`oklch(0.7150 0.1550 267.00)`（`#779eff`）、`--accent` `#1f2d50`、`--accent-foreground` `#bdd2ff`、`--surface-active` `#202e53`，全项通过 WCAG AA（≥ `6.29:1`）。
- **小程序同步**：`tokens.wxss`、`theme.json`、`theme-presets.generated.js` 同步切换至 `#3366ff`（浅色）与 `#779eff`（深色）。

## 2026-12-27 修订（目录树交互与 NocoDB 实机图标/拖拽阴影/更多弹窗像素级对齐）

基于 `app.nocodb.com` 实机 DOM 与拖拽采集，对目录树（`Tree` / `StaticTree` / `TreeItem` / `ArticleTreePanel` / `LineageTreePanel`）进行细节精修：

1. **文件夹图标与折叠交互**：移除文件夹悬停折叠箭头，统一仅展示 NocoDB 同款带 15% 浅色填充的闭合/展开文件夹图标（`NocoFolderIcon` / `NocoFolderOpenIcon`）；单击与双击文件夹统一仅切换折叠/展开，不再触发重命名，并移除 `ArticlesPage` / `LineagePage` 的文件夹详情页分支（`activeId` 严格只指向谱文或世系图叶子节点，新建文件夹也不跳转当前编辑态）。
2. **子项图标与文件夹名严格对齐**：行内采用 `pl-2`（8px）+ `w-4 h-4`（16px 图标）+ `gap-2`（8px），文件夹名起点为 `32px`；`Tree` / `StaticTree` 缩进设为 `indentationWidth = 24`，使子项首图标起点 `24 + 8 = 32px` 与文件夹名称首字严格对齐。
3. **整行阴影拖拽投影**：拖拽排序占位移除原 2px 蓝色横线与圆点，统一渲染 NocoDB `.ghost` 同款 `28px` 高圆角浅灰实底阴影区（`bg-border` / `#e7e7e9`）；拖入文件夹时目标文件夹行高亮浅灰底色。
4. **NocoDB 原版图标与更多弹窗**：引入 `NocoPlusCircleIcon`（16×16 品牌蓝实心圆底反白加号）及线框版 `NocoFolderOpenIcon` / `NocoFolderIcon`（分别对应「全部展开」「全部折叠」）；基于 Radix `DropdownMenu` 与 `DropdownMenuSub` 抽离共用 `TreeNodeMoreMenu`：
   - 文件夹更多弹窗：`全部展开` / `全部折叠` / 分割线 / `重命名文件夹` / 分割线 / `删除文件夹`。
   - 谱文/世系更多弹窗：顶部 ID 一键复制行（`谱文 ID` / `世系 ID`） / 分割线 / 重命名 / 编辑属性或编辑世系 / 复制谱文（谱文专属）/ `移动到...` 子菜单（含文件夹列表、新建文件夹并移入、移出文件夹）/ 导出 GEDCOM（世系专属）/ 分割线 / 删除。

## 2026-12-27 修订（谱文编辑器 NocoDB 纯白流式画布与单顶栏交互重构）

基于 `app.nocodb.com` 文档编辑器实机采样式样，将谱文编辑器从「灰底分页纸面 + 默认常驻双行 Word 工具栏 + 底部状态栏」重构为纯白流式专注写作体验，同时完整保留谱书排版的所见即所得链路：

1. **纯白无界流式写作画布（`FlowArticleStage` & `.article-flow-prose`）**：
   - 默认以纯白流式画布（`772px` 居中，支持 `全宽模式` 与 `默认 / 宋体 / 楷体` 三档阅读字体，状态持久化至 `localStorage`）替代分页纸面，关闭编辑器内分页装饰与只读注入标题头，显著降低长文编辑与中文输入法延迟。
   - 画布顶部提供直接可编辑 H1 谱文标题（实时同步左侧目录树与顶栏面包屑）及 NocoDB 风格单行更新者元信息（`更新者 某某 YYYY-MM-DD HH:mm`，去掉副标题与作者行、不放装饰封面图）；谱书分页、版心与竖排校样完全承接在右上角「**预览**」与「**PDF**」导出中。
2. **统一 48px 单顶栏与面包屑切文器（`ArticlesPage` & `ArticleHeaderControls`）**：
   - `WorkspaceFrame` 面包屑末项支持自定义 `render`，谱文页末项升级为可点击文档切换下拉菜单（`📄 篇名 ⌄`，支持按文件夹标注快速切换同家族谱文）。
   - `WordArticleEditor` 通过 `createPortal` 将右侧操作条注入 `WorkspaceFrame.headerActions`：`排版` 浮层（收口字体/字号/行距/缩进/横竖排/繁简转换/图片库/多谱书版式切换）、`格式栏` 展开切换（默认收起 `WordToolbar`，按需展开）、`预览`、`PDF`、`⋮ 更多` 菜单（三档字体卡片、全宽模式开关、编辑属性、复制谱文、`导出为 › Markdown / HTML / PDF`、删除谱文，以及底部字数统计/更新时间/谱文 ID 一键复制）；同步移除底部 `ArticleStatusBar`。
3. **NocoDB 风格单行悬浮选区栏（`ArticleBubbleMenu`）与分组 `/` 斜杠菜单（`SlashCommandMenu`）**：
   - 选中文字悬浮条 1:1 复刻 NocoDB `.nc-doc-bubble-toolbar`（含原版 16×16 线框/填充图标与方框 `A` 颜色按钮，移除 `正文` 按钮）：`Bold / Italic / Underline / Strike / Colour(A) / Code Block | H1 / H2 / H3 | Quote / Bullet List / Ordered List / Task List(预留) | Link(预留) / Comment(预留) | AI(预留)`；再次点击已激活标题可还原正文。
   - `/` 斜杠菜单升级为家谱语义三分组（`标题` / `列表` / `谱文块`：引用块、分割线、双行小注、插入图片、数据表格、分页符、提及族人），并新增纯前端 Markdown（`.md`）与独立 HTML（`.html`）导出能力。
