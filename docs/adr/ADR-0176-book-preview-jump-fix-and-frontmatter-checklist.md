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

## 2026-12-23 修订（章节编排恢复、封面命名收敛与卷首/总目免页码）

1. **修复排序失效并恢复完整章节编排**：
   - 修复 `BookContentChecklist` 调用 `move_node` 漏传 `volumeId` 与 `parentChapterId` 导致非首卷及章节内上下移动无效的缺陷；
   - 拆分 `BookContentChecklistVolume.tsx`，在单栏极简视觉内补齐「+ 章节」、章节内联重命名、向指定章节添加谱文、章节整体上下移/移除，并接入 `@dnd-kit/core` + `resolveCatalogDropCommand` 实现跨章节/跨卷拖拽排序与上下按钮双轨微调。
2. **「封面」分组命名与装帧页角标收敛**：
   - 顶部装帧分组由「封面与扉页」改名为「**封面**」，4 项固定命名为「封面（封一）」「内页（封二）」「扉页（正面）」「扉页（反面）」；底部「封底」对称命名为「内页（封三）」「封底（封四）」。
   - 装帧页不再在清单右侧显示 `第X页` 物理页角标，保留点击直达预览与双向高亮。
3. **卷首与谱书总目不计入正文印刷页码**：
   - 新增 `isUnnumberedBookPage(page)`，将装帧 6 页、空白补白、`preface`（卷首）与 `toc`（谱书总目）统一纳入免页码范围：不消耗正文页码（正文严格从 `startPageNo` 起编，默认第 1 页）、版心/页脚不印刷页码（`resolvePageChromeSpec` 输出空 `pageCode`/`pageNumberLabel`）、清单中卷首不展示 `P.x` 角标，同时保留 `physicalPageRanges` 精准跳页能力。
