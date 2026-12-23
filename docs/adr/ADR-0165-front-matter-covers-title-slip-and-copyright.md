# ADR-0165：封一至封四结构重组、题签框与版权页扩展

- **状态**：已采纳（2026-12-23）
- **关联**：ADR-0161、ADR-0162、ADR-0163、ADR-0164

## 背景

在 ADR-0164 合并后，经实际检视与用户拷问确认以下体验与出版域模型需进一步收敛：
1. 封面设置中「颜色」与「暗纹」不应合并为一行，应恢复各自一行，并新增「题签框」（白色 / 鎏金）。
2. 在「家族信息」或「版式设置」中切换体例模板时，右侧实时预览应一律切回封一/封四封面，便于立刻观察体例对封面与装帧的影响。
3. 封四「保管语」开关每次从关闭重新打开时，应重置并带出默认值「内部资料·妥善珍藏」。
4. 封四印章与保管语的位置和尺寸需按出版与精装封底最佳实践统一收口。
5. 「封面扉页」Tab 的分组与字段需贴合传统四封 + 扉页 + 版权页实务：
   - 「扉页模板」改名为「扉页内容」，单行展现；移除「编委会名单」，新增「编撰日期」（与 `compilationDate` 同源）与「领谱字号」（沿用 `receiptNoMode` 三模式）。
   - 封面封底重组为「封一 / 封二 / 封三 / 封四」，其中封二与封三各提供单个「内容」字段（默认空，留空渲染素白衬页）。
   - 新增「版权页」分组，包含谱名、编纂单位/主编、印制日期、开本、印张、印数。

## 决策

1. **题签框（`coverTitleSlipStyle?: 'white' | 'gold'`，默认 `'white'`）**：
   - 线装（欧式/苏式）控制题签底纸与双框色：`white` 为素宣白底 + 深色双框，`gold` 为暖金镶边 + 鎏金双框。
   - 现代封面同步联动上下装饰线与主标题色（素白 vs 鎏金），确保所有体例切换均有清晰视觉反馈。
2. **封四印章与保管语比例（DOM 与 PDF Canvas 同源）**：
   - 线装封底：印章距底 `20%`、尺寸 `34`；保管语距底 `9%`、`11px`、字距 `0.24em`、不透明度 `0.78`。
   - 现代封底：印章距底 `22%`、尺寸 `38`；保管语距底 `8%`、`11px`、字距 `0.26em`、不透明度 `0.78`。
3. **封二 / 封三衬页内容（`coverInsideText` / `backCoverInsideText`）**：
   - 默认空字符串；留空保持纯素白衬页，填写后居中留白、宽松行距排版（DOM 与 PDF Canvas 同步）。
4. **扉页与版权页扩展字段**：
   - 扉页「编撰日期」复用 `compilationDate`；「领谱字号」沿用 `receiptNoMode`（`hidden` / `blank` / `manual`），`manual` 时展开 `archiveCode` 输入框。
   - 版权页复用 `bookName`、`publisher`、`editor`、`issueDate`，新增可选 `bookFormat`（默认由 `paperSize` 派生且支持覆盖）、`printSheets`、`printRun`；留空不渲染占位假数据。
5. **交互修正**：
   - `handleSelectPreset` 切换体例模板后强制 `setActiveSpreadId('cover')`。
   - 保管语开关重新开启时无条件写回 `summary: FRONT_MATTER_CUSTODY_NOTE`。
   - 颜色、暗纹、题签框在「封一」卡片中各自独立成行。

## 后果

- 需同步更新 `packages/shared`、`packages/genealogy-core`、OpenAPI 契约与生成客户端、`bookFrontMatter`、`frontMatterScene`、`FrontMatterCoverViews`、`pdfFrontMatterCover`、`pdfFrontMatterRenderer` 与 `ProjectUnifiedSettingsSection`。
