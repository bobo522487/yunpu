-- 0038: Normalize article person & lineage references into FK-enforced join tables (OPT-06 / #42).
-- Replaces dangling JSONB UUID arrays (article.linked_person_ids / linked_chart_ids)
-- with article_person_ref & article_lineage_ref carrying ON DELETE CASCADE FKs and reverse-lookup indexes.

-- 1. Create article_person_ref join table.
CREATE TABLE public.article_person_ref (
  project_id uuid NOT NULL,
  article_id uuid NOT NULL,
  person_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_article_person_ref PRIMARY KEY (project_id, article_id, person_id),
  CONSTRAINT fk_article_person_ref_project FOREIGN KEY (organization_id, project_id)
    REFERENCES public.project(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_article_person_ref_article FOREIGN KEY (project_id, article_id)
    REFERENCES public.article(project_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_article_person_ref_person FOREIGN KEY (project_id, person_id)
    REFERENCES public.person(project_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_article_person_ref_org_project
  ON public.article_person_ref (organization_id, project_id);
CREATE INDEX idx_article_person_ref_person
  ON public.article_person_ref (project_id, person_id);

-- 2. Create article_lineage_ref join table.
CREATE TABLE public.article_lineage_ref (
  project_id uuid NOT NULL,
  article_id uuid NOT NULL,
  lineage_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_article_lineage_ref PRIMARY KEY (project_id, article_id, lineage_id),
  CONSTRAINT fk_article_lineage_ref_project FOREIGN KEY (organization_id, project_id)
    REFERENCES public.project(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_article_lineage_ref_article FOREIGN KEY (project_id, article_id)
    REFERENCES public.article(project_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_article_lineage_ref_lineage FOREIGN KEY (project_id, lineage_id)
    REFERENCES public.lineage(project_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_article_lineage_ref_org_project
  ON public.article_lineage_ref (organization_id, project_id);
CREATE INDEX idx_article_lineage_ref_lineage
  ON public.article_lineage_ref (project_id, lineage_id);

-- 3. Backfill valid references from legacy JSONB arrays (silently dropping dangling or non-UUID entries).
INSERT INTO public.article_person_ref (project_id, article_id, person_id, organization_id)
SELECT DISTINCT a.project_id, a.id, p.id, a.organization_id
  FROM public.article a
 CROSS JOIN LATERAL jsonb_array_elements_text(a.linked_person_ids) AS ref_text(val)
  JOIN public.person p
    ON p.project_id = a.project_id
   AND ref_text.val ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
   AND p.id = ref_text.val::uuid
ON CONFLICT DO NOTHING;

INSERT INTO public.article_lineage_ref (project_id, article_id, lineage_id, organization_id)
SELECT DISTINCT a.project_id, a.id, l.id, a.organization_id
  FROM public.article a
 CROSS JOIN LATERAL jsonb_array_elements_text(a.linked_chart_ids) AS ref_text(val)
  JOIN public.lineage l
    ON l.project_id = a.project_id
   AND ref_text.val ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
   AND l.id = ref_text.val::uuid
ON CONFLICT DO NOTHING;

-- 4. Drop legacy JSONB array columns and check constraints on article.
ALTER TABLE public.article
  DROP CONSTRAINT IF EXISTS ck_article_linked_persons_array,
  DROP CONSTRAINT IF EXISTS ck_article_linked_charts_array,
  DROP COLUMN IF EXISTS linked_person_ids,
  DROP COLUMN IF EXISTS linked_chart_ids;

-- 5. Enable FORCE RLS, policies (leaf SELECT uses visible_org_array only), grants, and triggers.
ALTER TABLE public.article_person_ref ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_person_ref FORCE ROW LEVEL SECURITY;
ALTER TABLE public.article_lineage_ref ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_lineage_ref FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_select ON public.article_person_ref
  AS PERMISSIVE FOR SELECT TO genealogy_app
  USING (organization_id = ANY (app.visible_org_array()));
CREATE POLICY tenant_insert ON public.article_person_ref
  AS PERMISSIVE FOR INSERT TO genealogy_app
  WITH CHECK (
    organization_id = ANY (app.visible_org_array())
    AND app.member_role(organization_id) IN ('editor', 'admin')
  );
CREATE POLICY tenant_update ON public.article_person_ref
  AS PERMISSIVE FOR UPDATE TO genealogy_app
  USING (
    organization_id = ANY (app.visible_org_array())
    AND app.member_role(organization_id) IN ('editor', 'admin')
  )
  WITH CHECK (
    organization_id = ANY (app.visible_org_array())
    AND app.member_role(organization_id) IN ('editor', 'admin')
  );
CREATE POLICY tenant_delete ON public.article_person_ref
  AS PERMISSIVE FOR DELETE TO genealogy_app
  USING (
    organization_id = ANY (app.visible_org_array())
    AND app.member_role(organization_id) IN ('editor', 'admin')
  );

CREATE POLICY tenant_select ON public.article_lineage_ref
  AS PERMISSIVE FOR SELECT TO genealogy_app
  USING (organization_id = ANY (app.visible_org_array()));
CREATE POLICY tenant_insert ON public.article_lineage_ref
  AS PERMISSIVE FOR INSERT TO genealogy_app
  WITH CHECK (
    organization_id = ANY (app.visible_org_array())
    AND app.member_role(organization_id) IN ('editor', 'admin')
  );
CREATE POLICY tenant_update ON public.article_lineage_ref
  AS PERMISSIVE FOR UPDATE TO genealogy_app
  USING (
    organization_id = ANY (app.visible_org_array())
    AND app.member_role(organization_id) IN ('editor', 'admin')
  )
  WITH CHECK (
    organization_id = ANY (app.visible_org_array())
    AND app.member_role(organization_id) IN ('editor', 'admin')
  );
CREATE POLICY tenant_delete ON public.article_lineage_ref
  AS PERMISSIVE FOR DELETE TO genealogy_app
  USING (
    organization_id = ANY (app.visible_org_array())
    AND app.member_role(organization_id) IN ('editor', 'admin')
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.article_person_ref TO genealogy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.article_lineage_ref TO genealogy_app;

CREATE TRIGGER trg_reject_archived_org_article_person_ref
  BEFORE INSERT OR UPDATE OR DELETE ON public.article_person_ref
  FOR EACH ROW EXECUTE FUNCTION app.reject_archived_org_write();
CREATE TRIGGER trg_reject_archived_org_article_lineage_ref
  BEFORE INSERT OR UPDATE OR DELETE ON public.article_lineage_ref
  FOR EACH ROW EXECUTE FUNCTION app.reject_archived_org_write();

CREATE TRIGGER trg_guard_scope_immutable
  BEFORE UPDATE ON public.article_person_ref
  FOR EACH ROW EXECUTE FUNCTION app.guard_scope_immutable();
CREATE TRIGGER trg_guard_scope_immutable
  BEFORE UPDATE ON public.article_lineage_ref
  FOR EACH ROW EXECUTE FUNCTION app.guard_scope_immutable();
