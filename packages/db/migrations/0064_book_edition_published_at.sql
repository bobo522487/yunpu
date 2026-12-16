-- ADR-0099: 谱书版本显式移动端发布状态（小程序与只读视图仅读取已发布版本）
ALTER TABLE public.book_edition
  ADD COLUMN IF NOT EXISTS published_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_book_edition_published
  ON public.book_edition (project_id, book_id, published_at DESC)
  WHERE published_at IS NOT NULL;
