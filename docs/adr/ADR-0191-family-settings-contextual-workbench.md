# ADR-0191: 家族默认版式设置对齐谱书三栏上下文工作台

## 状态
已采纳（2026-12-25）

## 背景
- ADR-0188 与 ADR-0190 已将单册谱书工作台升级为「左常驻大纲 + 中上下文编辑区 + 右默认单页实时预览」三栏壳层，并按节点切片复用 `BookStyleWorkbench(contextSection=...)`。
- 家族默认版式设置（`/projects/$projectId/settings?section=settings` → `FamilyLayoutSettingsSection`）仍停留在旧版「选择封面 | 设置版式」两 Tab 独立壳层，与谱书工作台交互心智割裂，且在 `BookStyleWorkbench` 中保留了双轨分支。

## 决策
1. **统一三栏上下文工作台**：家族默认版式设置采用与谱书工作台完全一致的三栏分屏结构——左侧常驻大纲（默认 260px、可拖拽/折叠至 40px）、中栏上下文设置面板（默认 400px、可拖拽）、右栏默认单页实时预览（`BookUnifiedReaderStage` `defaultSpreadMode={false}`、`compactWorkbench`、支持折叠与展开）。
2. **精简大纲去除内容槽位**：从谱书 9 槽位蓝图（ADR-0186）中去除仅承载单册内容的「卷首、正文、附录」，左侧固定展示 6 个版式结构槽位：**封面（封一/封二）→ 扉页（正面/反面）→ 目录 → 索引（检索表）→ 世系（世系图/世系表）→ 封底（封三/封底）**；顶栏放置「全局参数」齿轮入口，默认选中 **封面（封一）**（当 `initialFocus='layout'` 时自动落到 **全局参数**）。
3. **全局参数与谱文默认排版不丢失**：家族 `global` 面板顶部展示默认谱书信息（默认谱名、默认卷号、默认卷名、默认年份、默认修次、默认编者、默认编纂日期，不含单册专属的「存档号」），下方复用 `BookLayoutSettingsPanel(visibleSections=['preset', 'general', 'style'])`，保留体例预设、装订/开本、谱文排向与字号、边框版心等全局默认参数。
4. **收口旧版两 Tab 壳层**：移除 `BookStyleWorkbench` 中不再使用的「选择封面 | 设置版式」两 Tab 模式与 `BookModeSegmentedBar`，使其成为纯粹的单轨 `contextSection` 内核（`family` 独立三栏模式与 `book` 嵌入切片模式共享同一套切片表单）。

## 影响
- 家族设置与谱书设置拥有完全一致的目录导航、切片表单与单页预览联动体验，降低学习与维护成本。
- 删除冗余的双轨模式切换代码，减少后续版式项演进的回归风险。
