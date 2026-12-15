# ADR-0079 采丁上线变更单：数据库迁移 0058–0061

- **关联决策**：`docs/adr/ADR-0079-miniprogram-qr-census-collection.md`
- **变更类型**：纯增量数据库迁移（新增表 + 新增/替换函数 + 一条唯一约束 + 一组表级 `GRANT`），不改既有业务数据
- **目标**：上线二维码小程序采丁剩余能力（整户加密申报、我的申报四态流转、头像暂存媒体），并修复小程序 `SECURITY DEFINER` 函数缺少基表授权的缺陷

## 1. 变更内容

| 迁移 | 对象 | 作用 |
|---|---|---|
| `packages/db/migrations/0058_census_submission.sql` | `public.census_submission` 表、`uq_census_task_project_id` 唯一约束、`app.resolve_census_task_by_code(text)`、`app.insert_census_submission(...)` | 采丁申报暂存池（pending/approved/rejected/withdrawn 四态），敏感字段 `bytea` 加密载荷，强制 RLS 仅 owner/editor 可读写；两个 `SECURITY DEFINER` 函数供零 `project_member` 身份的扫码宗亲使用 |
| `packages/db/migrations/0059_census_mp_my_submissions.sql` | `app.list_my_census_submissions(text,text)`、`app.get_my_census_submission(uuid,text)`、`app.update_my_census_submission(...)`、`app.withdraw_my_census_submission(uuid,text)` | 按 `submitter_openid` 隔离的本人申报查询、修改/驳回重提、撤回 |
| `packages/db/migrations/0060_census_mp_avatar_media.sql` | `app.upsert_census_staging_media_asset(...)`、`app.get_census_staging_media_asset(uuid,uuid)` | 头像暂存 `media_asset` 写入（按 `project_id, sha256` 去重、`editors_only`）与受控预览，限定 `projects/<project_id>/census-*` 前缀 |
| `packages/db/migrations/0061_census_mp_base_table_grants.sql` | 授予 `rls_definer`：`SELECT` on `lineage`、`SELECT` on `person`、`SELECT,INSERT` on `media_asset` | **修复项**：0058–0060 的小程序函数是 `SECURITY DEFINER`，owner `rls_definer` 仅在 0057/0058 被授予 `census_task`/`census_submission`，但 `resolve_census_task_by_code`/`list_my_census_submissions`/`upsert_census_staging_media_asset` 等会 JOIN/读写既有基表 `lineage`、`person`、`media_asset`。缺此授权时小程序 inspect/submit/my-submissions/avatar 一律报 `permission denied for table lineage`（HTTP 500）。`rls_definer` 的 `BYPASSRLS` 只豁免 RLS 策略、不豁免表级 `GRANT` |

所有新增函数均为 `SECURITY DEFINER` + 固定 `search_path = pg_catalog`，owner 为 `rls_definer`，对 `genealogy_app` 授予 `EXECUTE`。

## 2. 前置条件（上线前必须确认）

1. **迁移序号连续**：目标库 `public.schema_migrations` 已包含 `0000`–`0057`。特别是 `0057_census_task.sql`（`census_task` 表）必须先于 0058 存在——0058 的复合外键引用它。若目标库仍停在 0054/0056，请直接跑完整 `pnpm db:migrate`，runner 会按文件名顺序补齐缺失项，不要手工只挑 0058–0060。
2. **角色存在**：`rls_definer`、`genealogy_app`、`auth_runtime` 已创建（0000 及容器初始化脚本负责）。函数 owner 与 RLS 策略依赖这些角色。
3. **连接身份**：使用具备建表/建函数权限的迁移账号（本地为 `postgres` 超级用户）。推荐导出 `MIGRATE_DATABASE_URL`，避免误用 `.env.test` 中的本地库地址。
4. **备份**：执行前对目标库做一次完整备份；迁移本身不加锁大表、不重写存量数据，但 0058 会对 `census_task` 加唯一约束。
5. **停机窗口**：不需要停应用；旧版本代码不感知新对象，新版本代码在迁移完成前访问采丁接口会报缺表/缺函数。建议先迁移、再发布新代码。

## 3. 验证记录（2026-12-12）

在本地 Podman PostgreSQL 18.7（test 实例 5433）上新建临时库 `yunpu_verify_migrate`，未触碰既有 test/dev 库：

