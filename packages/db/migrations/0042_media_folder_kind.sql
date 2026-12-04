-- 0042_media_folder_kind.sql
-- Extend shared `public.folder` with `kind = 'media'` and link `public.media_asset`
-- to `folder` via composite FK `(project_id, folder_kind, folder_id) ON DELETE SET NULL`
-- so article image library folders follow the exact same schema pattern as lineage/article/book (ADR-0070).

ALTER TABLE public.folder
  DROP CONSTRAINT IF EXISTS ck_folder_kind;

ALTER TABLE public.folder
  ADD CONSTRAINT ck_folder_kind
  CHECK (kind IN ('lineage', 'article', 'book', 'media'));

ALTER TABLE public.media_asset
  ADD COLUMN IF NOT EXISTS folder_id uuid,
  ADD COLUMN IF NOT EXISTS folder_kind text NOT NULL DEFAULT 'media';

ALTER TABLE public.media_asset
  DROP CONSTRAINT IF EXISTS ck_media_asset_folder_kind;

ALTER TABLE public.media_asset
  ADD CONSTRAINT ck_media_asset_folder_kind
  CHECK (folder_kind = 'media');

ALTER TABLE public.media_asset
  DROP CONSTRAINT IF EXISTS fk_media_asset_folder;

ALTER TABLE public.media_asset
  ADD CONSTRAINT fk_media_asset_folder
  FOREIGN KEY (project_id, folder_kind, folder_id)
  REFERENCES public.folder (project_id, kind, id)
  ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_media_asset_project_namespace_folder
  ON public.media_asset (project_id, namespace, folder_id);
