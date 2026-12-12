-- ADR-0079: 二维码小程序采丁任务（census_task）
-- 1. 新建 public.census_task（归属指定家族与谱系图，可选绑定锚点谱系人物）
-- 2. 启用 RLS，仅家族 owner / editor 可读写，viewer 无权访问
-- 3. 扩展 audit_log entity_type 白名单以支持 census_task / census_submission

CREATE TABLE IF NOT EXISTS public.census_task (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id uuid NOT NULL
    REFERENCES public.project(id) ON DELETE CASCADE,
  lineage_id uuid NOT NULL,
  anchor_person_id uuid,
  code text NOT NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  expires_at timestamptz,
  passcode_hash text,
  field_config jsonb NOT NULL DEFAULT '{"collectIdCard":false}'::jsonb,
  created_by uuid NOT NULL
    REFERENCES auth.user(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_census_task_code UNIQUE (code),
  CONSTRAINT fk_census_task_lineage
    FOREIGN KEY (project_id, lineage_id)
    REFERENCES public.lineage(project_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_census_task_anchor_person
    FOREIGN KEY (project_id, anchor_person_id)
    REFERENCES public.person(project_id, id)
    ON DELETE SET NULL,
  CONSTRAINT ck_census_task_code_len
    CHECK (char_length(code) BETWEEN 6 AND 32),
  CONSTRAINT ck_census_task_title_not_blank
    CHECK (btrim(title) <> ''),
  CONSTRAINT ck_census_task_status
    CHECK (status IN ('active', 'paused', 'closed'))
);

CREATE INDEX IF NOT EXISTS idx_census_task_project_updated
  ON public.census_task (project_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_census_task_project_lineage
  ON public.census_task (project_id, lineage_id);

DROP TRIGGER IF EXISTS trg_touch_updated_at ON public.census_task;
CREATE TRIGGER trg_touch_updated_at
  BEFORE UPDATE ON public.census_task
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE public.census_task ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.census_task FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.census_task TO genealogy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.census_task TO rls_definer;

DROP POLICY IF EXISTS tenant_select ON public.census_task;
CREATE POLICY tenant_select ON public.census_task
  FOR SELECT TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'editor'));

DROP POLICY IF EXISTS tenant_insert ON public.census_task;
CREATE POLICY tenant_insert ON public.census_task
  FOR INSERT TO genealogy_app
  WITH CHECK (app.project_role(project_id) IN ('owner', 'editor'));

DROP POLICY IF EXISTS tenant_update ON public.census_task;
CREATE POLICY tenant_update ON public.census_task
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'editor'))
  WITH CHECK (app.project_role(project_id) IN ('owner', 'editor'));

DROP POLICY IF EXISTS tenant_delete ON public.census_task;
CREATE POLICY tenant_delete ON public.census_task
  FOR DELETE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'editor'));

-- 扩展审计日志 entity_type 约束，允许记录采丁任务与采丁申报审计
ALTER TABLE public.audit_log
  DROP CONSTRAINT IF EXISTS ck_audit_log_entity_type;

ALTER TABLE public.audit_log
  ADD CONSTRAINT ck_audit_log_entity_type
  CHECK (entity_type IN (
    'project',
    'user',
    'join_request',
    'invite',
    'audit_log',
    'folder',
    'lineage',
    'person',
    'person_name',
    'person_relation',
    'person_event',
    'lineage_projection',
    'article',
    'article_revision',
    'book',
    'book_edition',
    'census_task',
    'census_submission'
  )) NOT VALID;
