# Yunpu（云谱）数据模型全景与 Linus 哲学优化指南

> **基线版本**：PostgreSQL 18 + Drizzle ORM（`packages/db/src/schema/`，含迁移 `0000`–`0033`；对应 `main` `072ee09`，Spec 006 Phase 1 已全部合入）
>
> **核心特征**：`uuidv7()` 主键、`ltree` 主脉投影、`FORCE RLS` 租户隔离、2-RTT `withTenantTransaction`、整数 `version` 乐观锁 CAS。

## 一、全局架构与 ER 关系图

全库共 **20 张表**，按职责严格划分为 4 个逻辑域：

* **认证域（`auth.*`，4 张）**：`user`、`session`、`account`、`verification`（Better Auth 托管身份与会话）。

* **租户与治理域（`public.*`，5 张）**：`organization`、`organization_member`、`invite`、`project`、`audit_log`。

* **谱系核心域（`public.*`，7 张）**：`folder`、`lineage`、`person`、`person_name`、`person_relation`、`lineage_projection`、`person_event`。

* **谱文与谱书域（`public.*`，4 张）**：`article`、`article_revision`、`book`、`book_edition`。

```
erDiagram
  AUTH_USER ||--o{ AUTH_SESSION : "has"
  AUTH_USER ||--o{ AUTH_ACCOUNT : "has"
  AUTH_USER ||--o{ ORGANIZATION_MEMBER : "joins"
  AUTH_USER ||--o{ INVITE : "invites"

  ORGANIZATION ||--o{ ORGANIZATION_MEMBER : "has"
  ORGANIZATION ||--o{ INVITE : "issues"
  ORGANIZATION ||--o{ PROJECT : "owns"
  ORGANIZATION ||--o{ AUDIT_LOG : "records"

  PROJECT ||--o{ FOLDER : "organizes (lineage|article|book)"
  PROJECT ||--o{ LINEAGE : "contains"
  PROJECT ||--o{ PERSON : "contains"
  PROJECT ||--o{ ARTICLE : "contains"
  PROJECT ||--o{ BOOK : "contains"

  FOLDER |o--o{ LINEAGE : "groups"
  FOLDER |o--o{ ARTICLE : "groups"
  FOLDER |o--o{ BOOK : "groups"

  LINEAGE ||--o{ PERSON : "scopes"
  PERSON ||--o{ PERSON_NAME : "names (1 primary)"
  PERSON ||--o{ PERSON_RELATION : "from / to"
  PERSON ||--|| LINEAGE_PROJECTION : "ltree primary_path"
  PERSON |o--o{ PERSON_EVENT : "personal events"
  PERSON_RELATION |o--o{ PERSON_EVENT : "marriage / divorce"

  ARTICLE ||--o{ ARTICLE_REVISION : "snapshots"
  BOOK ||--o{ BOOK_EDITION : "compiled editions (<=9)"

```

## 二、全库 20 张表实态详表（As-Is，截至迁移 `0033`）

### 2.1 认证域（`auth` Schema，4 张表）

| 表名 | 主键 | 核心列 | 外键 / 索引 / 约束 | 
| ----- | ----- | ----- | ----- | 
| `auth.user` | `id` (`uuid`) | `name`, `email`, `email_verified`, `image`, `created_at`, `updated_at` | `UNIQUE(email)` | 
| `auth.session` | `id` (`uuid`) | `user_id`, `token`, `expires_at`, `ip_address`, `user_agent` | `FK(user_id) → auth.user(id) CASCADE`；`UNIQUE(token)`；`idx_auth_session_user` | 
| `auth.account` | `id` (`uuid`) | `user_id`, `provider_id`, `account_id`, `password`, `access_token`, `refresh_token`, `id_token`, `scope` | `FK(user_id) → auth.user(id) CASCADE`；`idx_auth_account_user` | 
| `auth.verification` | `id` (`uuid`) | `identifier`, `value`, `expires_at` | `idx_auth_verification_identifier` | 

### 2.2 租户与治理域（`public` Schema，5 张表）

