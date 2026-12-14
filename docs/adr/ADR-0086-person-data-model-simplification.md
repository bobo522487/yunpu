---
status: accepted
---

# ADR-0086: 谱系人物数据结构收口与人物详情六段式信息架构

2026-12-14，针对 `person` 底层表职责重叠（主表派生列与子表双写、重型 `person_address` 与高敏属性及迁居事件边界模糊、冗余姓名拼音与低频枚举）以及人物详情区信息混杂（旧「属性」卡片混装名号、地址与属性）的问题，确立谱系人物 5 域数据模型与人物详情 6 段式信息架构（部分替代 `ADR-0085` §7 人物详情四段式，延续 `ADR-0076`、`ADR-0080`）。

## Context

1. **底层结构冗余**：`person` 原本由 1 张主表 + 6 张子表构成，存在多处双轨与死字段：
   - `person_name` 保留的 `romanized_surname` / `romanized_name` / `romanized_suffix`（姓名拼音）在全站无核心业务依赖，反而增加表单噪声与 DTO 体积。
   - `person_address` 作为独立重型子表（含 `place` JSONB、邮编、有效期、按类型主地址唯一约束），在采丁入谱中实际仅读写 `streetLine` 纯文本；历史迁居已有 `person_event(residence)` 承载结构化地点，而现居联系住址本质上与手机/微信/邮箱同属在世族人的高敏联系信息。
   - `person_attribute` 混入低频枚举（`ethnicity`、`religion`、`clan_code`）以及仅服务于 `id_card` / `passport` 的字段级加密与 `/reveal` 解密链路。
   - `person_event` 包含 `baptism`（受洗）、`census`（人口普查）、`will`（遗嘱）等西式/低频类型，且与 `person_attribute` 在职业/学历上缺少清晰边界。
2. **写边界分裂**：`PUT /persons/:id/aggregate` 仅覆盖主表 + 名号 + 事件 + 关系，`person_attribute` 与 `person_address` 游离在外、不共享人物乐观锁 `version`，编辑页多区块并发保存存在互相覆盖风险。
3. **详情展示错位**：Web 端旧 `PersonAttributesSection` 把非主名号（字/号/谱名）、地址与属性打包进同一「属性」卡片；且 `ADR-0085` §7 将「直系亲属」置顶展开，与谱系图画布本身已呈现拓扑的交互场景重复，挤占了基本资料与联系属性的首屏空间。

## Decision

### 1. 底层收口为 5 大业务域（+ 通用媒体挂载）

谱系人物由「1 主表 + 6 子表」收口为职责单一的 **5 大业务域**（图片与文献仍通过通用 `media_link` → `media_asset` 挂载）：

1. **核心身份与名号（`person` + `person_name`）**：
   - `person` 主表承载性别（`sex`）、在世状态（`isLiving`）、字辈（`generationWord`）、排行（`relationTitle`，合并原「排行 / 行第」为单一字段）、可见性（`privacyLevel`）、合并指针（`mergedIntoId`）与乐观锁版本号（`version`）。
   - `displayName`、`surname`、`birthYear`、`deathYear`、`avatarKey`、`avatarAssetId` 明确为事务内维护的**只读查询派生索引**，不对外暴露为独立真相源。
   - 将 `extras` 中已稳定的业务状态（如 `biographyManual`）显式化，禁止继续向 `extras` 堆积业务字段。
   - `person_name` **保留为独立一等子表**（承载主名唯一约束 `uq_person_name_primary`、全谱姓名检索、成书字号排印与 GEDCOM `NAME`），**全栈物理删除** `romanized_surname` / `romanized_name` / `romanized_suffix` 三列（GEDCOM 导入时忽略 `ROMN` 子标签）。
2. **人物属性（`person_attribute`，吸收当前住址）**：
   - **删除独立 `person_address` 表**；现居/联系住址降维并入 `person_attribute`，以纯文本 `valuePlain` 保存，默认 `visibility = 'editors_only'`。
   - `PERSON_ATTRIBUTE_KINDS` 精简为 **7 类**：`education_level`（学历）、`occupation`（职业）、`phone`（手机）、`wechat`（微信）、`email`（邮箱）、`address`（地址）、`custom`（其他）。
   - 移除 `id_card` / `passport` / `ethnicity` / `religion` / `clan_code` 枚举以及仅服务于证件加密的 `value_encrypted` / `value_hash` 与 `/reveal` 解密端点；高敏联系字段（`phone`、`wechat`、`email`、`address`）继续按 `ADR-0076` 通过 `visibility = 'editors_only'` 对 `viewer` 严格脱敏剔除（已绑定本人查看自身节点除外）。
   - **属性 vs 事件边界**：属性只表达无时间线的当前状态、联系方式与静态特征；带时间、地点或过程轨迹的履历统一归入事件。
