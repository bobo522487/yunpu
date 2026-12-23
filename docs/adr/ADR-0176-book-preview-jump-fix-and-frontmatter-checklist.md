# ADR-0176: 谱书预览跳页防锁死修复与封扉六页目录双向联动

- **状态**: 已采纳
- **日期**: 2026-12-23
- **关联**: ADR-0173（谱书一体化工作台）

## 问题根因

1. **点击左侧谱文后预览卡死**：`BookUnifiedReaderStage` 响应外部 `targetPageNumber` 的 `useEffect` 将 `jumpToPageIndex` 列为依赖，而 `jumpToPageIndex` 自身又依赖当前对页索引 `safeSpreadIdx`。用户一旦点击左侧任意条目（`targetPageSeq > 0`），此后每次手动翻页改变 `safeSpreadIdx` 都会重新触发该 `useEffect`，瞬间把视图弹回原跳转页，表现为预览卡死。
2. **装帧页不可见/不可直达**：编译引擎 `buildFrontMatterPages` 默认已将封一、封二、扉页正面、扉页反面（牌记）、封三、封四全部编入 `liveEdition.pages`，但左侧内容清单未展示这 6 页，用户既不知道已自动收录，也无法点击直达预览。

## 决策

1. **单次消费外部跳页指令 + 物理页索引精确对齐**：
   - 在 `BookUnifiedReaderStage` 中引入 `lastHandledTargetSeqRef` 与 `jumpToPageIndexRef`，确保每个 `targetPageSeq` 仅触发一次跳页，绝不干扰后续手动翻页与键盘 `←`/`→` 翻页。
   - 新增 `onActivePagesChange` 回调，在右侧翻页时回传当前可见的 1-based 物理页索引数组，实现左右两栏高亮双向联动。
   - `BookWorkspace` 按 `liveEdition.pages` 物理下标（1-based）映射每个目录节点，避免设定起始页码（`startPageNo > 1`）时跳页偏移。
2. **左侧清单首尾自动展示固定装帧页**：
   - 顶部展示「**封面与扉页**」（封一 / 封二 / 扉页正面 / 扉页反面 · 牌记），右上附「改样式」快捷入口直达谱书外观设置。
   - 底部展示「**封底**」（封三 / 封四）。
   - 所有装帧页均为只读不可删、不入总目录，点击直接跳转右侧预览并与右侧翻页双向高亮。
