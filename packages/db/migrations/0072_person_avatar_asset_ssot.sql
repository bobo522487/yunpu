-- ADR-0119: 将 person.avatar_asset_id 收敛为人物头像唯一数据库列真源并删除冗余列 avatar_key。

DO $$
DECLARE
  v_row record;
  v_file_name text;
  v_object_key text;
  v_mime_type text;
  v_asset_id uuid;
BEGIN
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'person'
       AND column_name = 'avatar_key'
  ) THEN
    FOR v_row IN
      SELECT p.project_id, p.id AS person_id, btrim(p.avatar_key) AS raw_key
        FROM public.person p
       WHERE p.avatar_key IS NOT NULL
         AND btrim(p.avatar_key) <> ''
         AND p.avatar_asset_id IS NULL
    LOOP
      IF v_row.raw_key LIKE ('projects/' || v_row.project_id::text || '/%') THEN
        v_object_key := v_row.raw_key;
      ELSE
        v_file_name := regexp_replace(regexp_replace(v_row.raw_key, '\?.*$', ''), '^.*/', '');
        IF v_file_name = '' THEN
          CONTINUE;
        END IF;
        v_object_key := 'projects/' || v_row.project_id::text || '/' || v_file_name;
      END IF;

      SELECT ma.id
        INTO v_asset_id
        FROM public.media_asset ma
       WHERE ma.project_id = v_row.project_id
         AND ma.object_key = v_object_key
       LIMIT 1;

      IF v_asset_id IS NULL THEN
        v_mime_type := CASE lower(substring(v_object_key FROM '\.([^.]+)$'))
          WHEN 'jpg' THEN 'image/jpeg'
          WHEN 'jpeg' THEN 'image/jpeg'
          WHEN 'webp' THEN 'image/webp'
          WHEN 'gif' THEN 'image/gif'
          ELSE 'image/png'
        END;

        INSERT INTO public.media_asset (
          project_id,
          namespace,
          object_key,
          mime_type,
          size_bytes,
          visibility
        )
        VALUES (
          v_row.project_id,
          'projects',
          v_object_key,
          v_mime_type,
          0,
          'clan'
        )
        RETURNING id INTO v_asset_id;
      END IF;

      UPDATE public.person
         SET avatar_asset_id = v_asset_id
       WHERE project_id = v_row.project_id
         AND id = v_row.person_id
         AND avatar_asset_id IS NULL;

      INSERT INTO public.media_link (
        project_id,
        asset_id,
        target_type,
        target_id,
        role,
        sort_order
      )
      VALUES (
        v_row.project_id,
        v_asset_id,
        'person',
        v_row.person_id,
        'avatar',
        0
      )
      ON CONFLICT (project_id, target_id)
      WHERE target_type = 'person' AND role = 'avatar'
      DO NOTHING;
    END LOOP;
  END IF;
END $$;

ALTER TABLE public.person DROP COLUMN IF EXISTS avatar_key;

CREATE INDEX IF NOT EXISTS idx_person_project_avatar_asset
  ON public.person (project_id, avatar_asset_id)
  WHERE avatar_asset_id IS NOT NULL;
