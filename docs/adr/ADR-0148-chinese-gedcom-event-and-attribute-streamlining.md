---
status: accepted
---

# ADR-0148: 中式 GEDCOM 事件与人物属性模型精简重构

2026-12-21，对照 GEDCOM 7.0 个人事实（`INDI`）与伴侣事实（`FAM`）规范及中式宗谱编纂习惯，对 `person_event` 与 `person_attribute` 两个核心实体做彻底减法与语义收敛：移除 `annulment`、移除 `person_event.metadata` 列（及 `PersonEventMetadataSchema`）、移除易与事件混淆的 `education_level`/`occupation` 属性，解除 `burial` 单人唯一约束以支持迁葬/合葬，并补齐 `FAM.RESI` 与外部 GEDCOM 伴侣/宗教/普查事件的无损往返规则。

## Context

1. **事件与属性职责重叠**：`person_attribute` 原本包含 `education_level`（学历）与 `occupation`（职业），与 `person_event` 的 `education`（教育经历）和 `career`（职业）语义高度重叠；`ADR-0146` 已将 GEDCOM 的 `EDUC`/`OCCU` 单一事实源收敛到 `person_event`，但在产品数据模型与前端录入侧仍存在两处入口，容易造成用户混淆与数据分散。
2. **西式与过细事件污染主选单**：
   - `annulment`（`ANUL`，婚姻撤销/无效，源自西方教会法）在中式宗谱中几乎无使用场景，却长期占据数据库枚举与伴侣事件选择器；
   - `degree`、`graduation`、`military_service`、`emigration`、`immigration` 在中式宗谱日常录入中颗粒度偏细或偏向欧美跨国移民语境，用户更希望围绕 GEDCOM 最核心的个人生命周期/经历（出生、死亡、安葬、火化、收养、职业、居住地、教育经历、退休、自定义事件）与伴侣事件（订婚、结婚、离婚）做清爽录入。
3. **`person_event.metadata` 冗余无业务价值**：`person_event.metadata` 仅含 `age`、`manualAge`、`cause`、`agency` 四个字段。人物享年与事件发生时年龄可直接由生卒/事件日期推算（算不出时不展示，无需手工维护 `manualAge`/`age`）；`cause`（死因）与 `agency`（经办机构）均无独立结构化查询或表单需求，纯文本写进 `description` 即可，保留独立 JSONB 列与 Schema 徒增全栈维护成本。
4. **安葬唯一约束阻塞中式迁葬/合葬**：`uq_person_event_singleton_vital` 原本将 `('birth', 'death', 'burial', 'cremation')` 全部锁死为每人至多 1 条，导致中式宗谱极常见的「初葬某处、后迁葬/合葬某山某向」无法录为多条 `burial` 记录；而 GEDCOM 7.0 原生允许同一人物拥有多条 `BURI`。
5. **`FAM` 伴侣事实边界与外部 GEDCOM 兜底缺失**：
   - GEDCOM 的 `0 @Fx@ FAM` 本质是「伴侣关系记录」而非「核心家庭记录」，挂载在 `FAM` 下的 `RESI` 只属于夫妻二人，不能自动推导为子女居住地；
   - 当前 `ck_person_event_type_owner` 仅允许 `engagement`/`marriage`/`divorce`/`annulment` 挂载到 `relation_id`，导致外部 GEDCOM 文件中的 `FAM.CENS`、`ANUL`、`MARB`/`MARC`/`MARL`/`MARS`、`FAM.EVEN` 无处安全落库，存在静默丢数风险。

## Decision

