# ADR-0052: 统一事件 6 语义分组（纯 2 字词表）与自定义类型前端展示

- **状态**: 已采纳
- **日期**: 2026-12-02

## 背景

在原有实现中，新增事件弹窗的类型选择器采用「常用 / 婚姻（共享）/ 更多」三分法，语义归类偏散乱（如 `火葬`、`过继/收养`、`毕业`、`退休`、`迁出/迁入` 混在「更多」中），且缺失 `洗礼`、`学位`、`兵役` 等常见谱牒/GEDCOM 7.0 生平事件，同时 `埋葬` 无法在通用新增入口创建，自定义类型（`other`）的 `subType` 在前端时间线未作为标题展示，且在前端保存规范化（`personNormalization.ts`）与会话增量同步（`lineageSession.ts`）中被意外丢弃。

## 决策

1. **全栈同步新增 3 个事件枚举值**：
   - 在 `packages/shared/src/enums.ts`、`packages/db/src/schema/genealogy.ts`、迁移脚本 `packages/db/migrations/0040_person_event_types_v3.sql` 及 `apps/api/src/modules/gedcom/codec.ts` 中新增 `baptism`（洗礼，GEDCOM `BAPM`）、`degree`（学位，GEDCOM `EVEN` + `TYPE 学位`）、`military_service`（兵役，GEDCOM `EVEN` + `TYPE 兵役`）。
2. **6 语义分组且严格 2 字命名规范**：
   - 全部分组标题与 22 项类型标签严格为 2 个汉字，不附加任何括注说明：
     - **人生**：`出生`、`去世`、`埋葬`、`火葬`、`收养`、`洗礼`、`遗嘱`
     - **家庭**：`订婚`、`结婚`、`离婚`、`无效`（无配偶时选项禁用，分组名仍保持纯 2 字「家庭」）
     - **教育**：`求学`、`毕业`、`学位`
     - **职业**：`职业`、`兵役`、`退休`
     - **户籍**：`迁居`、`迁出`、`迁入`、`普查`
     - **其他**：`其他`
3. **自定义类型名称（`other` + `subType`）全链路打通与展示**：
   - 弹窗中选择「其他」时，展示必填且自动聚焦的「类型名称」输入框（无 placeholder），写入 `subType`。
   - 前端时间线（`buildPersonalEvents` / `PersonFactsSection`）、编辑弹窗标题（`PersonEventModal`）与传记预览（`personBiography.ts`）统一通过 `resolveEventDisplayTitle(type, subType)` 解析标题：当 `type === 'other'` 且 `subType` 非空时直接展示 `subType.trim()`，且 `PersonFactsSection` 不重复渲染 `subLabel`。
   - 修复 `personNormalization.ts`（`hydratePersonDraft` / `normalizePersonForSave`）与 `lineageSession.ts`（`diffEvents`）对 `subType` 的保留与增量提交。
   - 将 `burial`、`baptism`、`degree`、`military_service` 纳入 `PERSONAL_REPEATABLE_TYPES` 与 `PERSONAL_TYPE_RANK`，使其可在时间线中正常创建与排序展示。

## 影响

- 前端选择器视觉节奏高度统一（4 列网格 × 严格 2 字标签），无换行折行或括注噪音。
- 存量事件数据完全向后兼容，数据库迁移仅放宽 `ck_person_event_type` 枚举约束。
