# Spec 007: 事件系统前端收口与时间线交互改造（基于 ADR-0035）

- **状态**：In Progress
- **关联决策**：`docs/adr/ADR-0035-event-system-boundaries-and-timeline-ux.md`、`docs/adr/ADR-0033-person-detail-drawer-readonly-relations-and-divorce-event.md`、`docs/adr/ADR-0034-person-graph-ssot-and-lineage-model.md`
- **术语基线**：`docs/glossary.md`（`PersonEvent`、家庭单元、时间线、生卒葬事件、夫妻事件、衍生事件）

## 1. 目标与边界

1. **三元边界落到 UI**：
   - 生卒葬事件（`birth` / `death` / `burial`）：基本资料为唯一新增入口；时间线展示已填条目并复用 `PersonVitalEditModal` 编辑；不提供时间线直接删除生卒葬，清空去世日期不把已故人物改回在世；`death` 中文文案统一为「去世」，`burial` 为「葬事」。
   - 夫妻事件（`marriage` / `divorce`）：家庭单元配偶行内提供「+ 添加婚离」与点击已有婚离行编辑的轻入口（亲属关系拓扑仍保持只读）；允许同一配偶关系挂载多条婚离事件（支持复婚）；彻底废除前端双写，直接增删改挂载在 `relationId` 上的单份权威 `PersonEvent`，删除时提示将同时从双方时间线与家庭单元中移除。
   - 普通个人事件（`education` / `career` / `residence` / `other`）：时间线「+ 新增」弹窗仅提供此 4 类。
   - 衍生事件（`child_birth`）：时间线自动聚合子女出生，只读展示并点击跳转至该子女人物详情页。
2. **缺年时间线确定性排序**：
   - `出生（置顶） → 有公历年中间事件（升序，同年按类型序与 sortOrder） → 无公历年中间事件（按 sortOrder / 创建序） → 去世 → 葬事（置底）`。

## 2. Tickets 拆解与 TDD 接缝

| Ticket | 范围与文件 | TDD 接缝（公开接口） | 验收标准 |
| :--- | :--- | :--- | :--- |
| **T1** | `personTimeline.ts` | `buildPersonTimelineEvents(...)`、`TIMELINE_CREATE_EVENT_TYPE_OPTIONS`、`COUPLE_EVENT_TYPE_OPTIONS`、`EVENT_TYPE_LABELS` | 1. `death` 文案为「去世」、`burial` 为「葬事」；2. 4 类时间线新增选项与 2 类夫妻选项严格分离；3. 同一配偶多条结婚/离婚全部投影且无空壳婚姻节点；4. `child_birth` 标记只读并带 `jumpPersonId`；5. 缺年事件严格按「生 → 有年中间 → 无年中间 → 卒 → 葬」排序 |
| **T2** | `personFamilyModel.ts`、`personEventMutations.ts`、`mutations.ts` | `derivePersonFamilyModel(...)`、`applyUnifiedEventToPerson(...)`、`removeUnifiedEventFromPerson(...)` | 1. `CoupleLifecycleEvents` 保留 `events[]` 支持同对配偶多条婚离并携带 `id`/`relationId`；2. 废除 `applyCoupleMarriageEvent` 与 `syncCoupleMarriageEventToApi` 双写，单份 `relationId` 事件增删改走单次 `onUpdatePerson` |
| **T3** | `PersonVitalEditModal.tsx`、`PersonEventModal.tsx`、`PersonTimelineSection.tsx` | 弹窗 Props 与交互路由 | 1. `PersonVitalEditModal` 扩展支持 `'birth' \| 'death' \| 'burial'`（含死因、享年、葬地、清空不翻回在世）；2. `PersonEventModal` 按 `scope: 'personal' \| 'couple'` 限制可选类型，删除夫妻事件显示双端影响确认文案；3. `PersonTimelineSection` 对只读衍生事件显示跳转按钮而非编辑铅笔 |
| **T4** | `PersonFamilySection.tsx`、`usePersonDetailController.ts`、`PersonDetailPanel.tsx`、`LineagePage.tsx` | `PersonFamilySection` 轻入口回调与控制器路由 | 1. 家庭单元配偶行提供「+ 添加婚离」与点击已有婚离行编辑；2. 时间线点出生/去世/葬事统一打开 `PersonVitalEditModal`；3. 移除 `onCommitPersons` 双写接线；4. 全量单测、`tsc -b`、build 与双轴 code-review 通过 |
