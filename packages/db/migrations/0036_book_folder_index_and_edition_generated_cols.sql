-- 0036: Add missing idx_book_project_folder and eliminate book_edition double-write via STORED generated columns (OPT-05 / #40).

-- 1. Add missing folder index on book (aligning with lineage & article).
CREATE INDEX IF NOT EXISTS idx_book_project_folder
  ON public.book (project_id, folder_id);

-- 2. Backfill layout_snapshot defensively if any legacy row omitted the three style keys.
ALTER TABLE public.book_edition DISABLE TRIGGER trg_reject_archived_org_book_edition;
UPDATE public.book_edition
   SET layout_snapshot = jsonb_build_object(
         'bindingStyle', binding_style,
         'lineageStyle', lineage_style,
         'paperSize', paper_size
       ) || layout_snapshot
 WHERE NOT (
   layout_snapshot ? 'bindingStyle'
   AND layout_snapshot ? 'lineageStyle'
   AND layout_snapshot ? 'paperSize'
 );
ALTER TABLE public.book_edition ENABLE TRIGGER trg_reject_archived_org_book_edition;

-- 3. Replace manually double-written style columns with STORED generated columns derived from layout_snapshot.
ALTER TABLE public.book_edition
  DROP CONSTRAINT IF EXISTS ck_book_edition_binding_style,
  DROP CONSTRAINT IF EXISTS ck_book_edition_lineage_style,
  DROP CONSTRAINT IF EXISTS ck_book_edition_paper_size,
  DROP COLUMN binding_style,
  DROP COLUMN lineage_style,
  DROP COLUMN paper_size;

ALTER TABLE public.book_edition
  ADD COLUMN binding_style text NOT NULL
    GENERATED ALWAYS AS (layout_snapshot->>'bindingStyle') STORED,
  ADD COLUMN lineage_style text NOT NULL
    GENERATED ALWAYS AS (layout_snapshot->>'lineageStyle') STORED,
  ADD COLUMN paper_size text NOT NULL
    GENERATED ALWAYS AS (layout_snapshot->>'paperSize') STORED;

ALTER TABLE public.book_edition
  ADD CONSTRAINT ck_book_edition_binding_style
    CHECK (binding_style IN ('thread', 'hardcover')),
  ADD CONSTRAINT ck_book_edition_lineage_style
    CHECK (lineage_style IN ('euler', 'su', 'modern_double')),
  ADD CONSTRAINT ck_book_edition_paper_size
    CHECK (paper_size IN ('thread_185x290', 'a4_210x297', 'k16_185x260'));
