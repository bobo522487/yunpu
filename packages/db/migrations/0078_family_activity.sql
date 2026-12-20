-- ADR-0137 Phase 1: 家族动态播报表（谱书发布与同房头新生儿入谱）

CREATE TABLE IF NOT EXISTS public.family_activity (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('book_published', 'newborn_added')),
  lineage_id uuid NULL,
  target_person_id uuid NULL,
  target_book_id uuid NULL,
  target_edition_id uuid NULL,
  actor_user_id uuid NULL,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_activity_project_created
  ON public.family_activity (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_family_activity_project_lineage_created
  ON public.family_activity (project_id, lineage_id, created_at DESC)
  WHERE lineage_id IS NOT NULL;

ALTER TABLE public.family_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_activity FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS family_activity_member_select ON public.family_activity;
CREATE POLICY family_activity_member_select ON public.family_activity
  FOR SELECT
  USING (app.project_role(project_id) IS NOT NULL);

DROP POLICY IF EXISTS family_activity_editor_insert ON public.family_activity;
CREATE POLICY family_activity_editor_insert ON public.family_activity
  FOR INSERT
  WITH CHECK (app.project_role(project_id) IN ('owner', 'editor'));

GRANT SELECT, INSERT ON public.family_activity TO genealogy_app;
