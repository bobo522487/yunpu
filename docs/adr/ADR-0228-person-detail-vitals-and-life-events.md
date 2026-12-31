---
status: accepted
date: 2026-12-31
---

# ADR-0228: 谱系个人详情基本资料精简与生平事件单例治理

## 背景

在谱系人物检查器（`ADR-0198`）迭代后，编辑体验存在以下摩擦：

1. **基本资料过于冗长**：`姓氏`、`名字`、`字辈` 分占三行输入框，日常快速查看与修改成本偏高；性别分段控件保留了低频的 `未知` 选项；同时 `出生` / `死亡` / `安葬` 散落在基本资料底部，与其他人生经历割裂。
2. **事件分区命名与编辑态密度不佳**：原分区标题为「事件」，不够直观；在编辑已有事件时，顶部仍展示全部事件类别选择器，挤占了日期、地点、说明等核心表单空间。
3. **生卒葬单例一致性**：`ADR-0148`（迁移 `0084`）为了兼容中式初葬/迁葬及 GEDCOM 多条 `BURI`，将 `uq_person_event_singleton_vital` 唯一索引收窄为仅锁定 `('birth', 'death')`，放开了 `burial`。在产品交互上，用户希望常规的 `出生` / `逝世` / `安葬` 每人至多一条，而迁葬由独立的 `reburial` 类型承载；同时在世人物不应展示或允许添加 `逝世` 与 `安葬`。

## 决策

### 1. 基本资料精简（Q1）

- **姓名合并展示与双字段原地编辑**：`PersonVitalsSection.tsx` 默认仅显示合并后的 `姓名`（复用 `composeDisplayName`）；点击 `姓名` 后原地展开 `姓氏`、`名字` 双输入框，焦点在两框间切换时不误收起也不误提交，整体失焦或按 `Enter` 保存并收起，按 `Escape` 回滚。
- **隐藏字辈**：仅在 `PersonVitalsSection.tsx` 隐藏 `字辈` 输入框，且在保存姓名时不传 `generationWord` 避免误清空；后端 schema、数据库列、搜索、书稿组件与 GEDCOM 导入导出全部保持兼容。
- **性别去除「未知」**：`GENDER_OPTIONS` 仅保留 `男` / `女`；后端 `ck_person_sex` 与 GEDCOM `U`/`X` 保持兼容，存量 `unknown`/`other` 人物在 UI 中呈未选中状态，不强行改写数据库。

### 2. 生卒葬移入「生平事件」与单例校验（Q2）

- **UI 位置统一**：从 `PersonVitalsSection.tsx` 移除 `出生` / `死亡` / `安葬` 展示与编辑入口，统一移入 `PersonEventsSection.tsx` 置顶展示。
- **在世与已故槽位规则**：
  - 在世状态（`isLiving === true`）：仅展示/允许添加 `出生`（隐藏并禁止添加 `逝世` 与 `安葬`）。
  - 非在世/已故状态（`isLiving === false`）：展示/允许添加 `出生`、`逝世`、`安葬`。
  - 未录入时槽位留空（`点击添加`），点击直接进入对应单例类型的新建子视图。
- **前端单例去重**：新建生平事件时，`buildEventTypeGroups({ includeVitals: true, isLiving, existingVitalTypes })` 自动过滤已存在的 `birth` / `death` / `burial`，并在在世状态下隐藏 `death` / `burial`；`PersonEventSubView` 与 `usePersonDetailController` 保存前均做查重与在世校验，`buildEventSaveMutation` 将 `burial` 纳入单例匹配；`reburial`（迁葬）继续作为独立可重复类型保留。
- **后端与数据库策略**：**不在数据库层给 `burial` 重新加回 `uq_person_event_singleton_vital` 唯一索引**，保持迁移 `0084` 后的 `('birth', 'death')` 部分唯一索引，避免破坏可能已存在多条 `BURI` 的存量/GEDCOM 导入数据；改为在 API service 层（`apps/api/src/modules/person/mutations-relation-event.ts` 的 `assertSingletonBurialEvent`）校验 `burial` 单条唯一，冲突时返回 `409 CONFLICT` 并提示改用 `迁葬`（`reburial`）。

### 3. 「生平事件」改名与编辑态收敛（Q3）

- 将面板分区标题「事件」改为 **`生平事件`**，同步更新相关无障碍标签与子视图标题。
- 在 `PersonEventSubView.tsx` 编辑已有事件（`mode === 'edit'`）时，直接隐藏其他事件类别选择区，仅在顶部以只读条展示当前事件类型，将空间完全留给日期、地点、机构、原因、说明及出处考证字段；新建态（`mode === 'create'`）仍保留类别选择并应用 Q2 过滤规则。

## 影响与权衡

- **优点**：检查器主视图显著更紧凑、符合族谱编辑直觉；零破坏性数据库迁移，兼容存量 `unknown` 性别、`generationWord` 以及多条 `BURI` 历史数据；小程序共享核心 `buildCoreEventTypeGroups` 默认行为不受影响，无需重建 CJS 产物。
- **代价 / 后续注意**：直接绕过 API 写入数据库或批量 GEDCOM 导入时，仍可能产生多条 `burial` 记录；若未来需要彻底收紧至 DB 约束，需先执行存量 `burial` 归并迁葬（`reburial`）的数据治理迁移。
