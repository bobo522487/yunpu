-- 采丁小程序「我的申报」按 openid 隔离查询、修改/重提与撤回函数（ADR-0079 / Issue #208）

-- 1. 按 submitter_openid 查询本人申报列表（可选按任务码筛选）
DROP FUNCTION IF EXISTS app.list_my_census_submissions(text, text);
CREATE OR REPLACE FUNCTION app.list_my_census_submissions(
  p_openid text,
  p_task_code text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  task_id uuid,
  task_code text,
  task_title text,
  task_status text,
  task_expires_at timestamptz,
  task_field_config jsonb,
  family_name text,
  hall_name text,
  lineage_name text,
  anchor_display_name text,
  relation_to_anchor text,
  relation_note text,
  submitter_phone_enc bytea,
  submitter_phone_masked text,
  household_payload jsonb,
  sensitive_payload_enc bytea,
  status text,
  reject_reason text,
  reviewed_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT s.id,
         s.task_id,
         t.code AS task_code,
         t.title AS task_title,
         t.status AS task_status,
         t.expires_at AS task_expires_at,
         t.field_config AS task_field_config,
         p.name AS family_name,
         p.hall_name,
         l.name AS lineage_name,
         ap.display_name AS anchor_display_name,
         s.relation_to_anchor,
         s.relation_note,
         s.submitter_phone_enc,
         s.submitter_phone_masked,
         s.household_payload,
         s.sensitive_payload_enc,
         s.status,
         s.reject_reason,
         s.reviewed_at,
         s.created_at,
         s.updated_at
    FROM public.census_submission s
    JOIN public.census_task t
      ON t.project_id = s.project_id
     AND t.id = s.task_id
    JOIN public.project p
      ON p.id = s.project_id
     AND p.deleted_at IS NULL
    JOIN public.lineage l
      ON l.project_id = s.project_id
     AND l.id = s.lineage_id
    LEFT JOIN public.person ap
      ON ap.project_id = t.project_id
     AND ap.id = t.anchor_person_id
   WHERE s.submitter_openid = p_openid
     AND (p_task_code IS NULL OR btrim(p_task_code) = '' OR t.code = btrim(p_task_code))
   ORDER BY s.created_at DESC
   LIMIT 50;
$$;
ALTER FUNCTION app.list_my_census_submissions(text, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.list_my_census_submissions(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.list_my_census_submissions(text, text) TO genealogy_app;

-- 2. 按 (submission_id, submitter_openid) 严格校验归属并读取单条申报与关联任务
DROP FUNCTION IF EXISTS app.get_my_census_submission(uuid, text);
CREATE OR REPLACE FUNCTION app.get_my_census_submission(
  p_submission_id uuid,
  p_openid text
)
RETURNS TABLE (
  id uuid,
  task_id uuid,
  task_code text,
  task_status text,
  task_expires_at timestamptz,
  task_passcode_hash text,
  task_field_config jsonb,
  submitter_openid text,
  status text,
  reject_reason text,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT s.id,
         s.task_id,
         t.code AS task_code,
         t.status AS task_status,
         t.expires_at AS task_expires_at,
         t.passcode_hash AS task_passcode_hash,
         t.field_config AS task_field_config,
         s.submitter_openid,
         s.status,
         s.reject_reason,
         s.created_at,
         s.updated_at
    FROM public.census_submission s
    JOIN public.census_task t
      ON t.project_id = s.project_id
     AND t.id = s.task_id
    JOIN public.project p
      ON p.id = s.project_id
     AND p.deleted_at IS NULL
   WHERE s.id = p_submission_id
     AND s.submitter_openid = p_openid
   LIMIT 1;
$$;
ALTER FUNCTION app.get_my_census_submission(uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.get_my_census_submission(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.get_my_census_submission(uuid, text) TO genealogy_app;

-- 3. 本人修改/驳回重提采丁申报（仅允许 pending / rejected 流转至 pending）
DROP FUNCTION IF EXISTS app.update_my_census_submission(
  uuid, text, bytea, text, text, text, jsonb, bytea
);
CREATE OR REPLACE FUNCTION app.update_my_census_submission(
  p_submission_id uuid,
  p_openid text,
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
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  UPDATE public.census_submission
     SET submitter_phone_enc = p_submitter_phone_enc,
         submitter_phone_masked = p_submitter_phone_masked,
         relation_to_anchor = p_relation_to_anchor,
         relation_note = p_relation_note,
         household_payload = p_household_payload,
         sensitive_payload_enc = p_sensitive_payload_enc,
         status = 'pending',
         reject_reason = NULL,
         reviewed_by = NULL,
         reviewed_at = NULL,
         updated_at = clock_timestamp()
   WHERE public.census_submission.id = p_submission_id
     AND public.census_submission.submitter_openid = p_openid
     AND public.census_submission.status IN ('pending', 'rejected')
  RETURNING public.census_submission.id,
            public.census_submission.task_id,
            public.census_submission.status,
            public.census_submission.created_at,
            public.census_submission.updated_at;
$$;
ALTER FUNCTION app.update_my_census_submission(
  uuid, text, bytea, text, text, text, jsonb, bytea
) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.update_my_census_submission(
  uuid, text, bytea, text, text, text, jsonb, bytea
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.update_my_census_submission(
  uuid, text, bytea, text, text, text, jsonb, bytea
) TO genealogy_app;

-- 4. 本人撤回待审核采丁申报（仅允许 pending -> withdrawn）
DROP FUNCTION IF EXISTS app.withdraw_my_census_submission(uuid, text);
CREATE OR REPLACE FUNCTION app.withdraw_my_census_submission(
  p_submission_id uuid,
  p_openid text
)
RETURNS TABLE (
  id uuid,
  task_id uuid,
  status text,
  updated_at timestamptz
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  UPDATE public.census_submission
     SET status = 'withdrawn',
         updated_at = clock_timestamp()
   WHERE public.census_submission.id = p_submission_id
     AND public.census_submission.submitter_openid = p_openid
     AND public.census_submission.status = 'pending'
  RETURNING public.census_submission.id,
            public.census_submission.task_id,
            public.census_submission.status,
            public.census_submission.updated_at;
$$;
ALTER FUNCTION app.withdraw_my_census_submission(uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.withdraw_my_census_submission(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.withdraw_my_census_submission(uuid, text) TO genealogy_app;
