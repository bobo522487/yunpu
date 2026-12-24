-- 谱书版本固定递增编号（删除旧草稿后编号永不漂移、永不复用已删编号）：
-- 1. book 表新增 last_edition_seq 记录该书已分配的最大版本编号；
-- 2. book_edition 表新增 edition_seq 记录该份版本的固定编号，按 (project_id, book_id) 历史创建时间回填；
-- 3. 建唯一索引 (project_id, book_id, edition_seq) 保证同一谱书内编号唯一。
ALTER TABLE public.book
  ADD COLUMN IF NOT EXISTS last_edition_seq integer NOT NULL DEFAULT 0;

ALTER TABLE public.book_edition
  ADD COLUMN IF NOT EXISTS edition_seq integer;

WITH numbered AS (
  SELECT
    project_id,
    id,
    row_number() OVER (
      PARTITION BY project_id, book_id
      ORDER BY created_at ASC, id ASC
    )::integer AS seq_no
  FROM public.book_edition
)
UPDATE public.book_edition AS be
SET edition_seq = n.seq_no
FROM numbered n
WHERE be.project_id = n.project_id
  AND be.id = n.id
  AND be.edition_seq IS NULL;

UPDATE public.book_edition
SET edition_seq = 1
WHERE edition_seq IS NULL;

ALTER TABLE public.book_edition
  ALTER COLUMN edition_seq SET DEFAULT 1,
  ALTER COLUMN edition_seq SET NOT NULL;

UPDATE public.book AS b
SET last_edition_seq = GREATEST(
  b.last_edition_seq,
  COALESCE((
    SELECT MAX(be.edition_seq)
    FROM public.book_edition AS be
    WHERE be.project_id = b.project_id
      AND be.book_id = b.id
  ), 0)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ck_book_last_edition_seq_non_negative'
  ) THEN
    ALTER TABLE public.book
      ADD CONSTRAINT ck_book_last_edition_seq_non_negative CHECK (last_edition_seq >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ck_book_edition_seq_positive'
  ) THEN
    ALTER TABLE public.book_edition
      ADD CONSTRAINT ck_book_edition_seq_positive CHECK (edition_seq > 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_book_edition_seq
  ON public.book_edition (project_id, book_id, edition_seq);