3. **人物事件（`person_event`，6 组 19 类）**：
   - `PERSON_EVENT_TYPES` 精简为 6 组 19 类：
     - **人生**：`birth`（出生）、`death`（死亡）、`burial`（埋葬）、`cremation`（火葬）、`adoption`（收养）
     - **家庭**：`engagement`（订婚）、`marriage`（结婚）、`divorce`（离婚）、`annulment`（无效）
     - **教育**：`education`（求学）、`degree`（学位）、`graduation`（毕业）
     - **职业**：`career`（任职）、`military_service`（兵役）、`retirement`（退休）
     - **户籍**：`residence`（居住）、`emigration`（迁出）、`immigration`（迁入）
     - **其他**：`other`（其他）
   - 移除 `baptism`、`census`、`will`；历史数据迁移或 GEDCOM 7.0 导入遇到 `BAPM` / `CENS` / `WILL` 时自动归入 `other` 并在 `subType` 保留原标签名，确保零信息丢失。
4. **人物关系（`person_relation` + 派生 `lineage_projection`）**：保持既有 7 类关系与只读绝对世次派生规则不变。
5. **行传与考证备注（`person.biography` + `person.notes`）**：
   - 保持双字段分工：`biography` 为面向族人阅读与成书排版的规范**行传**（延续 `ADR-0080` 自动生成 + 人工编辑锁定规则）；`notes` 为面向编修者的内部考证备注。

### 2. 统一人物聚合写边界

- 将 `attributes`（含合并后的 `address`）纳入 `PUT /persons/:id/aggregate` 的同一事务与 `version` 乐观锁保护范围，消除编辑页多区块并发保存互相覆盖的问题。
- 保留 `/persons/:id/attributes` 细粒度独立端点以向后兼容采丁审核入谱等增量写入场景，并在写入时同样校验/递增人物版本号或保持事务一致。

### 3. 人物详情六段式信息架构（替代 ADR-0085 §7）

Web 与微信小程序人物详情页统一采用 **6 段式顺序**：

1. **`[基本]`**：姓氏、名字（主名下方按需折叠/行内维护字/号/谱名/乳名/曾用名/谥号等非主名号，不再放进「属性」）、性别、状态（在世/已故）、世代（只读绝对世次「第 X 世」）、排行、字辈。
2. **`[属性]`**：学历、职业、手机、微信、邮箱、地址、其他（共 7 项，纯文本展示/编辑，高敏项按角色脱敏）。
3. **`[家庭]`（默认折叠）**：配偶、儿女、父母、兄妹（支持快速跳转与维护亲属关系；因画布已呈现拓扑，默认折叠以释放首屏空间）。
4. **`[事件]`**：按「人生 / 家庭 / 教育 / 职业 / 户籍 / 其他」6 组 19 类展示与录入（含结构化标准纪年与地点）。
5. **`[行传]`**：规范生平传记（含一键重新生成与人工锁定提示；考证备注按编修权限呈现）。
6. **`[照片]`**：人物头像与相册/文献/墓碑媒体挂载。

## Consequences

- **正向收益**：
  - 消除 1 张重型子表（`person_address`）、3 列死字段（`romanized_*`）、5 个低频属性枚举、3 个西式事件枚举以及冗余字段加密/解密链路，前后端与 GEDCOM 适配层复杂度显著下降。
  - 人物详情 6 段式与底层 5 域 + 媒体挂载严格一一对应，消除「属性里混装名号和地址」的认知割裂。
  - 聚合写接口统一覆盖属性后，多区块保存具备一致的乐观锁并发保护。
- **迁移与兼容要求**：
  - 数据库迁移需在删除 `person_address` 前将存量 `person_address`（优先 `current` 主地址，其次其他地址拼接 `place` + `streetLine`）无损迁移至 `person_attribute(kind = 'address', visibility = 'editors_only')`。
  - 存量 `person_attribute` 中的 `ethnicity` / `religion` / `clan_code` 迁移为 `kind = 'custom'` 并写入对应中文 `label`；存量 `person_event` 中的 `baptism` / `census` / `will` 迁移为 `type = 'other'` 并保留 `subType`。
  - `ADR-0085` §7 与 `PersonDetailPanel.sections.test.ts` 的四段式断言需同步更新为六段式。
