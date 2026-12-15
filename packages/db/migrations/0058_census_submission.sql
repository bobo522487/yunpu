-- ADR-0079: 采丁申报暂存表（census_submission）及小程序安全定义函数
-- 1. 新建 public.census_submission（四态流转、整户结构化非敏载荷 + AES-256-GCM 敏感加密载荷）
-- 2. 启用强制 RLS：仅家族 owner / editor 可读写，viewer 无权访问
-- 3. 新增 rls_definer 安全定义函数支持无 project_member 身份的宗亲扫码校验与提交申报

-- 为复合外键 (project_id, task_id) 补充父表唯一约束
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_census_task_project_id'
  ) THEN
    ALTER TABLE public.census_task
      ADD CONSTRAINT uq_census_task_project_id UNIQUE (project_id, id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.census_submission (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id uuid NOT NULL
    REFERENCES public.project(id) ON DELETE CASCADE,
  lineage_id uuid NOT NULL,
  task_id uuid NOT NULL,
  submitter_openid text NOT NULL,
  submitter_phone_enc bytea,
  submitter_phone_masked text,
  relation_to_anchor text NOT NULL DEFAULT 'child',
  relation_note text,
  household_payload jsonb NOT NULL,
  sensitive_payload_enc bytea,
  status text NOT NULL DEFAULT 'pending',
  reject_reason text,
  reviewed_by uuid
    REFERENCES auth.user(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  resolved_person_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_census_submission_lineage
    FOREIGN KEY (project_id, lineage_id)
    REFERENCES public.lineage(project_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_census_submission_task
    FOREIGN KEY (project_id, task_id)
    REFERENCES public.census_task(project_id, id)
    ON DELETE CASCADE,
  CONSTRAINT ck_census_submission_openid_not_blank
    CHECK (btrim(submitter_openid) <> ''),
  CONSTRAINT ck_census_submission_relation
    CHECK (relation_to_anchor IN ('child', 'grandchild', 'sibling', 'parent', 'self', 'other')),
  CONSTRAINT ck_census_submission_status
    CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn'))
);

CREATE INDEX IF NOT EXISTS idx_census_submission_project_status_created
  ON public.census_submission (project_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_census_submission_task_status
  ON public.census_submission (task_id, status);

CREATE INDEX IF NOT EXISTS idx_census_submission_openid_created
  ON public.census_submission (submitter_openid, created_at DESC);

DROP TRIGGER IF EXISTS trg_touch_updated_at ON public.census_submission;
CREATE TRIGGER trg_touch_updated_at
  BEFORE UPDATE ON public.census_submission
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE public.census_submission ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.census_submission FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.census_submission TO genealogy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.census_submission TO rls_definer;

DROP POLICY IF EXISTS tenant_select ON public.census_submission;
CREATE POLICY tenant_select ON public.census_submission
  FOR SELECT TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'editor'));

DROP POLICY IF EXISTS tenant_insert ON public.census_submission;
CREATE POLICY tenant_insert ON public.census_submission
  FOR INSERT TO genealogy_app
  WITH CHECK (app.project_role(project_id) IN ('owner', 'editor'));

DROP POLICY IF EXISTS tenant_update ON public.census_submission;
CREATE POLICY tenant_update ON public.census_submission
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'editor'))
  WITH CHECK (app.project_role(project_id) IN ('owner', 'editor'));

DROP POLICY IF EXISTS tenant_delete ON public.census_submission;
CREATE POLICY tenant_delete ON public.census_submission
  FOR DELETE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'editor'));

-- 供小程序扫码落地页解析任务脱敏摘要（零 project_member 门槛，严禁返回谱系树或敏感字段）
DROP FUNCTION IF EXISTS app.resolve_census_task_by_code(text);
CREATE OR REPLACE FUNCTION app.resolve_census_task_by_code(p_code text)
RETURNS TABLE (
  task_id uuid,
  project_id uuid,
  lineage_id uuid,
  anchor_person_id uuid,
  code text,
  title text,
  status text,
  expires_at timestamptz,
  passcode_hash text,
  field_config jsonb,
  family_name text,
  hall_name text,
  lineage_name text,
  anchor_display_name text,
  anchor_generation_word text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT t.id AS task_id,
         t.project_id,
         t.lineage_id,
         t.anchor_person_id,
         t.code,
         t.title,
         t.status,
         t.expires_at,
         t.passcode_hash,
         t.field_config,
         p.name AS family_name,
         p.hall_name,
         l.name AS lineage_name,
         ap.display_name AS anchor_display_name,
         ap.generation_word AS anchor_generation_word
    FROM public.census_task t
    JOIN public.project p
      ON p.id = t.project_id
     AND p.deleted_at IS NULL
    JOIN public.lineage l
      ON l.project_id = t.project_id
     AND l.id = t.lineage_id
    LEFT JOIN public.person ap
      ON ap.project_id = t.project_id
     AND ap.id = t.anchor_person_id
   WHERE t.code = p_code
   LIMIT 1;
$$;
ALTER FUNCTION app.resolve_census_task_by_code(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.resolve_census_task_by_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.resolve_census_task_by_code(text) TO genealogy_app;

-- 供小程序提交采丁申报暂存单（仅允许写入 pending 状态）
DROP FUNCTION IF EXISTS app.insert_census_submission(
  uuid, uuid, uuid, text, bytea, text, text, text, jsonb, bytea
);
CREATE OR REPLACE FUNCTION app.insert_census_submission(
  p_project_id uuid,
  p_lineage_id uuid,
  p_task_id uuid,
  p_submitter_openid text,
  p_submitter_phone_enc bytea,
  p_submitter_phone_masked text,
  p_relation_to_anchor text,
  p_relation_note text,
  p_household_payload jsonb,
  p_sensitive_payload_enc bytea
)
RETURNS TABLE (
  id uuid,
  task_id uuid,
  status text,
  created_at timestamptz
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  INSERT INTO public.census_submission (
    project_id,
    lineage_id,
    task_id,
    submitter_openid,
    submitter_phone_enc,
    submitter_phone_masked,
    relation_to_anchor,
    relation_note,
    household_payload,
    sensitive_payload_enc,
    status
  )
  VALUES (
    p_project_id,
    p_lineage_id,
    p_task_id,
    p_submitter_openid,
    p_submitter_phone_enc,
    p_submitter_phone_masked,
    p_relation_to_anchor,
    p_relation_note,
    p_household_payload,
    p_sensitive_payload_enc,
    'pending'
  )
  RETURNING public.census_submission.id,
            public.census_submission.task_id,
            public.census_submission.status,
            public.census_submission.created_at;
$$;
ALTER FUNCTION app.insert_census_submission(
  uuid, uuid, uuid, text, bytea, text, text, text, jsonb, bytea
) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.insert_census_submission(
  uuid, uuid, uuid, text, bytea, text, text, text, jsonb, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.insert_census_submission(
  uuid, uuid, uuid, text, bytea, text, text, text, jsonb, bytea
) TO genealogy_app;
