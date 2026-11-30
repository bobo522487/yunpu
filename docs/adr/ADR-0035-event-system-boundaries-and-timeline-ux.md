---
status: accepted
---

# ADR-0035: 事件系统领域边界与人物详情时间线交互收口

2026-11-30，基于 [GEDCOM 7.0](https://gedcom.io/specifications/FamilySearchGEDCOMv7.pdf)、[FamilySearch](https://www.familysearch.org/en/wiki/img_auth.php/7/74/Overview_of_FamilySearch.org.pdf)、[Gramps](https://gramps.discourse.group/t/best-practices-for-family-events/316) 与 [MyHeritage](https://www.myheritage.com/help/en/articles/12889322-what-is-the-family-tree-timeline-and-how-do-i-use-it) 的实践对照，结合 `ADR-0034` 的图模型单真源底座，对云谱事件系统的领域边界、录入入口与时间线投影规则作出如下架构决策，并局部修订 `ADR-0033`。

## Decision

1. **坚持「图关系 + 个人事件 + 夫妻事件」三元边界，不引入多参与者共享事件表**：
   - 亲子关系（`biological_parent` / `adoptive_parent` / `ritual_heir` / `step_parent` / `foster_parent`）与兄弟姐妹（由共同父母派生）均属于关系拓扑（`PersonRelation`），不属于事件；
   - 结婚（`marriage`）与离婚（`divorce`）属于**夫妻事件**，强制绑定配偶关系边（`relationId`），且**允许同一对配偶关系挂载多条婚离事件**（支持先结后离、离异复婚等史实）；
   - 出生（`birth`）、去世（`death`）、葬事（`burial`）为每人至多 1 条的**生卒葬核心事件**，求学（`education`）、任职（`career`）、迁居（`residence`）、其他（`other`）为可重复的普通个人事件；
   - 保持 9 种事件类型枚举克制不扩充，前端将 `death` 文案由「卒葬」修正为「去世」，与独立的 `burial`（葬事）严格区分。
2. **单一新增入口 + 时间线直达编辑**：
   - **生卒葬事件（`birth` / `death` / `burial`）**：基本资料（Vitals）为唯一新增入口，时间线「+ 新增」弹窗隐藏此三类；时间线正常展示已录入的生卒葬条目，点击编辑统一复用「生卒编辑弹窗（`PersonVitalEditModal`）」（完整涵盖死因 `cause` 与手填享年 `manualAge`），且时间线不提供直接删除生卒葬按钮，清空日期/地点在生卒弹窗内完成，清空去世日期不自动将已故人物改回在世；
   - **夫妻事件（`marriage` / `divorce`）**：局部修订 `ADR-0033`——家庭单元继续禁止增删改「关系拓扑」（增删配偶/父母/子女留在主画布），但开放配偶关系行内的「添加/编辑结婚或离婚事件」轻入口作为婚离唯一新增入口；时间线「+ 新增」弹窗隐藏 `marriage`/`divorce`，仅展示已录入的婚离条目并允许点击编辑；
   - **普通个人事件（`education` / `career` / `residence` / `other`）**：时间线「+ 新增」弹窗仅保留这 4 类可重复个人事件。
3. **夫妻事件彻底收口为单份权威记录**：
   - 前端废除历史上同时写入夫妻双方的同步逻辑（如 `applyCoupleMarriageEvent` 双写路径），无论从夫或妻侧编辑/删除婚离事件，均直接操作挂载在 `relationId` 上的唯一权威 `PersonEvent`；删除时提示将同时从配偶双方的时间线与家庭单元中移除。
4. **时间线衍生事件只读跳转**：
   - 时间线默认聚合「本人事件 + 夫妻婚离 + 子女出生（衍生事件）」三类条目；
   - 「子女出生」等归属他人的衍生事件在当前人物时间线上**只读展示**，点击后跳转至该子女的人物详情页编辑，避免在父母页面误改子女的权威生卒记录。
5. **缺年事件确定性排序**：
   - 时间线按「**出生置顶 → 有公历年的中间事件（升序，同年按类型序与 `sortOrder`）→ 无公历年的中间事件（按 `sortOrder` 与创建序）→ 去世 → 葬事置底**」排序，确保缺失年份的古代先祖仍保持自然阅读顺序。

## Considered Options

- **引入 Gramps 风格的多参与者共享事件关联表**：否决。中式修谱高频场景以个人生平与夫妻婚离为主，多对多参与角色表会显著抬高录入、权限与前端表单复杂度。
- **维持 `ADR-0033` 家庭单元完全只读、在时间线「+ 新增」弹窗中动态提供配偶选择器**：否决。无配偶人物在时间线选「结婚/离婚」会陷入死路，且把夫妻事件的新增与配偶上下文割裂，心智成本高于在配偶行内提供轻入口。
- **在时间线允许直接弹窗编辑子女出生日期或直接删除去世事件**：否决。前者容易在父母页误改他人权威生卒记录，后者易引发「删去世事件后在世状态是否回退」的语义歧义。

## Consequences

- `ADR-0033` 中关于「夫妻下方婚离事件行只读、婚离新增留在时间线」的条款由本 ADR 修订替代；家庭单元对亲属关系拓扑只读的边界维持不变。
- 前端需收口 `PersonEventModal` 可选类型、在 `PersonFamilySection` 配偶行补齐婚离轻入口、将时间线生卒葬编辑路由至 `PersonVitalEditModal`、将 `child_birth` 改为只读跳转、移除双写夫妻事件逻辑并按上述规则固化 `personTimeline.ts` 排序。
