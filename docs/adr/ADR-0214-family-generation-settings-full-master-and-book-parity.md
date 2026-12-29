---
status: accepted
---

# ADR-0214: 家族「生成设置」全量母版恢复、与体例设置双向同步及谱书属性风格统一

- **日期**: 2026-12-29
- **关联**: ADR-0191、ADR-0194、ADR-0196、ADR-0199、`GLOSSARY.md`
- **修订**: 修订 ADR-0194 第 2、3、4 节——恢复 `设置 → 生成设置` 的家族级装帧默认母版（封面-封一/封二、扉页-正面/反面、封底-封三/封四）、目录与默认谱书信息，取消 `生成设置` 对当前体例 11 项参数的 `sharedOnly` 隐藏，并统一采用与谱书右侧属性栏一致的 NocoDB 风格下钻交互。

## Context

ADR-0194 将家族设置拆分为「体例设置」与「生成设置」，并把封面/扉页/封底归还单本谱书、将 11 项体例参数从 `生成设置` 中用 `sharedOnly` 隐藏后，实际使用中暴露三类体验问题：
1. 家族管理员无法在 `设置 → 生成设置` 统一维护全族默认封面（封一/封二）、扉页（正面/反面）、目录、封底（封三/封四）及默认谱书信息；
2. 进入 `生成设置 → 样式 / 世系图 / 世系表` 时，装订、纸张、边框、页眉、页码、图谱样式、每页世数、行传样式、图录形态、世数边框、显示照片均不可见，用户直觉认为设置项丢失；
3. `设置 → 生成设置` 的中栏使用旧式顶栏与居中弹窗（`SettingsChoiceDialog`），与谱书编辑器右侧 NocoDB 风格 `InspectorHeaderBar` + 面板内下钻（`BookInspectorDrillProvider`）的视觉与交互割裂。

## Decision

1. **外层单侧栏 12 项直达（不引入双侧边栏）**
   - 左侧「家族设置」侧边栏的 `生成设置` 文件夹直接按成书顺序展开 12 个二级焦点：`样式`、`字体`、`封面-封一`、`封面-封二`、`扉页-正面`、`扉页-反面`、`目录`、`检索表`、`世系图`、`世系表`、`封底-封三`、`封底-封四`；其中「默认谱书信息（默认谱名、卷号、卷名、年份、修次、编者、编纂日期）」并入 `样式` 顶部。
   - 历史深链 `section=front_matter` 映射到 `section=settings&focus=cover`。

2. **装帧默认母版 + 单本可覆写（零数据库迁移）**
   - `设置 → 生成设置` 恢复家族默认封面、封二、扉页（正反面）、封三、封底配置（复用 `FrontMatterSettingsForm` 写入 `FamilyLayoutConfig`），新建谱书自动继承；
   - `composeBookLayoutConfig` 维持「单册优先、缺省回退家族」的合并策略，单本谱书仍可按需独立覆写本册装帧。

3. **取消 `生成设置` 的体例参数隐藏，与「体例设置」双向同步**
   - 保留 `设置 → 体例设置` 的 5 套标准体例独立分桶（`presetProfiles`）与「样式范例」对比体验；
   - `生成设置` 的 `样式`、`目录`、`检索表`、`世系图`、`世系表` 直接复用与谱书编辑器一致的 `BookInlineFamilyLayoutInspector` 视图（支持外部受控模式接入工作台单自动保存队列）：既展示完整体例与共性字段，又将体例个性参数实时回写当前激活体例的 `presetProfiles[activePresetId]`，确保两处入口数据完全一致、切换体例不丢参数。

4. **与谱书右侧属性栏视觉及交互风格统一**
   - `BookStyleWorkbench` 中栏编辑区接入 `BookInspectorDrillProvider` 与 NocoDB 风格 40px `InspectorHeaderBar`（支持 `生成设置 / 当前项` 与下钻态 `← 返回 / 字段名`），表单统一采用 `InspectorSection`、`InspectorPropertyRow`、`InspectorSegmentedControl` 与 `InspectorDrillButton`，与谱书右侧属性栏保持一致。
   - 权限边界维持不变：仅所有者（`owner`）与管理者（`admin`）可编辑，编辑者（`editor`）只读预览。

## Consequences

- `设置 → 生成设置` 恢复为完整、无缺项的家族成书默认母版配置中心，零 SQL migration。
- `设置 → 生成设置` 与谱书编辑器共用 `BookInlineFamilyLayoutInspector`、`FrontMatterSettingsForm` 与 `BookInspectorDrillProvider`，避免双套样式漂移与维护分裂。
- 5 套标准体例仍各自独立记忆个性参数，且切换体例不会冲掉字体、目录、检索表与行传共性设置。
