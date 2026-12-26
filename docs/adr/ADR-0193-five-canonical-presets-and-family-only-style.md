---
status: accepted
---

# ADR-0193: 五套统一 4 字标准体例与家族级单一版式真相源

- **日期**: 2026-12-26
- **关联**: ADR-0171、ADR-0181、ADR-0182、ADR-0192、`GLOSSARY.md`
- **修订**: 取代 ADR-0171 中「单册 `layoutOverride` 与封面视觉覆写」机制；在 UI 层收口 ADR-0192 暴露的重复排向开关（保留 ADR-0192 底层正交引擎不回退）

## Context

在 ADR-0192 落地多对多正交引擎后，产品层面对配置复杂度做进一步收敛：
1. 日常修谱不需要让用户在 5 处排向与世系表样式开关间逐项拼装，高频真实组合可精简为 **5 套对称的 4 字标准体例**；
2. 「家族定母版 + 单册可覆写 `layoutOverride` + 封面视觉覆写」导致同一套家族谱书出现双轨配置与「改了家族为何单册没变」的心智负担；开发阶段无存量谱书负担，可直接收口为单一家族真相源。

## Decision

1. **5 套统一 4 字标准体例（Web + 小程序同步，零 SQL migration）**
   - `modern_horizontal`：**现代横排**（横排 · 左开 · 默认精装 `d16_210x285` · `lineageStyle: 'modern_double'` · `registerStyle: 'flow'`）
   - `euler_vertical`：**欧式竖排**（竖排 · 右开 · 默认线装 `thread_185x290` · `lineageStyle: 'euler'` · 世系图 `euler` · `registerStyle: 'euler_grid'`）
   - `euler_horizontal`：**欧式横排**（横排 · 左开 · 默认精装 `d16_210x285` · `lineageStyle: 'euler'` · 世系图 `style_1` · `registerStyle: 'euler_grid'`）
   - `su_vertical`：**苏式竖排**（竖排 · 右开 · 默认线装 `thread_185x290` · `lineageStyle: 'su'` · 世系图 `style_2` · `registerStyle: 'flow'`）
   - `su_horizontal`：**苏式横排**（横排 · 左开 · 默认精装 `d16_210x285` · `lineageStyle: 'su'` · 世系图 `style_2` · `registerStyle: 'flow'`）
   - 底层 DB `lineage_style` 保持 `('euler', 'su', 'modern_double')`，通过 `resolveBookStylePresetId(layout)` 无损派生当前 5 选 1 体例 ID。

2. **家族设置 UI 强收口（保留 ADR-0192 底层正交引擎）**
   - 切换 5 套体例同步带出对应 `bindingStyle`、`openDirection`、`paperSize`、全部内容排向及世系图/表骨架；改装订方式与尺寸时**不覆写**体例的 `openDirection`。
   - 家族设置隐藏重复的排向/开本/世系表样式开关（`全书排向`、`开本方向`、`目录排向`、`谱文排向`、`检索表排向`、`世系图排布方向`、`世系表样式`、`世系表排布方向`），并从 `FamilySettingsOutline` 移除已无配置项的「目录」空分组。
   - 保留装订/尺寸、字体、页眉/边框、图谱样式、每页世数、收录范围、图录形态、行传自定义等非排向参数，以及单篇谱文编辑器的横/竖排覆写。

3. **体例与封面视觉样式完全收归家族，谱书零体例/视觉覆写**
   - `composeBookLayoutConfig` 以家族设置为唯一真相源，**不再合并** `publishingMeta.layoutOverride` 与单册封面视觉样式（`pageTemplates`、`fieldStyles`、`customPageBgModes`、`customPageImages`、`coverPattern`、`coverTitleSlipStyle`）；保留 schema 可选字段兼容历史快照反序列化。
   - 谱书侧瘦身：
     - 新建谱书弹窗移除「初始谱例」选择器；
     - 谱书「全局参数」仅留本册卷册基本信息（含 `起始页码`），无版式/字体表单、无「恢复默认」；
     - 封一/扉页/牌记/封四仅留本册文案与显隐开关（`contentOnly`）；
     - 封二/封三/目录/索引/世系图/世系表呈现当前跟随家族体例的简洁状态面板，`owner/admin` 可见「家族设置」直达按钮；
     - 支系主行开关保留，不再写回 `layoutOverride`。

## Consequences

- 家族是唯一版式与封面视觉真相源，切换体例即全族所有谱书实时同步。
- ADR-0192 底层正交引擎与 `euler_horizontal_grid` 完整保留，后续如需开放「自定义版式」，仅需恢复 UI 开关即可。
- 微信小程序端「封面与版式」同步对齐 5 套标准 4 字预设并修复旧枚举映射。
