-- ADR-0104 (2026-12-24 修订): 独立轻量绑定申请表（用于已入族查看者申请绑定在世未绑定人物）
CREATE TABLE IF NOT EXISTS public.person_binding_request (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id uuid NOT NULL,
  user_id uuid NOT NULL
    REFERENCES auth.user(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  reviewed_by uuid
    REFERENCES auth.user(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_person_binding_request_project
    FOREIGN KEY (project_id)
    REFERENCES public.project(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_person_binding_request_person
    FOREIGN KEY (project_id, person_id)
    REFERENCES public.person(project_id, id)
    ON DELETE CASCADE,
  CONSTRAINT ck_person_binding_request_status
    CHECK (status IN ('pending', 'approved', 'rejected'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_person_binding_request_pending
  ON public.person_binding_request (project_id, user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_person_binding_request_project_status
  ON public.person_binding_request (project_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_person_binding_request_user
  ON public.person_binding_request (user_id);

DROP TRIGGER IF EXISTS trg_touch_updated_at ON public.person_binding_request;
CREATE TRIGGER trg_touch_updated_at
  BEFORE UPDATE ON public.person_binding_request
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE public.person_binding_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.person_binding_request FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.person_binding_request TO genealogy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.person_binding_request TO rls_definer;

DROP POLICY IF EXISTS tenant_select ON public.person_binding_request;
CREATE POLICY tenant_select ON public.person_binding_request
  FOR SELECT TO genealogy_app
  USING (
    user_id = app.current_user_id()
    OR app.project_role(project_id) IN ('owner', 'admin')
  );

DROP POLICY IF EXISTS tenant_insert ON public.person_binding_request;
CREATE POLICY tenant_insert ON public.person_binding_request
  FOR INSERT TO genealogy_app
  WITH CHECK (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS tenant_update ON public.person_binding_request;
CREATE POLICY tenant_update ON public.person_binding_request
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'))
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_delete ON public.person_binding_request;
CREATE POLICY tenant_delete ON public.person_binding_request
  FOR DELETE TO genealogy_app
  USING (
    user_id = app.current_user_id()
    OR app.project_role(project_id) IN ('owner', 'admin')
  );
