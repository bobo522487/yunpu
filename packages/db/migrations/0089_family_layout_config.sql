-- ADR-0154: 家族级 1:1 版式设置表（project_layout_config）+ 谱书单本出版元数据拆列（移除 book.layout_config）。

-- 1. 新建 1:1 家族版式设置表
CREATE TABLE IF NOT EXISTS public.project_layout_config (
  project_id uuid PRIMARY KEY REFERENCES public.project(id) ON DELETE CASCADE,
  layout_config jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES auth.user(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_project_layout_config_object CHECK (jsonb_typeof(layout_config) = 'object'),
  CONSTRAINT ck_project_layout_config_version_positive CHECK (version > 0)
);

-- 2. 配置 RLS（所有家族成员可读，仅 owner / admin 可写）
ALTER TABLE public.project_layout_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_layout_config FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_layout_config TO genealogy_app;

DROP POLICY IF EXISTS tenant_select ON public.project_layout_config;
CREATE POLICY tenant_select ON public.project_layout_config
  FOR SELECT TO genealogy_app
  USING (app.project_role(project_id) IS NOT NULL);

DROP POLICY IF EXISTS tenant_insert ON public.project_layout_config;
CREATE POLICY tenant_insert ON public.project_layout_config
  FOR INSERT TO genealogy_app
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_update ON public.project_layout_config;
CREATE POLICY tenant_update ON public.project_layout_config
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'))
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_delete ON public.project_layout_config;
CREATE POLICY tenant_delete ON public.project_layout_config
  FOR DELETE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'));

-- 3. 为 book 表增加单本出版元数据与起始页码列
ALTER TABLE public.book
  ADD COLUMN IF NOT EXISTS publishing_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS start_page_no integer NOT NULL DEFAULT 1;

ALTER TABLE public.book
  DROP CONSTRAINT IF EXISTS ck_book_publishing_meta_object,
  ADD CONSTRAINT ck_book_publishing_meta_object CHECK (jsonb_typeof(publishing_meta) = 'object');

ALTER TABLE public.book
  DROP CONSTRAINT IF EXISTS ck_book_start_page_no_range,
  ADD CONSTRAINT ck_book_start_page_no_range CHECK (start_page_no >= 1 AND start_page_no <= 99999);

-- 4. 存量数据回填（仅当 book.layout_config 仍存在时执行，保证幂等）
DO $$
DECLARE
  v_default_layout jsonb := '{
    "bindingStyle": "thread",
    "lineageStyle": "euler",
    "paperSize": "thread_185x290",
    "borderStyle": "double",
    "fontFamily": "song",
    "density": "standard",
    "fishtailStyle": "black",
    "showHallName": true,
    "showHeaderName": true,
    "pageNumberStyle": "chinese"
  }'::jsonb;
BEGIN
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'book'
       AND column_name = 'layout_config'
  ) THEN
    -- 4a. 回填 book.publishing_meta（保留 publishingMeta 与封面字段显隐开关）与 book.start_page_no
    UPDATE public.book
       SET publishing_meta =
             COALESCE(layout_config->'publishingMeta', '{}'::jsonb)
             || CASE WHEN layout_config ? 'showCoverHallName'
                     THEN jsonb_build_object('showCoverHallName', layout_config->'showCoverHallName')
                     ELSE '{}'::jsonb END
             || CASE WHEN layout_config ? 'showCoverVolume'
                     THEN jsonb_build_object('showCoverVolume', layout_config->'showCoverVolume')
                     ELSE '{}'::jsonb END
             || CASE WHEN layout_config ? 'showCoverEditor'
                     THEN jsonb_build_object('showCoverEditor', layout_config->'showCoverEditor')
                     ELSE '{}'::jsonb END
             || CASE WHEN layout_config ? 'showCoverCompilationDate'
                     THEN jsonb_build_object('showCoverCompilationDate', layout_config->'showCoverCompilationDate')
                     ELSE '{}'::jsonb END,
           start_page_no = CASE
             WHEN (layout_config->>'startPageNo') ~ '^[0-9]+$'
                  AND (layout_config->>'startPageNo')::int BETWEEN 1 AND 99999
               THEN (layout_config->>'startPageNo')::int
             ELSE 1
           END;

    -- 4b. 存量有谱书的家族：取最近更新（updated_at DESC, id DESC）的那部谱书提取纯版式字段写入 project_layout_config
    INSERT INTO public.project_layout_config (project_id, layout_config, version, created_at, updated_at)
    SELECT DISTINCT ON (b.project_id)
      b.project_id,
      (
        (b.layout_config - 'publishingMeta' - 'startPageNo' - 'showCoverHallName' - 'showCoverVolume' - 'showCoverEditor' - 'showCoverCompilationDate')
        || CASE
             WHEN jsonb_typeof(b.layout_config->'publishingMeta'->'pageTemplates') = 'object'
               THEN jsonb_build_object('pageTemplates', b.layout_config->'publishingMeta'->'pageTemplates')
             ELSE '{}'::jsonb
           END
      ),
      1,
      b.created_at,
      b.updated_at
      FROM public.book b
     WHERE EXISTS (SELECT 1 FROM public.project p WHERE p.id = b.project_id)
     ORDER BY b.project_id, b.updated_at DESC, b.id DESC
    ON CONFLICT (project_id) DO NOTHING;

    -- 4c. 彻底移除 book.layout_config 列（不做新旧双写）
    ALTER TABLE public.book
      DROP CONSTRAINT IF EXISTS ck_book_layout_config_object,
      DROP COLUMN IF EXISTS layout_config;
  END IF;

  -- 4d. 尚无谱书的家族回填默认版式
  INSERT INTO public.project_layout_config (project_id, layout_config, version)
  SELECT p.id, v_default_layout, 1
    FROM public.project p
   WHERE NOT EXISTS (
     SELECT 1 FROM public.project_layout_config plc WHERE plc.project_id = p.id
   )
  ON CONFLICT (project_id) DO NOTHING;
END $$;
