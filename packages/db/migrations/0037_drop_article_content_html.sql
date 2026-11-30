-- 0037: Drop redundant content_html from article and article_revision (OPT-02 / #41).
-- content_json (ProseMirror/Tiptap AST) is the sole source of truth; HTML is projected on demand.

ALTER TABLE public.article
  DROP COLUMN IF EXISTS content_html;

ALTER TABLE public.article_revision
  DROP COLUMN IF EXISTS content_html;
