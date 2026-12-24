-- ADR-0173 (2026-12-24 修订):
-- 1. 新增可空 content_hash 列用于精确判定谱书草稿与线上已发布版本是否一致；
-- 2. 收敛为每本谱书同一时刻仅保留 1 个已发布线上版本（先清理历史多条已发布记录再建部分唯一索引）。
ALTER TABLE public.book_edition
  ADD COLUMN IF NOT EXISTS content_hash text;

WITH ranked AS (
  SELECT
    project_id,
    id,
    row_number() OVER (
      PARTITION BY project_id, book_id
      ORDER BY published_at DESC, created_at DESC, id DESC
    ) AS rn
  FROM public.book_edition
  WHERE published_at IS NOT NULL
)
UPDATE public.book_edition AS be
SET published_at = NULL
FROM ranked r
WHERE be.project_id = r.project_id
  AND be.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_book_edition_single_published
  ON public.book_edition (project_id, book_id)
  WHERE published_at IS NOT NULL;
