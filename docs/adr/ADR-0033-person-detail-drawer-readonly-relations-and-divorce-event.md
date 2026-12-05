---
status: accepted
amended_by: ADR-0043
---

# ADR-0033: 人物详情抽屉「家庭成员」纯只读展现边界与 `divorce` 事件扩展

2026-11-30，针对人物详情抽屉（`PersonDetailPanel`）中「家庭成员」区块重构，确立「抽屉不承载关系写入/编辑」的交互边界，并同步在全栈补齐 `divorce`（离婚）事件类型。

> 编号说明：原草案为 ADR-0030，但 `ADR-0030-settings-three-layer-boundary.md` 与 ADR-0031/0032 已在本地设置改造提交中占用，故按仓库顺序顺延至 ADR-0033。数据库迁移 `0030_person_event_divorce_type.sql` 的编号独立于 ADR 序号，仍为 `0030`。

> 修订说明（2026-11-30）：本决策中「家庭单元对关系拓扑保持只读」的边界维持不变；但关于「婚离事件新增留在时间线」的条款已由 `ADR-0035` 修订为在家庭单元配偶行内提供婚离事件轻入口。

## Decision

1. **人物详情抽屉「家庭成员」保持纯只读展现与跳转，不承载关系增改**：
   - 亲属关系（`PersonRelation`）的新增与结构调整统一留在主画布入口，抽屉内移除「加入配偶 / 加入子女 / 加入父亲 / 加入母亲」及 `ParentChildRelationModal` 关系编辑入口；
   - 夫妻下方的「结婚 / 离婚」事件行以单行只读方式投影呈现，事件的新增与修改统一留在抽屉的「时间线（`PersonTimelineSection`）」；
   - 无任何家庭关系时，整块隐藏「家庭成员」区块，不展示空态占位。
2. **全栈补齐 `PersonEventType` 的 `'divorce'` 枚举值**：
   - 在数据库约束（`ck_person_event_type` 迁移 `0030`）、`packages/shared` 枚举、`contracts/openapi.json` 及前端时间线/事件弹窗同步增加 `'divorce'`，使夫妻关系存续与离异事实均可作为一等 `PersonEvent` 持久化并在家庭单元中投影。

## Considered Options

- **在抽屉内保留「加入配偶 / 加入父母 / 编辑父母关系」入口**：否决。主画布已具备完整的亲属新增入口，在窄抽屉内重复堆叠写操作不仅造成交互双轨，也使家庭成员卡片视觉噪点过重。
- **仅在前端以 `other` 事件模拟离婚、不改后端枚举**：否决。无法与普通自定义事件区分，难以稳定投影到对应夫妻卡片下方，后续补迁移成本更高。

## Consequences

- `PersonDetailPanel` 与 `PersonFamilySection` 职责显著收窄，不再依赖关系变更回调与 `ParentChildRelationModal`，后续迭代不得再向抽屉家庭成员区塞入关系编辑弹窗。
- 新增 `0030_person_event_divorce_type.sql` 仅放宽 `CHECK` 约束，对存量数据完全向后兼容。
