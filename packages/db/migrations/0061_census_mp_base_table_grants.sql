-- 采丁小程序 SECURITY DEFINER 函数所需基表授权补齐（ADR-0079 冒烟发现的修复）
--
-- 背景：0058–0060 新增的小程序采丁函数（app.resolve_census_task_by_code /
-- app.insert_census_submission / app.list_my_census_submissions /
-- app.get_my_census_submission / app.upsert_census_staging_media_asset /
-- app.get_census_staging_media_asset）均为 SECURITY DEFINER，owner = rls_definer。
-- rls_definer 具备 BYPASSRLS（绕过行级安全），但表级 GRANT 仍需单独授予。
-- 0057–0060 仅对新增的 census_task / census_submission 授予了 rls_definer，
-- 却遗漏了这些函数所 JOIN / 读取 / 写入的既有基表 lineage / person / media_asset，
-- 导致小程序 inspect / submit / my-submissions / avatar 接口在真实数据库上报
-- "permission denied for table lineage"（HTTP 500）。
-- 单元测试未覆盖此路径（纯逻辑断言，未真实调用 SECURITY DEFINER 函数），故此前未暴露。
--
-- 本迁移按各函数实际访问面授予 rls_definer 最小表权限：
--   resolve_census_task_by_code / list_my_census_submissions：READ lineage, person
--   upsert_census_staging_media_asset / get_census_staging_media_asset：READ+INSERT media_asset
-- project / census_task / census_submission 已在 0005 / 0057 / 0058 授予，无需重复。

-- 幂等：GRANT 可重复执行。

-- 1. 采丁码解析与「我的申报」列表需读取谱系与人物锚点摘要
GRANT SELECT ON public.lineage TO rls_definer;
GRANT SELECT ON public.person TO rls_definer;

-- 2. 小程序头像暂存写入与受控预览需读取 + 插入媒体资产
GRANT SELECT, INSERT ON public.media_asset TO rls_definer;
