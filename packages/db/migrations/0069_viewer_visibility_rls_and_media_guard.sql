-- ADR-0116: 将 viewer 读可见性下沉至 PostgreSQL RLS，并封堵媒体二进制下载旁路。

-- 1. 支撑 app.can_download_project_media 按 (project_id, object_key) 索引查验
CREATE INDEX IF NOT EXISTS idx_media_asset_project_object_key
  ON public.media_asset (project_id, object_key);

-- 2. 更新 6 张内容/关联表的 tenant_select 策略：owner/editor 全量可见，viewer 仅可见授权内容
DROP POLICY IF EXISTS tenant_select ON public.article;
CREATE POLICY tenant_select ON public.article
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND privacy <> 'editors'
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.article_revision;
CREATE POLICY tenant_select ON public.article_revision
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND EXISTS (
        SELECT 1
          FROM public.article a
         WHERE a.project_id = article_revision.project_id
           AND a.id = article_revision.article_id
           AND a.privacy <> 'editors'
      )
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.book_edition;
CREATE POLICY tenant_select ON public.book_edition
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND published_at IS NOT NULL
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.book;
CREATE POLICY tenant_select ON public.book
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND EXISTS (
        SELECT 1
          FROM public.book_edition be
         WHERE be.project_id = book.project_id
           AND be.book_id = book.id
           AND be.published_at IS NOT NULL
      )
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.media_asset;
CREATE POLICY tenant_select ON public.media_asset
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND visibility <> 'editors_only'
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.media_link;
CREATE POLICY tenant_select ON public.media_link
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND EXISTS (
        SELECT 1
          FROM public.media_asset ma
         WHERE ma.project_id = media_link.project_id
           AND ma.id = media_link.asset_id
           AND ma.visibility <> 'editors_only'
      )
    )
  );

-- 3. 媒体二进制下载受控判定函数（OWNER TO rls_definer 防止被 media_asset RLS 隐藏行导致零行误放行）
DROP FUNCTION IF EXISTS app.can_download_project_media(uuid, text);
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
  v_visibility text;
BEGIN
  v_role := app.project_role(p_project_id);
  IF v_role IS NULL THEN
    RETURN false;
  END IF;

  IF v_role IN ('owner', 'editor') THEN
    RETURN true;
  END IF;

  -- 采丁暂存头像无论是否在 media_asset 有登记行，对 viewer 一律 fail-closed
  IF p_object_key LIKE ('projects/' || p_project_id::text || '/census-%') THEN
    RETURN false;
  END IF;

  SELECT ma.visibility
    INTO v_visibility
    FROM public.media_asset ma
   WHERE ma.project_id = p_project_id
     AND ma.object_key = p_object_key
   LIMIT 1;

  IF FOUND AND v_visibility = 'editors_only' THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

ALTER FUNCTION app.can_download_project_media(uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.can_download_project_media(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.can_download_project_media(uuid, text) TO genealogy_app;
