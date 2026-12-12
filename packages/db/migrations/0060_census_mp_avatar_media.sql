-- 采丁小程序头像暂存媒体资产写入与受控预览函数（ADR-0079 / Issue #207）

-- 1. 写入或按 (project_id, sha256) 去重采丁暂存头像媒体资产（namespace = 'projects', visibility = 'editors_only'）
DROP FUNCTION IF EXISTS app.upsert_census_staging_media_asset(
  uuid, text, text, bigint, text, text
);
CREATE OR REPLACE FUNCTION app.upsert_census_staging_media_asset(
  p_project_id uuid,
  p_object_key text,
  p_mime_type text,
  p_size_bytes bigint,
  p_sha256 text,
  p_title text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  object_key text,
  mime_type text,
  size_bytes bigint,
  deduplicated boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_org_id uuid;
  v_existing record;
  v_inserted record;
BEGIN
  SELECT p.organization_id
    INTO v_org_id
    FROM public.project p
   WHERE p.id = p_project_id
     AND p.deleted_at IS NULL
   LIMIT 1;

  IF v_org_id IS NULL THEN
    RETURN;
  END IF;

  IF p_sha256 IS NOT NULL AND btrim(p_sha256) <> '' THEN
    SELECT ma.id, ma.object_key, ma.mime_type, ma.size_bytes
      INTO v_existing
      FROM public.media_asset ma
     WHERE ma.project_id = p_project_id
       AND ma.sha256 = p_sha256
     LIMIT 1;

    IF FOUND THEN
      RETURN QUERY
        SELECT v_existing.id,
               v_existing.object_key,
               v_existing.mime_type,
               v_existing.size_bytes,
               true;
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.media_asset (
    project_id,
    organization_id,
    namespace,
    object_key,
    mime_type,
    size_bytes,
    sha256,
    title,
    visibility
  )
  VALUES (
    p_project_id,
    v_org_id,
    'projects',
    p_object_key,
    p_mime_type,
    p_size_bytes,
    NULLIF(btrim(p_sha256), ''),
    p_title,
    'editors_only'
  )
  ON CONFLICT (project_id, sha256) WHERE sha256 IS NOT NULL
  DO UPDATE SET updated_at = now()
  RETURNING public.media_asset.id,
            public.media_asset.object_key,
            public.media_asset.mime_type,
            public.media_asset.size_bytes
    INTO v_inserted;

  RETURN QUERY
    SELECT v_inserted.id,
           v_inserted.object_key,
           v_inserted.mime_type,
           v_inserted.size_bytes,
           (v_inserted.object_key <> p_object_key);
END;
$$;
ALTER FUNCTION app.upsert_census_staging_media_asset(
  uuid, text, text, bigint, text, text
) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.upsert_census_staging_media_asset(
  uuid, text, text, bigint, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.upsert_census_staging_media_asset(
  uuid, text, text, bigint, text, text
) TO genealogy_app;

-- 2. 按项目隔离读取采丁暂存头像媒体元信息（仅限 projects/<project_id>/census-* 前缀）
DROP FUNCTION IF EXISTS app.get_census_staging_media_asset(uuid, uuid);
CREATE OR REPLACE FUNCTION app.get_census_staging_media_asset(
  p_project_id uuid,
  p_asset_id uuid
)
RETURNS TABLE (
  id uuid,
  object_key text,
  mime_type text,
  size_bytes bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT ma.id,
         ma.object_key,
         ma.mime_type,
         ma.size_bytes
    FROM public.media_asset ma
    JOIN public.project p
      ON p.id = ma.project_id
     AND p.deleted_at IS NULL
   WHERE ma.project_id = p_project_id
     AND ma.id = p_asset_id
     AND ma.namespace = 'projects'
     AND ma.object_key LIKE ('projects/' || p_project_id::text || '/census-%')
   LIMIT 1;
$$;
ALTER FUNCTION app.get_census_staging_media_asset(uuid, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.get_census_staging_media_asset(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.get_census_staging_media_asset(uuid, uuid) TO genealogy_app;
