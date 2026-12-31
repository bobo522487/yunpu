# ADR-0228: 谱系个人详情「基本资料 / 生平事件」改造与生卒葬单例约束

- **状态**: 已采纳
- **日期**: 2026-12-31
- **关联**: ADR-0147, ADR-0148, ADR-0158, ADR-0198, Migration 0084

## 背景

在谱系人物检查器（`PersonDetailPanel`）中，原有布局存在以下体验与语义分散问题：
1. 「基本资料」默认展开姓氏、名字、字辈三个输入框，占用首屏高度，且性别控件包含日常录入很少使用的「未知」选项。
2. 出生、死亡、安葬分散在「基本资料」，而其余个人与夫妻事件集中在「事件」，用户无法在同一个生平时间视角下维护完整生命周期。
3. 事件编辑子视图（`PersonEventSubView`）在编辑已有事件时仍展示全部事件类别按钮，挤占日期、地点、描述等核心表单空间。
4. `burial`（安葬）在 Migration 0084 为兼容 GEDCOM 多 `BURI` 导入放开了 DB 唯一索引，但在交互式录入中容易误建多条「安葬」记录，与独立的 `reburial`（迁葬）语义混淆。

## 决策

### 1. 基本资料收敛（Q1）
- **合并姓名显示与原地展开编辑**：`PersonVitalsSection.tsx` 默认仅展示合并后的「姓名」（复用 `resolvePersonDisplayName` / `composeDisplayName`）；点击后原地展开「姓氏」「名字」两框，焦点在两框之间切换时不收起不提交，整体失焦或回车保存并收起，`Escape` 回滚并收起。
- **隐藏字辈字段**：仅在个人详情 `PersonVitalsSection.tsx` 隐藏「字辈」输入项，且保存姓名时不传递 `generationWord`，避免清空 DB 存量值；后端 schema、搜索、书稿组件与 GEDCOM 保持完整兼容，不删 DB 列。
- **性别控件去除「未知」**：`GENDER_OPTIONS` 仅保留「男 / 女」；后端 `ck_person_sex` 与 GEDCOM `U`/`X` 保持兼容，存量 `unknown`/`other` 人物在 UI 中呈未选中状态，不强行改写 DB。

### 2. 生卒葬移入「生平事件」与单例唯一约束（Q2）
- 从 `PersonVitalsSection.tsx` 移除生/卒/葬展示与编辑入口，统一移入 `PersonEventsSection.tsx`。
- 在「生平事件」顶部置顶展示生卒葬单例槽位（未录入时留空可点击添加）：
  - **在世人物（`isLiving === true`）**：仅展示并允许添加「出生」，隐藏并禁止添加「逝世」与「安葬」。
  - **已故人物（`isLiving === false`）**：展示并允许添加「出生」「逝世」「安葬」。
- **单例查重**：
  - 在 `@yunpu/genealogy-core` 的 `buildCoreEventTypeGroups` 中新增 `SINGLETON_VITAL_EVENT_TYPES = {'birth', 'death', 'burial'}` 与可选的 `isLiving` / `existingTypes` 过滤参数（保持未传参调用向后兼容，同步更新 `apps/miniprogram/lib/generated/genealogy-core/`）。
  - 前端 `buildEventSaveMutation` 将 `burial` 纳入单例更新查重（与 `birth` / `death` 一致），避免并发或重复提交产生多条 `burial`；`reburial`（迁葬）继续作为独立可重复类型保留。
  - 前端 `usePersonDetailController` 在 `isLiving` 状态下禁止打开或提交新建 `death` / `burial`。
- **后端唯一性策略（不加 DB 唯一索引）**：
  - 经核查，Migration 0084 已放开 `person_event` 对 `burial` 的 DB 唯一索引，且 `apps/api/test/gedcom-codec.test.ts` 显式依赖 GEDCOM 导入保留多条 `BURI`（初葬 + 迁葬合冢）记录。
  - 为避免破坏存量数据与 GEDCOM 导入兼容，**不在数据库层恢复 `burial` 唯一索引**，而是在 API 交互写入层 `createPersonEventMutation` / `updatePersonEventMutation` 增加单条 `burial` 校验（提示改用「迁葬」类型）。GEDCOM 批量导入不经过该 mutation，仍可完整保留历史多条 `BURI`。

### 3. 分区改名与编辑态隐藏类别选择（Q3）
- `PersonEventsSection.tsx` 分区标题由「事件」改为「生平事件」，新增按钮无障碍标签同步更新为「新增生平事件」。
- `PersonEventSubView.tsx` 在编辑态（`mode === 'edit'`）隐藏其他事件类别选择区，仅在顶部保留只读的当前事件类型展示，将垂直空间完整留给日期、地点、描述等表单字段；新建态（`mode === 'create'`）保留类别选择并按在世状态与已存在单例类型自动过滤。

## 影响与验证

- 影响范围：`packages/genealogy-core`、`apps/miniprogram/lib/generated/genealogy-core`、`apps/api/src/modules/person/mutations-relation-event.ts`、`apps/web/src/features/lineage/`。
- 兼容性：不修改 DB 表结构与唯一索引，不破坏存量 `generationWord`、`unknown`/`other` 性别、GEDCOM 导入导出与迁葬（`reburial`）记录。
- 验证：通过单测覆盖 `buildEventTypeGroups` 过滤规则、`getExistingSingletonEventTypes` 与 `buildEventSaveMutation` 单例查重，并通过 CI 全量检查。
