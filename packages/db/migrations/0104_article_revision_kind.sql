-- ADR-0247: 谱文修订历史区分手动修订（manual）与自动快照（auto）

ALTER TABLE public.article_revision
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'manual';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_article_revision_kind'
  ) THEN
    ALTER TABLE public.article_revision
      ADD CONSTRAINT chk_article_revision_kind
      CHECK (kind IN ('manual', 'auto'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_article_revision_article_kind_created
  ON public.article_revision (project_id, article_id, kind, created_at DESC, id DESC);
