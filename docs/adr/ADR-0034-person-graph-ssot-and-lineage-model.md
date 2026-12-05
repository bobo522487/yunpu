---
status: proposed
---

# ADR-0034: 人丁与谱系核心图模型重塑（单真源收口、`isPrimary` 主脉边与去前端适配层）

2026-11-30，基于 Linus「用正确的数据结构消灭特殊情况」原则，对照 [GEDCOM 7.0](https://gedcom.io/specifications/FamilySearchGEDCOMv7.pdf)、[Gramps Data Model](https://www.grampsweb.org/user-guide/data-model/)、[Chronoplex My Family Tree](https://chronoplexsoftware.com/myfamilytree/help/relationships.htm) 与 [FamilySearch GEDCOM X](https://developers.familysearch.org/main/docs/genealogies)，对云谱人丁与谱系核心数据模型作出如下架构决策。

## Decision

1. **坚持极简图模型（`Person` + `PersonRelation`），不引入独立 `Family` 壳表**：
   - 沿用 GEDCOM X 边模型，以 `person` 与 `person_relation` 作为唯一拓扑原语；中式谱牒中常见的单亲、未知母亲、过继双父（`biological_parent` + `ritual_heir`）均为普通有向边，无需空壳对象；
   - 未来导出 [GEDCOM 7.0](https://gedcom.io/specifications/FamilySearchGEDCOMv7.pdf) 时由纯函数按 `(parent1, parent2)` 投影生成 `FAM`。
2. **`person_relation` 增加 `is_primary` 主脉边标记，根除 `lineage_projection` 按 UUID 随机选父缺陷**：
   - 为 `person_relation` 新增 `is_primary boolean NOT NULL DEFAULT false` 与部分唯一索引（每个 `to_person_id` 至多一条亲子边 `is_primary = true`），与 `person_name.is_primary` 保持同一范式；
   - 重写 `lineage_projection` 主脉投影排序规则：严格优先 `is_primary = true`，其次按「已有父脉的父辈 > 男性父辈 > `biological_parent` > 创建时间」确定性兜底，废除 `0013_shape_invariants.sql` 中按 `from_person_id` UUID 字典序选父的逻辑；
   - 禁止在 `person_relation` 新增冗余 `status` 列（配偶离异/存续状态由关联 `divorce` 事件与双方在世状态派生）；多配偶与子女排行统一由 `person_relation.sort_order` 承载。
3. **`person_event` 单表统一承载个人与夫妻事件，升格 `burial` 并引入 `metadata`**：
   - `person_event` 保留单表形态，`person_id` 改为可空并新增可空 `relation_id`（外键指向 `person_relation`），以数据库 `CHECK` 强制 `(person_id IS NOT NULL) <> (relation_id IS NOT NULL)`，且 `type IN ('marriage', 'divorce')` 必须绑定 `relation_id`、其余类型必须绑定 `person_id`；
   - `PERSON_EVENT_TYPES` 新增 `'burial'`（葬事）一等事件类型；新增可空 `metadata jsonb` 由 Zod 按事件类型精确校验（如 `death` 承载 `{ cause?, manualAge? }`）；
   - 增加部分唯一索引限制每个 `person_id` 至多 1 条 `birth`、1 条 `death`、1 条 `burial` 事件，消灭派生年份同步与基本资料卡编辑歧义。
4. **`person` 表单真源瘦身**：
   - 名号唯一真源收口至 `person_name`；生卒葬唯一真源收口至 `person_event`；兄弟排行唯一真源收口至亲子边 `person_relation.sort_order`；
   - `person` 表移除 `given_name`、`romanized_surname`、`romanized_name`、`romanized_suffix`、`birth_info`、`death_info`、`sibling_order`；保留核心身份列与 `relation_title`（专用于开基始祖等无父边可挂的谱系尊称），以及由事务原子同步的只读索引列 `surname`、`display_name`、`birth_year`、`death_year`。
5. **彻底废除前端扁平 `PersonRecord` 与 `adapter.ts`**：
   - 前端直接消费 `@yunpu/shared` 的 `(PersonDto, RelationDto, ProjectionDto)` 并通过轻量纯函数 `LineageGraphIndex` 构建 O(1) 邻接索引；
   - 忠实呈现图事实：无母亲边的子女独立归为父亲名下「母氏不详」组，绝不再强行归入首位配偶；过继双父子女在生父与嗣父家庭单元中双向展示。

## Considered Options

- **引入 GEDCOM 7.0 / Gramps 风格的 `family`（家庭/联姻）表**：否决。虽然与 GEDCOM 7.0 导出 1:1 对应，但在写路径必须维护 `family` 生命周期，中式修谱大量「父已知、母不详」或单父过继场景会产生大量半空 `family` 壳记录，复杂度高于边模型。
- **将夫妻事件拆分为独立 `relation_event` 表**：否决。日期、地点、排序与 CRUD 契约全部双份重复，单表加 PostgreSQL 异或 `CHECK` 约束即可在物理层守住同等不变量。
- **保留前端 `PersonRecord` 扁平外键并做向后兼容双轨**：否决。684 行 `adapter.ts` 与 `resolveSpousePair` 7 层启发式猜测是双父过继、配偶原生父母等能力的结构性天花板，monorepo 内应分两期原子切换彻底拔除。

## Consequences

- **Phase 1（后端底座与契约）**需编写无损数据迁移脚本，将存量 `person.(given_name, romanized_*, birth_info, death_info, sibling_order)` 与既有夫妻 `marriage`/`divorce` 个人事件一次性迁移至 `person_name`、`person_event`（含 `relation_id` / `burial` / `metadata`）与 `person_relation.sort_order`，随后移除旧列。
- **Phase 2（前端去适配层）**将移除 `apps/web/src/features/lineage/adapter.ts` 与 `PersonRecord` 中的扁平关系字段，画布布局、人物详情抽屉、时间线与谱书编译器统一从 `LineageGraphIndex` 读取。
- 未来若引入多源考据（`Source`/`Citation`）需要支持同一人多条冲突出生记录，再通过移除 `birth`/`death`/`burial` 部分唯一索引并引入 `is_preferred` 标记平滑演进。
