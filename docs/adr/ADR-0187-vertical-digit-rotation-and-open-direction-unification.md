# ADR-0187：竖排数字顺时针旋转 90° 与全仓「古籍右开 / 现代左开」方向统一

- 状态：已采纳
- 日期：2026-12-25
- 关联：ADR-0105、ADR-0185、ADR-0186、GB/T 15835 §13

## 背景

1. 欧式竖排世系图中的 `︵接28页︶` / `︵转35页︶` 在 Web 端误用 `text-combine-upright: all`（纵中横），在 PDF 端未旋转直接横向正立绘制，违反用户已明确要求的 GB/T 15835《出版物上数字用法》第 13 条（竖排必须保留的阿拉伯数字、外文字母与符号顺时针旋转 90°）。
2. 全仓多处存在左右方向混淆与反序：
   - 设置面板将 `openDirection: 'right'`（线装默认）标为「右翻」，而预览器左箭头提示「下一页（向左翻）」，术语与箭头语义直接相反，易导致用户误选 `left`；
   - 竖排目录页（TOC）在 Web（`flex-row`）与 PDF（`colX += colStep`）均将「目录」置于最左侧并自左向右排布；
   - 竖排族丁检索表（`lineage_index`）在 Web 从左往右填列，与 PDF（自右向左）分裂；
   - `BookPageViewer` 忽略 `openDirection`，写死 `ArrowRight` 下一页且双页槽位固定左小右大；
   - `resolvePageBanxinSide` 未透传 `pages`，导致含真实封二（`cover_inside`）的新版谱书在 PDF 导出、单页预览、侧栏缩略图与排版引擎中出现版心奇偶错位 1 页。

## 决策

1. **GB/T 15835 §13 竖排数字顺时针 90° 旋转（Web + PDF 1:1）**
   - 欧式竖排世系图 `︵接X页︶` / `︵转Y页︶`、苏式竖排世系图 `上承X页` / `下接X页`、竖排目录阿拉伯页码与条目内数字全部统一：Web 移除 `textCombineUpright: 'all'` 并采用 `writing-mode: vertical-rl; text-orientation: mixed`；PDF 统一通过 `tokenizeVerticalRegisterText` + `drawVerticalTokensColumn` 以 `rotate(Math.PI / 2)` 绘制（并由 `RecordingDrawContext` 自动记录 `rotateDeg: 90` 供矢量印刷复放）。
   - 欧式节点下方微型书页徽标（图标 + 数字）保留紧凑横排。

2. **统一「开本方向」术语与文案（ADR-0105）**
   - 底层枚举 `openDirection: 'right' | 'left'` 保持向后兼容，不迁移历史数据。
   - 设置项统一为「开本方向」：`古籍右开`（`right`）/ `现代左开`（`left`）；预览器箭头提示统一为 `下一页 (←)` / `上一页 (→)`（古籍右开）与 `上一页 (←)` / `下一页 (→)`（现代左开）。

3. **全仓预览器导航与双页槽位收口**
   - `BookUnifiedReaderStage`、`BookFlipReaderSpreadView`、`BookPageViewer`、`BookLayoutStep` 统一经 `resolveSpreadVisualSlots` + `resolveDirectionStep` 驱动；独立阅读器（`BookUnifiedReaderStage` 与 `BookPageViewer`）补充 `PageUp`（上一页）/ `PageDown`（下一页），嵌入式版式编辑预览 `BookLayoutStep` 保留点击翻页箭头以免劫持表单滚动。

4. **竖排目录与竖排检索表统一自右向左（RTL）**
   - 竖排目录 Web（`flex-row-reverse`）与 PDF（标题置右侧、`colX -= colStep`）统一自右向左排布；
   - 竖排族丁检索表 Web 古籍方格版与现代笔画竖排版均改为自右向左列序，PDF（`drawLineageIndexPage` 古籍与现代分支）同步按 `tableDirection === 'vertical'` 自右向左填列。

5. **同源修复 `resolvePageBanxinSide` 封二奇偶对齐**
   - `resolvePageBanxinSide` 新增可选 `pages` 参数并透传至 `buildFlipSpreads`，`buildFlipSpreads` 在提供非空 `pages` 提示时即可识别封面与真实封二（`cover_inside`），兼容动态分页扩容场景；同步更新 PDF 导出、单页预览、侧栏缩略图与排版引擎全部调用点。

## 影响与约束

- 严禁在竖排中文标注中回退使用 `text-combine-upright: all`。
- 新增任何预览器或导出渲染路径必须复用 `resolveSpreadVisualSlots`、`resolveDirectionStep`、`resolvePageBanxinSide(..., pages)` 与 `drawVerticalTokensColumn`。
