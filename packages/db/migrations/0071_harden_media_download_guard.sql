-- ADR-0116 复审加固：强化 app.can_download_project_media 边界与多行 fail-closed 判定。

CREATE OR REPLACE FUNCTION app.can_download_project_media(
  p_project_id uuid,
  p_object_key text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_role text;
  v_projects_prefix text;
  v_articles_prefix text;
BEGIN
  IF p_project_id IS NULL OR p_object_key IS NULL THEN
    RETURN false;
  END IF;

  v_role := app.project_role(p_project_id);
  IF v_role IS NULL THEN
    RETURN false;
  END IF;

  v_projects_prefix := 'projects/' || p_project_id::text || '/';
  v_articles_prefix := 'article-assets/' || p_project_id::text || '/';

  -- 数据库层独立强制对象键归属与路径穿越拦截（对含 owner/editor 在内的全部角色生效）
  IF position('..' in p_object_key) > 0
     OR position(chr(92) in p_object_key) > 0
     OR NOT (
       (starts_with(p_object_key, v_projects_prefix) AND length(p_object_key) > length(v_projects_prefix))
       OR (starts_with(p_object_key, v_articles_prefix) AND length(p_object_key) > length(v_articles_prefix))
     ) THEN
    RETURN false;
  END IF;

  IF v_role IN ('owner', 'editor') THEN
    RETURN true;
  END IF;

  -- 采丁暂存头像无论是否在 media_asset 有登记行，对 viewer 一律 fail-closed
  IF starts_with(p_object_key, v_projects_prefix || 'census-') THEN
    RETURN false;
  END IF;

  -- 非唯一 (project_id, object_key) 下按 EXISTS fail-closed，防止重复登记时任意行放行
  IF EXISTS (
    SELECT 1
      FROM public.media_asset ma
     WHERE ma.project_id = p_project_id
       AND ma.object_key = p_object_key
       AND ma.visibility = 'editors_only'
  ) THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

ALTER FUNCTION app.can_download_project_media(uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.can_download_project_media(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.can_download_project_media(uuid, text) TO genealogy_app;