1. **`person_event` 彻底移除 `annulment`，UI 主选单精简为 10 个人 + 3 伴侣核心事件**：
   - **数据库枚举（18 类）**：从 `ck_person_event_type` 与共享枚举中彻底移除 `annulment`。迁移时将存量 `type = 'annulment'` 记录无损转为 `type = 'other'`、`sub_type = COALESCE(NULLIF(sub_type, ''), '婚姻撤销')`，并在 `extras.gedcom.sourceTag` 写入 `'ANUL'`。
   - **UI 新建选择器核心集（13 类）**：
     - 个人核心生命周期（5 类）：`birth`（出生，`BIRT`）、`death`（死亡，`DEAT`）、`burial`（安葬，`BURI`）、`cremation`（火化，`CREM`）、`adoption`（收养，`ADOP`）；
     - 个人经历（5 类）：`career`（职业，`OCCU`）、`residence`（居住地，`RESI`）、`education`（教育经历，`EDUC`）、`retirement`（退休，`RETI`）、`other`（自定义事件，`EVEN`，承载科举功名、封赠、迁徙等）；
     - 伴侣事件（3 类，挂载 `relation_id`）：`engagement`（订婚，`ENGA`）、`marriage`（结婚，`MARR`）、`divorce`（离婚，`DIV`）。
   - **历史兼容类型（5 类）**：`degree`、`graduation`、`military_service`、`emigration`、`immigration` 保留在数据库 `ck_person_event_type` 与 GEDCOM 映射中以保证存量与外部文件兼容，但在 Web/小程序新建事件选择器中默认隐藏（仅当存量或导入记录本身属于该类型时正常展示与编辑）。
2. **`person_attribute` 精简收口为 5 类纯联系方式与自定义属性**：
   - 彻底移除 `education_level`（学历）与 `occupation`（职业），也不新增 `nationality`/`political_status` 独立枚举。
   - 保留 5 类：`phone`（手机）、`wechat`（微信）、`email`（邮箱）、`address`（地址）、`custom`（其他/自定义）；前四类维持敏感字段脱敏规则。
   - 迁移时将存量 `kind = 'education_level'` 无损转为 `kind = 'custom'`、`label = COALESCE(NULLIF(label, ''), '学历')`，存量 `kind = 'occupation'` 无损转为 `kind = 'custom'`、`label = COALESCE(NULLIF(label, ''), '职业')`。
   - 外部 GEDCOM 导入 `NATI`（国籍）与 `RELI`（宗教信仰）时归入 `person_attribute` 的 `custom`（`label` 分别为 `国籍`、`宗教信仰`），不与事件混放。
3. **彻底移除 `person_event.metadata` 列，解除 `burial` / `cremation` 单人唯一约束**：
   - 物理删除 `person_event.metadata` 列并移除 `PersonEventMetadataSchema` 及相关前端回退逻辑（`getPersonDeathManualAge`、`getPersonDeathCause`）：享年与事件发生年龄完全基于出生日期与事件日期动态计算，算不出时不显示；墓葬坐向、迁出地、死因、机构等补充信息一律统一记入 `description` 纯文本。
   - 迁移删除 `metadata` 列前，将存量非空的 `metadata->>'cause'` 与 `metadata->>'agency'` 追加折入 `description` 纯文本，避免历史人工录入丢失；外部 GEDCOM 导入遇到 `2 CAUS` / `2 AGNC` 时同样折入 `description`（`2 AGE` 不再入库）。
   - 重建部分唯一索引 `uq_person_event_singleton_vital`，仅约束 `type IN ('birth', 'death')`（`WHERE person_id IS NOT NULL`），允许同一个人录入多条 `burial`（初葬、迁葬、合葬等）。
   - `mergePlanner` 将 `burial` 移出 `SINGLETON_EVENT_TYPES`，改为按日期/地点/`subType` 识别合并，避免二次导入互相覆盖。
