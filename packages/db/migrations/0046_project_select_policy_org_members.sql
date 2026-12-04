-- PR #163 / ADR-0075 follow-up: INSERT .. RETURNING evaluates the SELECT
-- policy on the new row. app.visible_project_array() is STABLE and cannot
-- see a project inserted in the same statement, so organization core members
-- (who per ADR-0075 may access every project in their organization) need an
-- explicit organization-level branch in the SELECT policy.
-- Single-project collaborators remain scoped by the visible_project_array()
-- branch only.

DROP POLICY IF EXISTS tenant_select ON public.project;
CREATE POLICY tenant_select ON public.project
  FOR SELECT TO genealogy_app
  USING (
    organization_id = ANY (app.visible_org_array())
    OR id = ANY (app.visible_project_array())
  );
