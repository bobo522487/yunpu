# ADR-0170: 封一年份与扉页编撰日期解耦、封四郡望堂号开关及家族卡片双入口

- **状态**：已采纳
- **日期**：2026-12-23
- **关联**：ADR-0156、ADR-0162、ADR-0167、ADR-0169

## 背景

1. 封一「年份」与扉页「编撰日期」此前共用 `compilationDate`，导致封一简写年份（如 `2026年` / `丙午年`）与扉页完整编撰日期（如 `公元二零二六年岁次丙午仲春`）相互覆盖。
2. 封四（封底）顶部的郡望、堂号展示此前强绑定现代精装体例与封一开关，既无法在封四独立开关，也未覆盖古籍线装封底。
3. 随着 ADR-0169 将「家族信息」与「家族设置」拆分为独立入口，家族卡片右上角仍只有单个「设置」图标且默认跳转至 `section=info`，与侧边栏双入口心智不一致。

## 决策

1. **封一年份独立字段 `coverYear`**：
   - 在 `BookPublishingMetaSchema` 与 `FamilyFrontMatterDefaultsSchema` 中新增可选字段 `coverYear`（max 40）。
   - 封一优先读取 `coverYear`（填什么直接展示什么，清空则隐藏；历史老数据未设 `coverYear` 时平滑回退读取 `compilationDate`）；扉页「编撰日期」继续独立读取 `compilationDate`，两处互不影响。
2. **封四独立「郡望」「堂号」开关**：
   - 在 `BookPublishingMetaSchema` 与 `BookLayoutConfigSchema` 新增 `showBackCoverJunwang`、`showBackCoverHallName`。
   - 现代精装与古籍线装封底均支持在顶部居中横排显示（两项均开启时以 `·` 连接），同时打通 Web 预览（`FrontMatterCoverViews.tsx`）与 PDF 导出（`pdfFrontMatterRenderer.ts`）。
   - 默认值：现代体例默认开启，欧式/苏式古籍线装默认关闭，切换体例预设时同步重置。
3. **家族卡片右上角双入口图标**：
   - 保留 `canAccessSettings` 角色门控，右上角横向并排两个圆形浮动按钮：左「家族信息」（`Info` 图标 → `section=info`），右「家族设置」（`Settings` 图标 → `section=settings`）。