- 全量执行迁移器：`0000`–`0060` 共 59 个文件全部 `applied`，退出码 0，**0058/0059/0060 均成功**。（0061 于本次冒烟后新增，已在 dev 库单独应用并验证幂等，见 3.1 节。）
- 再次执行迁移器：输出 0 行、退出码 0 —— runner 按 `schema_migrations` 跳过已应用版本，**幂等**。
- 将 0058/0059/0060 三个 SQL 直接用 psql 重复回放 2 轮（`ON_ERROR_STOP=1`）：6 次全部 rc=0，无 ERROR/FATAL —— **SQL 自身亦幂等**。
- 对象断言：`census_submission` 的 `relrowsecurity=t`、`relforcerowsecurity=t`，策略 `tenant_select/tenant_insert/tenant_update/tenant_delete` 齐全；0058/0059/0060 分别产出 2/4/2 个 `app` schema 函数；抽查 `insert_census_submission`、`upsert_census_staging_media_asset` owner 均为 `rls_definer`；抽查的 6 个函数对 `genealogy_app` 均有 `EXECUTE`。
- 验证结束后已 `dropdb yunpu_verify_migrate`。

> 备注：本地 test 库当前只应用到 `0054`，因此没有直接在它上面执行；改用同实例的干净临时库做全链路验证。

### 3.1 接口级冒烟与 0061 缺陷发现（2026-12-12，dev 环境）

在 dev 后端（127.0.0.1:3001，库 `yunpu_dev`）跑采丁全链路 API 冒烟，脚本 `.local/smoke-census.sh` 与 `.local/smoke-census-approve.sh`：

- **初次结果**：PC 侧全部通过（建任务/取码/待审队列/审核入谱），但小程序 inspect/submit/my-submissions/avatar 全部 HTTP 500，日志为 `Failed query: SELECT * FROM app.resolve_census_task_by_code($1)` → 直连 DB 报 `permission denied for table lineage`。
- **根因**：0058–0060 的小程序函数是 `SECURITY DEFINER`、owner `rls_definer`。`rls_definer` 有 `BYPASSRLS`（只豁免 RLS 策略）但无既有基表 `lineage`/`person`/`media_asset` 的表级 `GRANT`，导致这些函数 JOIN/读写既有表时被拒。0057/0058 只对新增的 `census_task`/`census_submission` 授了权。为既有盲点——全仓无任何旧 `SECURITY DEFINER` 函数读 `lineage`，故此前未暴露。
- **修复**：新增迁移 `0061_census_mp_base_table_grants.sql`，授予 `rls_definer`：`SELECT` on `lineage`、`SELECT` on `person`、`SELECT,INSERT` on `media_asset`（幂等）。
- **应用 0061 后**：全链路 12/13 PASS。PC 建任务→取码→小程序 inspect/submit→PC 待审 1 条→小程序 my-submissions→withdraw 全通过。
- **审核入谱闭环**：提交 main/spouse/child_0 三人 → approve 返回 `status:approved, createdCount:3`，`resolvedPersonMap` 填充三个新 person uuid；DB 核验 `person` 表新增 苏文正/male、李氏/female、苏小远/male；`person_relation` 三条边正确：`苏文正-spouse-李氏`、`苏文正-biological_parent-苏小远`、`李氏-biological_parent-苏小远`。
- 0061 重跑幂等（runner 按 `schema_migrations` 跳过）。

> 结论：**0061 是上线必需迁移**，不是可选优化。目标库若已手工应用过 0058–0060 而缺 0061，小程序采丁将在生产报 500。

## 4. 执行步骤

```bash
# 在仓库根目录，指向生产/预发迁移库（必须显式导出，runner 优先读取该变量）
export MIGRATE_DATABASE_URL='postgres://<migrate-user>:<password>@<host>:<port>/<database>'

# 复核将要应用的版本；若输出里 0055/0056/0057 缺失，先补齐再继续
psql "$MIGRATE_DATABASE_URL" -Atc \
  "SELECT version FROM public.schema_migrations WHERE version >= '0055' ORDER BY version;"

# 执行（按顺序应用所有未记录迁移，单文件事务，失败自动 ROLLBACK）
pnpm db:migrate
```

预期 stdout 仅出现四行（若库中已有其他未应用迁移，会一并列出）：

```
applied 0058_census_submission.sql
applied 0059_census_mp_my_submissions.sql
applied 0060_census_mp_avatar_media.sql
applied 0061_census_mp_base_table_grants.sql
```

