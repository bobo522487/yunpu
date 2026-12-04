-- ADR-0076 修订：明确不做匿名公开只读链接，所有人须注册登录查看，清理未启用的公开发布预留列。

DROP INDEX IF EXISTS public.project_public_slug_uniq;

ALTER TABLE public.project
  DROP COLUMN IF EXISTS public_slug,
  DROP COLUMN IF EXISTS publish_fields,
  DROP COLUMN IF EXISTS publish_living;
