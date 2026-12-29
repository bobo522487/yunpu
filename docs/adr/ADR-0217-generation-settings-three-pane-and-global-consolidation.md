# ADR-0217: 生成设置三栏谱书同构布局、全局分组收口与封面开关化

- **状态**: 已采纳 (Accepted)
- **日期**: 2026-12-29
- **关联**: ADR-0214（家族生成设置完整还原与 NocoDB 统一风格）、`BookStyleWorkbench.tsx`、`BookInlineFamilyLayoutInspector.tsx`、`BookLayoutSettingsPanel.tsx`、`FrontMatterSettingsForm.tsx`、`familyManagementSection.ts`

## 背景

在完成生成设置 12 项与 NocoDB 风格统一（ADR-0214）后，实际使用中仍存在布局割裂与字段重复问题：

1. **三栏顺序与谱书编辑器不一致**：生成设置工作台内部为「左属性栏 + 右预览区」，与谱书编辑器「左侧目录 | 中间预览区 | 右侧属性区」的空间心智相反；
2. **「样式」与「字体」拆分过细且存在冗余分组**：「样式」下嵌套独立的「样式设置」卡片（仅含简繁转换、起始页码、显示堂号），而「字体」单独占一个侧栏入口；
3. **文案冗余与字段重复**：「默认谱书信息」及内部字段均带「默认」前缀；「年份」与「编纂日期」在渲染层实质重复（`coverYear` 默认回退读取 `compilationDate`）；「封面-封一」重复展示谱名/卷号/卷名/年份/修次五个文本输入框，与「扉页-正面」的开关交互不一致。

## 决策

### 1. 生成设置采用与谱书编辑器同构的三栏布局

- 复用现有左侧家族设置二级目录作为左栏，将 `BookStyleWorkbench` 内部调整为 **中间实时预览区（`flex-1`） + 右侧属性栏（`useBookEditPaneWidth(false, { edge: 'right' })`，左缘拖拽调宽）**，移动端保留「属性 / 预览」切换条。

### 2. 侧栏精简为 11 项，「样式 + 字体」合并为「全局」

- `GENERATION_SETTINGS_FOCUS_ITEMS` 由 12 项精简为 **11 项**：`全局 / 封面-封一 / 封面-封二 / 扉页-正面 / 扉页-反面 / 目录 / 检索表 / 世系图 / 世系表 / 封底-封三 / 封底-封四`；
- 旧链接参数 `?focus=style` 在 `parseGenerationSettingsFocus` 中自动映射回 `'general'`（全局），保证零破坏兼容。

### 3. 「全局」属性栏三分组收口（同步至谱书编辑器「全书设置」）

1. **谱书信息**：去掉「默认」二字，包含 `谱名`、`卷号`、`卷名`、`修次`、`编者`、`编纂日期`（合并原重复的「年份」，修改时清空旧 `coverYear` 覆盖，Schema 保留可选 `coverYear` 兼容历史数据）、`起始页码`；
2. **全书体例**：`标准体例`、`装订方式`、`纸张尺寸`、`页面边框`、`页眉样式`、**`显示堂号`**（紧跟页眉样式之下）、`页码样式`；
3. **字体设置**：`正文`、`标题 1`、`标题 2`、`标题 3`、`行距`、**`简繁转换`**（整体移除原「样式设置」分组）。

### 4. 「封面-封一」文本输入框改为显隐开关（双端渲染同步）

- 在 `packages/shared` 与 `bookFrontMatter.ts` 中补齐封面 5 项显隐开关（默认全开，向后兼容历史 `showCoverVolume`）：
  - `showCoverBookName`（谱名）
  - `showCoverVolumeNo`（卷号）
  - `showCoverVolumeTitle`（卷名）
  - `showCoverCompilationDate`（编纂日期）
  - `showCoverEditionRound`（修次）
- `FrontMatterSettingsForm` 中「封面-封一」去掉重复输入框，统一改用与「扉页-正面」一致的 `InspectorSwitchRow` 开关，并在家族生成设置与单册谱书编辑器、Web 预览与 PDF 导出两端同步生效。

## 影响

- 家族「设置 → 生成设置」与「谱书编辑器」在空间布局、属性分组及封面/扉页显隐交互上达成完全一致；
- 历史数据无需迁移，未配置的封面开关默认全开，`?focus=style` 自动回落到「全局」。
