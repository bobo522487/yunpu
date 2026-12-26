---
status: accepted
---

# ADR-0194: 一级「设置」导航、二级家族目录、分体例参数桶与封面归还谱书

- **日期**: 2026-12-26
- **关联**: ADR-0143、ADR-0171、ADR-0180、ADR-0191、ADR-0192、ADR-0193、`GLOSSARY.md`
- **修订**: 部分修订 ADR-0193——将封面 / 封二 / 扉页（正反面）/ 封三 / 封底的视觉与文案所有权归还单本谱书；内页体例与生成参数继续以家族为唯一真相源（`layoutOverride` 仍废止生效）。

## Context

ADR-0193 将标准体例收口为 5 套 4 字预设后，实践中暴露三类结构问题：
1. 标准体例入口藏在「家族设置」内部齿轮图标下，路径过深；外层管理栏与内部 `FamilySettingsOutline` 形成双侧边栏。
2. 5 套体例共用同一份平铺参数，切换体例会覆盖用户在另一套体例上调好的世数、图谱样式、行传样式或边框等个性参数。
3. 同一家族下的多部谱书需要各自独立的封面、扉页与封底视觉，而非全部被迫共用同一套家族封面。

## Decision

1. **顶层一级「设置」导航与个人设置解耦**
   - 左侧主导航（`ProjectMiniRail`）新增第 5 个两汉字入口 **`设置`**（`/projects/:projectId/settings`，查看者无权访问时隐藏）。
   - `/projects/:projectId/settings` 侧栏标题为「家族设置」，仅承载家族域；`/account/*` 侧栏标题为「个人设置」，仅承载个人 4 项，彻底解耦。

2. **家族管理二级目录（取消内部双侧边栏）**
   - 「基础与配置」改为：`家族信息` → **`体例设置`**（二级 5 项：`现代横排`、`欧式竖排`、`欧式横排`、`苏式竖排`、`苏式横排`，当前生效项标注「当前」）→ **`生成设置`**（二级 5 项：`样式`、`字体`、`检索表`、`世系图`、`世系表`；不设空「目录」与「封面扉页」子项）。
   - 「生成设置」移除内部 `FamilySettingsOutline`，统一为「外层二级导航 + 中栏设置 + 右栏实时预览」。

3. **5 桶 `presetProfiles` 持久化与即时生效交互（零 SQL migration）**
   - 在 `FamilyLayoutConfigSchema`（JSONB）新增 `presetProfiles`（显式 5 键映射），分别持久化 5 套体例的 11 项个性化参数：
     - `lineageTreeGenerations`、`lineageTreeVariant`、`registerStyle`、`eulerChartMode`（仅五世分格显示）、`bindingStyle`、`paperSize`、`borderStyle`、`generationTitleBorderStyle`、`headerStyle`、`pageNumberStyle`、`photoDisplayMode`。
   - **「体例设置」采用即时生效**：左侧按钮格 + 右侧「样式范例」实时预览；点击二级体例项或任意选项按钮即刻切换/保存（无「保存并应用」按钮，无「恢复默认」按钮）；只读成员可切换查看预览而不落盘。
   - **严格互斥**：「生成设置」仅保留全族共性字段（`样式`：简繁转换、显示堂号、默认起始页码；`字体`：正文/标题 1–3 与行距；`检索表`：显示与列数；`世系图`：显示、收录范围、显示配偶；`世系表`：显示、排序、同父排行、手工传记、行传自定义、两类断句符号），切换体例绝不覆盖共性字段。

4. **封面 / 扉页 / 封底归还单本谱书**
   - `composeBookLayoutConfig` 恢复单册 6 项视觉键合并（`pageTemplates`、`fieldStyles`、`customPageBgModes`、`customPageImages`、`coverPattern`、`coverTitleSlipStyle`），仍剥离 `layoutOverride` 与 `presetProfiles`。
   - 谱书编辑器开放封一、封二、扉页正面/反面、封三、封底的完整独立配置（`contentOnly={false}`）；目录 / 索引 / 世系图 / 世系表在具备编辑权限时直接在谱书编辑器右栏内嵌体例与生成设置即时回写家族 `layoutConfig`（参见 ADR-0196 v4），无编辑权限者维持只读卡。

5. **小程序端对齐**
   - `subpackages/family-manage/layout.js` 切换预设时快照当前体例个性字段到 `presetProfiles` 并还原目标体例已保存的个性字段，保留全族共性字段。

## Consequences

- 一级「设置」与二级目录使 5 套体例和 5 类生成设置均一步可达，不再出现双侧边栏。
- 5 套体例各自独立记忆个性参数，且切换体例不冲掉字体与行传共性配置。
- 同一家族的多部谱书拥有独立封面、扉页与封底，同时共享统一内页体例与生成规范。