## 5. 执行后核验

```sql
-- 1) 四条迁移已登记
SELECT version, applied_at FROM public.schema_migrations
WHERE version IN ('0058_census_submission.sql','0059_census_mp_my_submissions.sql','0060_census_mp_avatar_media.sql','0061_census_mp_base_table_grants.sql')
ORDER BY version;

-- 2) 新表强制 RLS + 四条租户策略
SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid = 'public.census_submission'::regclass;
SELECT polname FROM pg_policy WHERE polrelid = 'public.census_submission'::regclass ORDER BY polname;

-- 3) 8 个新函数存在、owner 正确、genealogy_app 可执行
SELECT p.proname, pg_get_userbyid(p.proowner) AS owner,
       has_function_privilege('genealogy_app', p.oid, 'EXECUTE') AS executable
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'app' AND p.proname IN (
  'resolve_census_task_by_code','insert_census_submission',
  'list_my_census_submissions','get_my_census_submission',
  'update_my_census_submission','withdraw_my_census_submission',
  'upsert_census_staging_media_asset','get_census_staging_media_asset')
ORDER BY p.proname;
```

期望：4 行迁移记录；`t/t` 与 4 条策略；8 行函数，`owner=rls_definer`、`executable=t`。

```sql
-- 4) 0061 修复项：rls_definer 对既有基表的表级授权（小程序函数依赖）
SELECT
  has_table_privilege('rls_definer','public.lineage','SELECT')     AS lineage_select,
  has_table_privilege('rls_definer','public.person','SELECT')      AS person_select,
  has_table_privilege('rls_definer','public.media_asset','SELECT') AS media_select,
  has_table_privilege('rls_definer','public.media_asset','INSERT') AS media_insert;
```

期望：全部 `t`。任一为 `f` 说明 0061 未生效，小程序 inspect/submit/my-submissions/avatar 会报 500。

随后按 ADR-0079 冒烟：PC 侧创建采丁码 → 小程序扫码提交一户 → PC 待审队列审核入谱 → 小程序「我的申报」查询/撤回 → 头像上传与预览。

## 6. 回滚（仅在未产生业务数据时执行）

迁移为 additive；若刚执行完即需回退，按逆序删除对象并清除 journal（**会丢弃已提交的采丁申报，执行前确认表为空**）：

```sql
BEGIN;
DROP FUNCTION IF EXISTS app.get_census_staging_media_asset(uuid, uuid);
DROP FUNCTION IF EXISTS app.upsert_census_staging_media_asset(uuid, text, text, bigint, text, text);
DROP FUNCTION IF EXISTS app.withdraw_my_census_submission(uuid, text);
DROP FUNCTION IF EXISTS app.update_my_census_submission(uuid, text, bytea, text, text, text, jsonb, bytea);
DROP FUNCTION IF EXISTS app.get_my_census_submission(uuid, text);
DROP FUNCTION IF EXISTS app.list_my_census_submissions(text, text);
DROP TABLE IF EXISTS public.census_submission;
ALTER TABLE public.census_task DROP CONSTRAINT IF EXISTS uq_census_task_project_id;
DROP FUNCTION IF EXISTS app.insert_census_submission(uuid, uuid, uuid, text, bytea, text, text, text, jsonb, bytea);
DROP FUNCTION IF EXISTS app.resolve_census_task_by_code(text);
DELETE FROM public.schema_migrations
WHERE version IN ('0058_census_submission.sql','0059_census_mp_my_submissions.sql','0060_census_mp_avatar_media.sql','0061_census_mp_base_table_grants.sql');
COMMIT;
```

> 0061 仅授予表级权限，回滚时用 `REVOKE` 撤销即可（无需删对象）：`REVOKE SELECT ON public.lineage FROM rls_definer; REVOKE SELECT ON public.person FROM rls_definer; REVOKE SELECT,INSERT ON public.media_asset FROM rls_definer;`。若此前不存在这些授权，撤销后小程序函数会再次报 `permission denied`。

若已有申报数据，优先保留数据并做代码级回滚（停用采丁入口），不要删表。

## 7. 待用户补充

- 目标环境连接信息（`MIGRATE_DATABASE_URL`）：提供后我可直接对预发/生产执行第 4 节步骤并跑第 5 节核验。
- 确认目标库当前迁移版本：若不是「已含 0057」，需把 0055–0057 也纳入本次变更窗口。
