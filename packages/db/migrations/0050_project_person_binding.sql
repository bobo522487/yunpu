-- ADR-0077: 账号绑定谱系人物（预留手机号短信核验模式，零审批表）
-- 1. 新建 public.project_person_binding（覆盖 owner / admin / editor / viewer 全角色）
-- 2. 同一家族内严格 1 对 1：PK(project_id, user_id) + UNIQUE(project_id, person_id)
-- 3. 联合外键 (project_id, person_id) -> public.person(project_id, id) ON DELETE CASCADE 杜绝跨家族绑定
-- 4. 启用 RLS 与触发器

CREATE TABLE IF NOT EXISTS public.project_person_binding (
  project_id uuid NOT NULL,
  organization_id uuid NOT NULL
    REFERENCES auth.organization(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL
    REFERENCES auth.user(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  verification_method text NOT NULL DEFAULT 'direct',
  bound_by uuid
    REFERENCES auth.user(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_project_person_binding PRIMARY KEY (project_id, user_id),
  CONSTRAINT fk_project_person_binding_project
    FOREIGN KEY (organization_id, project_id)
    REFERENCES public.project(organization_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_project_person_binding_person
    FOREIGN KEY (project_id, person_id)
    REFERENCES public.person(project_id, id)
    ON DELETE CASCADE,
  CONSTRAINT ck_project_person_binding_verification_method
    CHECK (verification_method IN ('direct', 'sms_phone'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_person_binding_person
  ON public.project_person_binding (project_id, person_id);

CREATE INDEX IF NOT EXISTS idx_project_person_binding_user
  ON public.project_person_binding (user_id);

CREATE INDEX IF NOT EXISTS idx_project_person_binding_org_user
  ON public.project_person_binding (organization_id, user_id);

DROP TRIGGER IF EXISTS trg_touch_updated_at ON public.project_person_binding;
CREATE TRIGGER trg_touch_updated_at
  BEFORE UPDATE ON public.project_person_binding
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE public.project_person_binding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_person_binding FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_person_binding TO genealogy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_person_binding TO rls_definer;

DROP POLICY IF EXISTS tenant_select ON public.project_person_binding;
CREATE POLICY tenant_select ON public.project_person_binding
  FOR SELECT TO genealogy_app
  USING (
    user_id = app.current_user_id()
    OR app.is_org_manager(organization_id)
    OR app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS tenant_insert ON public.project_person_binding;
CREATE POLICY tenant_insert ON public.project_person_binding
  FOR INSERT TO genealogy_app
  WITH CHECK (
    app.is_org_manager(organization_id)
    OR (
      user_id = app.current_user_id()
      AND app.project_role(project_id) IS NOT NULL
    )
  );

DROP POLICY IF EXISTS tenant_update ON public.project_person_binding;
CREATE POLICY tenant_update ON public.project_person_binding
  FOR UPDATE TO genealogy_app
  USING (
    app.is_org_manager(organization_id)
    OR (
      user_id = app.current_user_id()
      AND app.project_role(project_id) IS NOT NULL
    )
  )
  WITH CHECK (
    app.is_org_manager(organization_id)
    OR (
      user_id = app.current_user_id()
      AND app.project_role(project_id) IS NOT NULL
    )
  );

DROP POLICY IF EXISTS tenant_delete ON public.project_person_binding;
CREATE POLICY tenant_delete ON public.project_person_binding
  FOR DELETE TO genealogy_app
  USING (
    app.is_org_manager(organization_id)
    OR (
      user_id = app.current_user_id()
      AND app.project_role(project_id) IS NOT NULL
    )
  );