4. **`FAM` 伴侣事件边界与外部 GEDCOM 零静默丢失**：
   - 放宽 `ck_person_event_type_owner`：允许 `('engagement', 'marriage', 'divorce', 'other')` 挂载到 `relation_id`（其余个人事件及 `other` 可挂载 `person_id`，仍受 `ck_person_event_owner_xor` 约束）。
   - 云谱 UI 不在伴侣关系下开放「家庭居住地」录入，避免将 `FAM` 误作包含子女的核心家庭。
   - **GEDCOM 导入规则**：
     - `FAM.RESI` 仅展开写入该伴侣关系中夫妻双方各自的个人 `residence` 事件（绝不自动扩散给子女）；
     - `FAM.ANUL`、`FAM.CENS`、`FAM.MARB`、`FAM.MARC`、`FAM.MARL`、`FAM.MARS`、`FAM.EVEN` 统一落入该伴侣关系的 `other` 事件（写规范中文 `subType` 并在 `extras.gedcom.sourceTag` 记录原标签）；
     - `INDI` 下非主枚举标准标签（`CHR`/`BAPM`/`CHRA`/`BARM`/`BASM`/`BLES`/`CONF`/`FCOM`/`ORDN`/`NATU`/`CENS`/`PROB`/`WILL`）统一落入个人 `other` 事件（写规范中文 `subType` 并在 `extras.gedcom.sourceTag` 记录原标签）；
     - **GEDCOM 导出规则**：若事件存在 `extras.gedcom.sourceTag`，优先按原标签回写，实现跨软件往返零静默丢失；同时补齐 `degree`（`_DEG`）与 `military_service`（`EVEN` + `TYPE 兵役`）的导出映射。

## Considered Options

- **保留 `person_event.metadata`（`age`/`manualAge`/`cause`/`agency`）或扩展 `orientation`/`originPlace`**：否决。享年与事件年龄应由日期派生、算不出则不显示，`cause`/`agency`/坐向/迁出地均无需独立 JSONB 结构化存储，直接删列收口至 `description` 纯文本，显著降低全栈 Schema、API 与 GEDCOM 编解码复杂度。
- **新增 `migration`（迁徙）与 `honor`（功名/荣誉）顶层事件及 6 组预设 `subType` 词表**：否决。科举功名、封赠、迁徙等直接通过 `other`（`EVEN`）+ `subType` + `description` 表达更轻量且贴合 GEDCOM 原生语义。
- **在 `person_attribute` 中新增 `nationality`（国籍）与 `political_status`（政治面貌）枚举**：否决。保持 `person_attribute` 聚焦「4 项联系方式 + 1 项自定义」最清晰。
- **物理删除 `degree`/`graduation`/`military_service`/`emigration`/`immigration` 数据库枚举值**：否决。隐藏于新建 UI 而在数据库与 GEDCOM 层保留兼容，可避免存量记录与外部 GEDCOM 文件的破坏性降级。

## Consequences

- **数据库迁移**：需新增一条幂等迁移，完成五步：① 存量 `person_event.type = 'annulment'` 转伴侣 `other` 并回填 `extras.gedcom.sourceTag = 'ANUL'`；② 将存量 `person_event.metadata` 中非空 `cause`/`agency` 折入 `description` 后执行 `ALTER TABLE person_event DROP COLUMN IF EXISTS metadata`；③ 存量 `person_attribute.kind IN ('education_level', 'occupation')` 转 `custom` 并补全 `label`；④ 更新 `ck_person_event_type`、`ck_person_event_type_owner` 与 `ck_person_attribute_kind` 约束；⑤ 重建 `uq_person_event_singleton_vital` 仅锁定 `('birth', 'death')`。
- **共享层与前端**：`packages/shared`、`packages/genealogy-core`、Web 与小程序同步移除 `PersonEventMetadataSchema`、`metadata` 字段、`annulment`、`education_level`、`occupation` 与 `manualAge`/`cause` 回退逻辑，精简新建事件选择器至 10 个人 + 3 伴侣核心事件，并适配多条 `burial` 记录的展示与编辑。
- **GEDCOM 模块**：`gedcomMappings`、`gedcomParser`、`gedcomSerializer`、`mergePlanner` 与 `adapter` 同步移除 `metadata` 读写（`CAUS`/`AGNC` 导入折入 `description`），支持 `FAM.RESI` 夫妻双人展开、伴侣 `other` 事件存取、`extras.gedcom.sourceTag` 往返还原以及 `burial` 非单例合并。