| 表名 | 主键 | 核心列 | 外键 / 索引 / 关键约束 | 
| ----- | ----- | ----- | ----- | 
| `organization` | `id` (`uuidv7`) | `name`, `status` (`active`|`archived`), `owner_user_id` | `idx_organization_owner`；触发器守卫 Owner ⊆ Admin（`GX013`）与归档禁写（`GX012`） | 
| `organization_member` | `(organization_id, user_id)` | `role` (`admin`|`editor`|`viewer`), `last_used_at` | `FK(organization_id) → organization RESTRICT`；`FK(user_id) → auth.user RESTRICT`；`idx_organization_member_user` | 
| `invite` | `id` (`uuidv7`) | `organization_id`, `email`, `role`, `token_hash` (`bytea`), `status` (`pending`|`accepted`|`revoked`), `expires_at`, `accepted_at`, `revoked_at`, `invited_by` | `UNIQUE(token_hash)`；部分唯一索引 `uq_invite_pending_email(organization_id, email) WHERE status='pending'`；`idx_invite_org_status`、`idx_invite_invited_by` | 
| `project` | `id` (`uuidv7`) | `organization_id`, `name`, `status` (`planning`|`in_progress`|`completed`), `surname`, `ancestor`, `hall_name`, `origin_text`, `description`, `color_theme`（⚠️死字段）, `project_level` (`smallint`), `icon_key`, `version` | `UNIQUE(organization_id, id)`（供子表复合外键防串租户）；`CHECK(version > 0)`；`ancestor`/`icon_key` 非空字符串检查；`idx_project_org_status` | 
| `audit_log` | `id` (`uuidv7`) | `organization_id`, `project_id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `payload` (`jsonb`), `created_at` | Append-only；`idx_audit_log_org_created`、`idx_audit_log_project_created`、`idx_audit_log_entity` | 

### 2.3 谱系核心域（`public` Schema，7 张表）

> **复合键防串租户惯例**：所有项目内实体均以 `(project_id, id)` 为复合主键，并通过 `(organization_id, project_id) → project(organization_id, id)` 外键在物理层杜绝跨组织/跨项目孤儿数据。

| 表名 | 主键 | 核心列 | 外键 / 索引 / 关键约束与不变量 | 
| ----- | ----- | ----- | ----- | 
| `folder` | `(project_id, id)` | `organization_id`, `kind` (`lineage`|`article`|`book`), `name`, `seq` | `UNIQUE(project_id, kind, name)`；`CHECK(seq >= 0)`；平铺一级无嵌套；删除时子项 `folder_id SET NULL` | 
| `lineage` | `(project_id, id)` | `organization_id`, `folder_id`, `name`, `surname`, `hall_name`, `progenitor`, `region` (`jsonb`), `seq`, `version` | `FK(project_id, folder_id) → folder SET NULL`；`CHECK(seq >= 0, version > 0)`；`idx_lineage_project_folder` | 
| `person` | `(project_id, id)` | `organization_id`, `lineage_id`, `sex` (`male`|`female`|`unknown`|`other`), `surname`, `display_name`（只读派生列，由 `trg_person_name_display_name` 同步）, `birth_year`, `death_year`, `is_living`, `generation_word`, `relation_title`, `biography`, `notes`, `avatar_key`, `version` | `UNIQUE(organization_id, id)`；`FK(project_id, lineage_id) → lineage CASCADE`；`ck_person_life_years`（`death_year` 非空必 `is_living=false` 且 `death_year >= birth_year`）；`idx_person_project_lineage`、`idx_person_project_surname`（部分索引） | 
| `person_name` | `(project_id, id)` | `organization_id`, `person_id`, `kind` (`formal`|`courtesy`|`art`|`milk`|`genealogy`|`posthumous`|`other`), `value`, `surname`, `romanized_surname`, `romanized_name`, `romanized_suffix`（`0033`）, `label`, `is_primary` | `FK(project_id, person_id) → person CASCADE`；`UNIQUE(project_id, person_id, kind, value)`；部分唯一索引 `uq_person_name_primary(project_id, person_id) WHERE is_primary` | 
| `person_relation` | `(project_id, id)` | `organization_id`, `from_person_id`, `to_person_id`, `kind` (`biological_parent`|`adoptive_parent`|`ritual_heir`|`step_parent`|`foster_parent`|`spouse`|`partner`), `from_role_label`, `to_role_label`, `sort_order`, `is_primary`（`0031`）, `note` | `UNIQUE(project_id, from_person_id, to_person_id, kind)`；禁止自环；对称边强制 `from_person_id < to_person_id`；`ck_person_relation_primary_kind` + `uq_person_relation_primary_parent(project_id, to_person_id) WHERE is_primary`；触发器防环（`GX001`）、防跨谱（`GX014`）、限同类型父母 ≤ 2（`GX011`） | 
| `lineage_projection` | `(project_id, person_id)` | `organization_id`, `primary_path` (`ltree`), `generation`, `updated_at` | `GiST(project_id, primary_path)` + `text_pattern_ops` 索引；同事务增量 reflow；`0031` 起按「`is_primary` → 有父脉 → 男性 → 关系权重 → 创建时间」确定性选主脉父节点 | 
| `person_event` | `(project_id, id)` | `organization_id`, `person_id`（可空）, `relation_id`（可空，`0032`）, `type` (`birth`|`education`|`career`|`marriage`|`divorce`|`residence`|`death`|`burial`|`other`), `structured_date` (`jsonb`), `structured_place` (`jsonb`), `description`, `metadata` (`jsonb`，`death` 专属 `cause`/`manualAge`), `sort_order` | `ck_person_event_owner_xor`（`person_id` 与 `relation_id` 异或）；`ck_person_event_type_owner`（`marriage`/`divorce` 必绑 `relation_id`，其余必绑 `person_id`）；部分唯一索引 `uq_person_event_singleton_vital` 限制每人至多 1 条 `birth`/`death`/`burial` | 

### 2.4 谱文与谱书域（`public` Schema，4 张表）

| 表名 | 主键 | 核心列 | 外键 / 索引 / 关键约束 | 
| ----- | ----- | ----- | ----- | 
| `article` | `(project_id, id)` | `organization_id`, `folder_id`, `seq`, `title`, `subtitle`, `author`, `doc_type` (7 类), `status` (`draft`|`review`|`approved`), `privacy` (`public`|`clan`|`editors`), `content_json` (`jsonb`), `content_html`（⚠️双存）, `linked_person_ids` (`jsonb`), `linked_chart_ids` (`jsonb`), `citations` (`jsonb`), `word_count`, `version`, `updated_by` | `FK(project_id, folder_id) → folder SET NULL`；`CHECK(version > 0, seq >= 0, word_count >= 0)`；JSONB 形态校验；`idx_article_project_folder` | 
| `article_revision` | `(project_id, id)` | `organization_id`, `article_id`, `version`, `title`, `status`, `content_json`, `content_html`（⚠️双存）, `word_count`, `summary`, `author_name`, `created_by`, `created_at` | `FK(project_id, article_id) → article CASCADE`；只读历史快照；`idx_article_revision_article(project_id, article_id, created_at)` | 
| `book` | `(project_id, id)` | `organization_id`, `folder_id`, `book_name`, `header_name`, `hall_name`, `volume_no`, `editor`, `compilation_date`, `sections` (`jsonb`), `layout_config` (`jsonb`), `seq`, `version` | `FK(project_id, folder_id) → folder SET NULL`；`CHECK(version > 0, seq >= 0)`；⚠️缺少 `idx_book_project_folder` | 
| `book_edition` | `(project_id, id)` | `organization_id`, `book_id`, `binding_style`（⚠️冗余）, `lineage_style`（⚠️冗余）, `paper_size`（⚠️冗余）, `page_count`, `member_count`, `word_count`, `print_status` (`none`|`finalized`), `published_at` (`timestamptz`, 可空，ADR-0099 显式移动端发布), `layout_snapshot` (`jsonb`), `pages` (`jsonb`), `created_at` | `FK(project_id, book_id) → book CASCADE`；每部书最多 9 份，超限显式拒绝、不静默淘汰；`idx_book_edition_book(project_id, book_id, created_at)`；`idx_book_edition_published(project_id, book_id, published_at DESC) WHERE published_at IS NOT NULL` |

## 三、多租户、安全与数据库不变量速查

| 维度 | 物理实现 | 故障码 / 守卫 | 
| ----- | ----- | ----- | 
| **行级租户隔离** | 所有 `public.*` 业务表开启 `FORCE ROW LEVEL SECURITY`，通过 2-RTT `withTenantTransaction` 注入 `app.current_user_id()` / 租户会话上下文 | `GX008`（缺认证）、`GX005`（目标不存在或跨租户不可见） | 
| **图拓扑完整性** | `person_relation` 触发器 + `ltree` 增量投影 | `GX001`（祖先成环）、`GX011`（同类型父母边 > 2）、`GX014`（跨 `Lineage` 连边） | 
| **组织治理边界** | `organization` / `organization_member` 触发器 | `GX012`（归档组织禁止写入）、`GX013`（禁止降级或移除 Owner 的 `admin` 角色） | 
| **并发控制（CAS）** | `project`、`lineage`、`person`、`article`、`book` 统一使用正整数 `version` 乐观锁 | `409 VERSION_CONFLICT` | 

## 四、Linus 哲学全库体检与分优先级优化路线图（To-Be）

> **Linus 审视准绳**：
>
> 1. **「Bad programmers worry about the code. Good programmers worry about data structures and their relationships.」**
>
> 2. **「Good taste = 消除特殊情况」**——凡是需要应用层写 7 层 `if/else` 或双写同步来维持一致性的地方，根因几乎都是数据结构建模不干净。
>
> 3. **「单一事实源（SSOT）+ 物理层约束」**——让 PostgreSQL `CHECK` / 复合外键 / 部分唯一索引替你守住不变量，绝不靠开发者记忆。

### 4.1 优化总览矩阵

| 优先级 | 编号 | 所在表 / 模块 | 现状坏味道（Why it hurts） | 推荐改造（Good Taste） | 收益 | 
| ----- | ----- | ----- | ----- | ----- | ----- | 
| **P0** | **OPT-01** | 前端 `PersonRecord` + `adapter.ts` | 后端 `person` 表已通过 `0033` 完成瘦身，但前端 `PersonRecord` 仍压扁外键并依赖 684 行 `adapter.ts` 与 7 层 `resolveSpousePair` 猜测 | 推进 Spec 006 Phase 2（`#30`–`#33`）以纯函数 `LineageGraphIndex` 取代 `PersonRecord` 与 `adapter.ts` | 彻底消灭前后端模型分裂，原生支持过继双父、母氏不详独立分组与配偶原生父母 | 
| **P0** | **OPT-02** | `article` & `article_revision` | 同时存 `content_json`（ProseMirror AST）与 `content_html`（派生投影），每次修订快照存储翻倍且存在 JSON/HTML 漂移风险 | **移除 DB 中的 `content_html` 列**，以 `content_json` 为唯一真源；读取、打印与编书时由既有纯函数 `htmlProjection.ts` 按需投影 | 修订表体积减半，彻底消除前后端 HTML/JSON 不一致与 XSS 过滤双轨 | 
| **P1** | **OPT-03** | `folder` → `lineage` / `article` / `book` | 外键仅约束 `(project_id, folder_id)`，未约束 `folder.kind`，物理层允许把谱文挂进谱书文件夹 | 在 `folder` 加 `UNIQUE(project_id, kind, id)`；在 `lineage`/`article`/`book` 上增常量生成列 \`folder_kind text GENERATED ALWAYS AS ('lineage' | 'article' | 
| **P1** | **OPT-04** | `project.color_theme` | `ADR-0022` / `ADR-0023` 已废除项目级主题色，改由平台级配色预设驱动，但 `project.color_theme` 与 `PROJECT_COLOR_THEMES` 仍滞留表与契约中 | 删除 `project.color_theme` 列与 `PROJECT_COLOR_THEMES` 枚举 | 消灭死字段与新成员误解，Schema 与 ADR 100% 一致 | 
| **P1** | **OPT-05** | `book` & `book_edition` | `book` 缺 `idx_book_project_folder`；`book_edition` 的 `binding_style`/`lineage_style`/`paper_size` 与 `layout_snapshot` JSONB 重复存两份 | 补齐 `idx_book_project_folder`；将 3 个标量列改为 `GENERATED ALWAYS AS (layout_snapshot->>'...') STORED`（或查询时直接读 `layout_snapshot`），消灭双写 | 保留索引与查询便利的同时，消除双真源漂移 | 
| **P2** | **OPT-06** | `article.linked_*_ids` & `book.sections` | `linked_person_ids` / `linked_chart_ids` 为无外键 JSONB 数组，删除 `Person`/`Lineage` 后留存悬空 UUID，反向查「某人被哪些谱文提及」需全表扫 JSONB | 从 `content_json` 的 `personMention` 节点自动派生引用关系，或引入轻量只读关联表 `article_person_ref(project_id, article_id, person_id)`（外键级联删除） | 消灭悬空引用，支持「人物详情 → 关联谱文」O(1) 反查 | 
| **P2** | **OPT-07** | `audit_log` | `entity_type` 为裸 `text` 无枚举校验；缺少时间分区/保留策略说明 | 为 `entity_type` 增加 `CHECK` 约束对齐 `TABLE_NAMES`，并文档化按月归档/保留窗口（如保留 180 天冷备） | 防止拼写漂移导致审计过滤失效，控制长期表膨胀 | 
| **P2** | **OPT-08** | 扩展演进预留（`zibei` / `Source`） | 字辈目前仍停留在前端本地；尚未建立谱牒考据（史料出处）模型 | `project` 表补 `zibei jsonb`（原设置改造 PR 3）；未来引入 `source` + `citation` 时仅需放开 `uq_person_event_singleton_vital` 并加 `is_preferred`，无需推翻现有图底座 | 保持小步演进，避免过度设计（YAGNI） | 

### 4.2 推荐执行顺序（按依赖与风险最小化）

1. **已完成底座（Spec 006 Phase 1，已合入 `main`）**：`0031`（`person_relation.is_primary` + 确定性投影）+ `0032`（`person_event` 互斥外键 + `burial` + `metadata` + 单例索引）+ `0033`（`person` 物理删列 + `display_name` 触发器同步）。

2. **下一批（Spec 006 Phase 2）**：**OPT-01** —— `#30`–`#33`，前端 `LineageGraphIndex` 彻底拔除 `adapter.ts`。

3. **快赢清债批（可单 PR 完成）**：**OPT-03**（`folder.kind` 复合外键）+ **OPT-04**（删 `project.color_theme`）+ **OPT-05**（`book` 索引与 `book_edition` 生成列）。

4. **文档域瘦身批**：**OPT-02**（移除 `article`/`article_revision` 的 `content_html` 双存）+ **OPT-06**（谱文人物引用去悬空化）。
