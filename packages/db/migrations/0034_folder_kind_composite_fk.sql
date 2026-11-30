-- 0034: Enforce folder.kind cross-type integrity declaratively via composite FK (OPT-03 / #38).
-- Replaces the 3 procedural triggers (trg_*_folder_kind) and app.check_folder_kind_match()
-- with UNIQUE(project_id, kind, id) on folder + constant CHECK-constrained folder_kind columns
-- + composite FKs ON DELETE SET NULL (folder_id) on lineage, article, and book.
-- PostgreSQL 18 rejects ON DELETE SET NULL when a generated column participates
-- in the FK, so folder_kind is a plain column with a CHECK constraint instead.

-- 1. Drop legacy procedural folder-kind triggers and helper function.
DROP TRIGGER IF EXISTS trg_lineage_folder_kind ON public.lineage;
DROP TRIGGER IF EXISTS trg_article_folder_kind ON public.article;
DROP TRIGGER IF EXISTS trg_book_folder_kind ON public.book;
DROP FUNCTION IF EXISTS app.check_folder_kind_match();

-- 2. Defensive cleanup: unbind any legacy cross-kind folder_id before adding composite FKs.
ALTER TABLE public.lineage DISABLE TRIGGER trg_reject_archived_org_lineage;
UPDATE public.lineage l
   SET folder_id = NULL
 WHERE l.folder_id IS NOT NULL
   AND EXISTS (
     SELECT 1
       FROM public.folder f
      WHERE f.project_id = l.project_id
        AND f.id = l.folder_id
        AND f.kind <> 'lineage'
   );
ALTER TABLE public.lineage ENABLE TRIGGER trg_reject_archived_org_lineage;

ALTER TABLE public.article DISABLE TRIGGER trg_reject_archived_org_article;
UPDATE public.article a
   SET folder_id = NULL
 WHERE a.folder_id IS NOT NULL
   AND EXISTS (
     SELECT 1
       FROM public.folder f
      WHERE f.project_id = a.project_id
        AND f.id = a.folder_id
        AND f.kind <> 'article'
   );
ALTER TABLE public.article ENABLE TRIGGER trg_reject_archived_org_article;

ALTER TABLE public.book DISABLE TRIGGER trg_reject_archived_org_book;
UPDATE public.book b
   SET folder_id = NULL
 WHERE b.folder_id IS NOT NULL
   AND EXISTS (
     SELECT 1
       FROM public.folder f
      WHERE f.project_id = b.project_id
        AND f.id = b.folder_id
        AND f.kind <> 'book'
   );
ALTER TABLE public.book ENABLE TRIGGER trg_reject_archived_org_book;

-- 3. Add composite unique constraint on folder(project_id, kind, id) as FK target.
ALTER TABLE public.folder
  DROP CONSTRAINT IF EXISTS uq_folder_project_kind_id;
ALTER TABLE public.folder
  ADD CONSTRAINT uq_folder_project_kind_id
  UNIQUE (project_id, kind, id);

-- 4. Add constant STORED generated folder_kind column and composite FK on lineage, article, book.
ALTER TABLE public.lineage
  ADD COLUMN IF NOT EXISTS folder_kind text NOT NULL DEFAULT 'lineage';
ALTER TABLE public.lineage
  DROP CONSTRAINT IF EXISTS ck_lineage_folder_kind;
ALTER TABLE public.lineage
  ADD CONSTRAINT ck_lineage_folder_kind CHECK (folder_kind = 'lineage');
ALTER TABLE public.lineage
  DROP CONSTRAINT IF EXISTS fk_lineage_folder;
ALTER TABLE public.lineage
  ADD CONSTRAINT fk_lineage_folder
  FOREIGN KEY (project_id, folder_kind, folder_id)
  REFERENCES public.folder(project_id, kind, id)
  ON DELETE SET NULL (folder_id);

ALTER TABLE public.article
  ADD COLUMN IF NOT EXISTS folder_kind text NOT NULL DEFAULT 'article';
ALTER TABLE public.article
  DROP CONSTRAINT IF EXISTS ck_article_folder_kind;
ALTER TABLE public.article
  ADD CONSTRAINT ck_article_folder_kind CHECK (folder_kind = 'article');
ALTER TABLE public.article
  DROP CONSTRAINT IF EXISTS fk_article_folder;
ALTER TABLE public.article
  ADD CONSTRAINT fk_article_folder
  FOREIGN KEY (project_id, folder_kind, folder_id)
  REFERENCES public.folder(project_id, kind, id)
  ON DELETE SET NULL (folder_id);

ALTER TABLE public.book
  ADD COLUMN IF NOT EXISTS folder_kind text NOT NULL DEFAULT 'book';
ALTER TABLE public.book
  DROP CONSTRAINT IF EXISTS ck_book_folder_kind;
ALTER TABLE public.book
  ADD CONSTRAINT ck_book_folder_kind CHECK (folder_kind = 'book');
ALTER TABLE public.book
  DROP CONSTRAINT IF EXISTS fk_book_folder;
ALTER TABLE public.book
  ADD CONSTRAINT fk_book_folder
  FOREIGN KEY (project_id, folder_kind, folder_id)
  REFERENCES public.folder(project_id, kind, id)
  ON DELETE SET NULL (folder_id);
