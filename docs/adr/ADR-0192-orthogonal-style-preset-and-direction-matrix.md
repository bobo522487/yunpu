---
status: accepted
---

# ADR-0192: 体例预设与内容排向/模块骨架多对多正交解耦

- **日期**: 2026-12-26
- **关联**: ADR-0181、ADR-0182、ADR-0185、`GLOSSARY.md`
- **修订**: 取代 ADR-0182 第 5 节中的「排向白名单强锁死」与「`headerStyle` 隐式覆盖世系表排向」条款

## Context

在 ADR-0182 落地后，实际编纂中暴露出三个根源性耦合问题：
1. 三种已实现体例（欧式 / 苏式 / 现代）在 `lineageStyleStrategy.ts` 中均将 `allowedChartDirections` 锁为单值，`modern_double` 还将 `allowedRegisterDirections` 锁为单值，导致用户在「现代」等版式下无法切换世系图或世系表的横/竖排；
2. 欧式与苏式的 `resolveRegisterLayout()` 中存在 `headerStyle === 'style_3' || headerStyle === 'none'` 时强行把竖排世系表覆盖为横排的隐式劫持逻辑，违反装饰层与正文排向正交原则；
3. 世系图「欧式素纸正交」与世系表「五世分格」仍硬绑定顶层 `lineageStyle === 'euler'`，无法为后续自定义版式提供模块级多对多自由组合能力。

## Decision

1. **四轴正交模型（顶层体例退化为纯 Preset）**
   - **物理装帧轴**：`bindingStyle`、`paperSize`、`openDirection`；
   - **装饰铬层轴**：`headerStyle`、`borderStyle`、`generationTitleBorderStyle`、`pageNumberStyle`（仅负责装饰与导航，**禁止干涉任何正文或世系排向**）；
   - **体例预设轴**：`lineageStyle`（`euler` / `su` / `modern_double`）仅作为默认值预设，切换时写入推荐组合，**不再**在编译期 `normalizeLayout()` 吞掉用户显式选择的排向与模块样式；
   - **内容排向与骨架轴（多对多自由组合）**：
     - 目录：`tocStyle`（`vertical | horizontal`）
     - 谱文：`articleDirection`（`vertical | horizontal`，单篇仍支持覆写）
     - 检索表：`indexTableStyle`（`vertical | horizontal`）
     - 世系图：`lineageTreeStyle`（`vertical | horizontal`）× `lineageTreeVariant`（竖排：`euler | style_1 | style_2 | style_3`；横排：`style_1 | style_2 | style_3`），几何骨架完全由 `(direction, variant)` 决定，不再读取顶层 `lineageStyle`
     - 世系表：`registerStyle`（`euler_grid` 五世分格 | `flow` 流式行传）× `registerDirection`（`vertical | horizontal`），形成 2×2 完整矩阵：
       - `euler_grid + vertical` → `euler_vertical_grid`
       - `euler_grid + horizontal` → `euler_horizontal_grid`
       - `flow + vertical` → `su_vertical_flow`
       - `flow + horizontal` → `modern_horizontal_flow`

2. **「五世分格 · 横排（`euler_horizontal_grid`）」几何规范**
   - 基于 16 开纸张净宽约束，避免五栏并排导致每栏过窄折行碎裂，采用**上下五层横格 + 左侧世数牌匾 + 格内横排文字 + 列自左向右推进**。
   - 沿用 `buildEulerRegisterPages` 的五世窗循环、父子同 `startCol` 齐头对齐、跨页续排 `[续]` 徽标与重叠锚点 `上承第X页 / 下接第Y页` 回填协议，Web DOM 与 PDF 矢量渲染共享同一数据结构。

3. **设置交互与向后兼容**
   - 全局「样式设置」提供一键「全书排向（全部横排 / 全部竖排）」快捷动作（原子 patch 5 个排向字段，无新优先级层）。
   - 统一 5 处排向标签为：`目录排向`、`谱文排向`、`检索表排向`、`排布方向`（世系图 / 世系表），并新增 `世系表样式` 行，在全部体例下开放、不置灰不隐藏。
   - 不改数据库 migration / `lineage_style` CHECK 约束；历史快照缺省 `registerStyle` 或 `lineageTreeVariant` 时由 `normalizeLayout()` 按旧体例默认值无损回退。

## Consequences

- 所有已实现体例均支持目录、谱文、检索表、世系图、世系表各自横/竖排自由切换，多对多组合可无缝承接未来「自定义版式」。
- 页眉样式与正文排向彻底解耦，消除「改页眉导致世系表突然变横排」的意外行为。
- `packages/shared` 新增 `BOOK_REGISTER_STYLES` / `registerStyle` 并扩展 `BOOK_LINEAGE_TREE_VARIANTS` 加入 `'euler'`，同步更新 `contracts/openapi.json` 与客户端类型。
