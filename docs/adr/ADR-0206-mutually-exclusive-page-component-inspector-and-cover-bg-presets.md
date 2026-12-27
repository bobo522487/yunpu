# ADR-0206：谱书编辑器右侧互斥属性面板、上下分栏组件清单与装帧预设底图

- **状态**：已采纳（替代 ADR-0204 中的「页面 / 组件双 Tab 检查器」）
- **日期**：2026-12-27
- **相关**：ADR-0201（谱书画布组件直点编辑）、ADR-0204（空谱书容器、按需固定页与单页聚焦编辑画布）、ADR-0205（流式篇目与篇内连续编辑画布）

## 背景与问题

在 ADR-0204 与 ADR-0205 落地后，实际在谱书工作台交互测试中暴露出两类缺陷与三项信息架构痛点：

1. **侧边栏点击谱文闪烁后失去高亮**：编辑态下 `BookFocusedCanvasStage` 仅挂载当前节点的编译切片并向 `BookUnifiedReaderStage` 传入单页列表，导致 `onActivePagesChange` 发出 `[1]`；而 `BookWorkspace` 未给 `BookContentChecklist` 传递 `lockHighlightToSelection={!launchPreviewOpen}`，使侧边栏高亮被第 1 页（`binding:cover`）反推覆盖。
2. **封二点击错链至封四**：`bookFocusedCanvas.ts` 的 `resolveFocusedCanvasPages` 仅判断了 `cover` 与 `title_page | copyright`，导致 `cover_inside`（封二内衬）落入兜底的 `back_cover` 分支且默认聚焦封四；同样 `back_cover_inside`（封三内衬）也被强制落在封四。
3. **右侧「页面 / 组件」双 Tab 导致心智与边界混乱**：
   - 切换侧边栏任意条目时，编修者希望右侧先干净地呈现「页面设置」，不混入组件设置；只有点击画布组件（或从组件清单点选）时，才互斥地切换为仅显示「组件设置」。
   - 原「页面设置」中混入了可在画布点击定位的字段输入框（如封一的谱名、卷号、年份、修次、堂号等），与组件设置重复。
   - 封一等装帧页面缺乏开箱即用的内置预设底图，仅靠上传自定义图片门槛偏高。

## 决策

### 1. 右侧检查器改为「上互斥属性 + 下可折叠组件清单」上下分栏

- **移除顶部 `页面属性 | 组件属性` 双 Tab**。
- **上半区（互斥属性区）**：
  - 切换左侧页面树任意条目时，自动清空组件选中态，仅展示 **页面设置**。
  - 点击画布中可定位组件（或点击下半区组件清单行）时，上半区互斥切换为仅展示 **组件设置**，顶部提供 `← 返回页面设置` 按钮；按 `Esc` 键或点击画布空白处、或再次点击已选中的组件清单行均可返回 **页面设置**。
- **下半区（常驻可折叠「组件清单」）**：
  - 仅在存在画布可点击组件的页面（`cover`、`title_page`、`copyright`、`back_cover`、`canvas_page`）展示，默认展开、支持一键折叠；支持高亮当前选中组件与小眼睛显隐开关。
  - 在无画布可点击组件的页面（`cover_inside`、`back_cover_inside`、谱文、总目、检索表、世系等）自动隐藏下半区，将 100% 高度留给 **页面设置**。

### 2. 页面设置与组件设置的黄金归属边界

确立统一判定规则：**「只要不能在页面上点击定位的，都属于页面设置；能在页面上点击定位的，都属于组件设置」**。

- 所有页面节点均具备 **页面设置**。
- 在谱书低代码右侧检查器的页面设置态（`pageVisualOnly = true`）：
  - 封一页面设置仅展示页面级视觉属性：**颜色模板、背景图片（内置预设 + 自定义上传）、暗纹、题签框**；谱名、卷号、卷名、年份、修次、郡望、堂号等画布可点击字段归入组件设置。
  - 扉页 / 牌记 / 封四页面设置同理，仅保留模板、底图与非画布直点项；家族母版独立设置页保持完整表单不变。
- 修复 `BookPageComponentList` 中扉页（`title.`）与封底（`back.`）组件 ID 前缀不匹配问题，确保各页组件清单与画布组件注册表严格对齐。

### 3. 装帧内置预设底图（零数据库迁移、Web 与 PDF 同源）

- 新增纯域模块 `bookCoverBgPresets.ts`，内置 6 套中式谱书矢量预设底图（`preset:xuan_gold` 洒金宣纸、`preset:qinglv_landscape` 青绿山水、`preset:yunjin_cloud` 云锦祥云、`preset:songzhu_shadow` 松竹墨影、`preset:indigo_cloth` 靛蓝织锦、`preset:cinnabar_brocade` 朱砂绫锦）。
- 复用既有 `publishingMeta.customPageImages`（`FrontMatterBgImagesSchema`，`z.string().max(1000)`）持久化 `preset:<id>` 令牌或自定义图片 URL，**无需数据库迁移与 OpenAPI 变更**。
- 在 `bookFrontMatter.ts` 的 `resolveBgUrl` 统一将 `preset:<id>` 解析为内联 SVG Data URI，使 Web 画布预览与 PDF 导出天然同源一致。

### 4. 修复侧边栏谱文高亮与封二 / 封三切片路由

- `BookWorkspace.tsx` 向 `BookContentChecklist` 传入 `lockHighlightToSelection={!launchPreviewOpen}`，编辑态严格锁定侧边栏高亮至当前选中节点。
- `bookFocusedCanvas.ts` 的 `resolveFocusedCanvasPages` 与 `resolveFixedPageKeyFromTarget` 显式区分 `cover` / `cover_inside` 与 `back_cover_inside` / `back_cover`，点击封二直达封二内衬、点击封三直达封三内衬。

## 影响与权衡

- **优点**：页面设置与组件设置职责零重叠；低代码工作流更直观；6 套预设矢量底图零外链依赖、离线与 PDF 导出稳定；无后端 Schema 变更风险。
- **权衡**：既有依赖双 Tab 文案的测试需同步迁移至上下分栏与互斥检查器断言。
