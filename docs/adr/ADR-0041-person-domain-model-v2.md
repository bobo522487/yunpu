---
status: accepted
---

# ADR-0041: Person 核心数据模型 v2（属性加密、地址分离、GEDCOM 7.0 事件对齐与纯图片媒体资产）

2026-12-02，在 ADR-0034（极简边模型与单真源）、ADR-0035（夫妻事件单表互斥）、ADR-0019（媒体前缀隔离）与 ADR-0040（GEDCOM 7.0 谱系 1:1 导入导出）的基础上，对 `Person` 周边核心域作出如下架构演进决策。

## Decision

1. **属性与事件正交拆分（`person_attribute` 独立成表，不合为宽表 `fact`）**：
   - 新增 `person_attribute` 表承载身份证（`id_card`）、护照（`passport`）、手机号、微信、邮箱、民族、宗教、职业、学历、族内编号与自定义属性，彻底取代前端未落库的 `PersonRecord.privateInfo`。
   - 对高敏证件（`id_card`/`passport`）强制执行安全三件套：`value_encrypted` 存 AES-256-GCM 密文、`value_plain` 仅存脱敏摘要、`value_hash` 存项目级 HMAC-SHA256 盲索引配合部分唯一索引防重复，并强制 `visibility = 'editors_only'`。
2. **地址状态与迁居事件分工（新增 `person_address`）**：
   - 新增 `person_address`（对应 GEDCOM 7.0 `ADDR`）描述现居、户籍、祖籍、通讯、工作地等状态与门牌/邮编/可见性，复用 `GenealogyPlace` JSONB；`person_event(residence)`（对应 `RESI`）专注于历史迁居时间线节点。
3. **事件域全面对齐 GEDCOM 7.0，彻底移除 `_YUNPU_DEATH_AGE`**：
   - `person_event.type` 扩展为 15 类个人事件（新增 `cremation`/`adoption`/`graduation`/`retirement`/`emigration`/`immigration`/`census`/`will`）与 4 类夫妻事件（新增 `engagement`/`annulment`）；生命核心单条约束覆盖 `birth`/`death`/`burial`/`cremation`。
   - 新增一等列 `sub_type`（映射 `2 TYPE`）、`sort_date`（映射 `2 SDATE`，带索引）、`visibility`（映射 `2 RESN`）、`origin` 与 `extras`（未映射扩展逃生舱，禁止用于业务查询）；`metadata` 统一承载 `age`（`2 AGE`）、`cause`（`2 CAUS`）、`agency`（`2 AGNC`），用标准 `2 AGE` 替代并移除 `_YUNPU_DEATH_AGE`。
4. **媒体域精简为纯图片项目级多对多资产（`media_asset` + `media_link`）**：
   - 不引入视频存储、预签名直传与转码基础设施；`media_asset` 严格限定 `image/png|jpeg|webp|gif`，继续遵循 ADR-0019 的 `projects` / `article-assets` 前缀隔离并复用 `apps/api/src/modules/media/` 有界流与魔数校验。
   - `media_link` 支持将单张图片（如全家福、墓碑照）多对多挂载至 `person`/`person_event`/`person_relation`，通过 `crop_rect` 统一支持头像裁剪框与全家福人脸标定；`person.avatar_asset_id` 与 `person.avatar_key` 保持为只读派生引用。
5. **日期与地点继续采用值对象 JSONB，不提前拆表**：
   - 复用经过验证的 `GenealogyDateSchema` 与 `GenealogyPlaceSchema`；排序需求由 `person_event.sort_date` 解决，历史权威地名库与 `source`/`citation`/`person_event_participant` 留作 Phase 3 零重构演进位。

## Considered Options

- **将 `person_event` 与 `person_attribute` 合并为 GEDCOM X 风格单表 `fact`**：否决。事件与属性字段稀疏度高且高敏 PII 加密/隔离边界混杂，同时会破坏现有稳定的 `person_event` 契约。
- **新建 `date_value` 与 `place`/`place_desc` 独立表**：否决。日期属于不可变值对象，拆表平添外键与 JOIN；独立地名库维护成本高，可在未来做迁徙地图时通过可空 `place_id` 外键增量挂载。
- **媒体域一期同时支持视频（S3 预签名直传 + 抽帧封面）**：否决。大幅增加存储、带宽与上传状态机复杂度，先聚焦纯图片高价值场景。

## Consequences

- Phase 1（本次迁移 `0039_person_domain_model_v2.sql`）完成全部 4 张新表（含 FORCE RLS 与租户策略）、既有表增量字段、加密/脱敏/可见性基础模块与 GEDCOM 7.0 编解码器升级，对既有 API 保持完全向后兼容。
- Phase 2 将基于本底座开放属性/地址/图片画廊的读写路由与人物详情抽屉交互，并扩展 `media-gc.ts` 核对 `media_asset.object_key`。
