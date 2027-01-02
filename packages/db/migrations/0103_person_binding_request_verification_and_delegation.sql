-- ADR-0244: 成员绑定申请核验字段、手机号静默比对函数与直系近亲委托审批 RLS

ALTER TABLE public.person_binding_request
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS verification_note text,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

-- 1. 判定当前登录用户是否有权审批指定家族内针对 p_person_id 的绑定申请：
--    - owner / admin 直接有权；
--    - 家族开启 delegated_approval 且当前用户已绑定人物时，目标人物落在
--      app.list_delegated_unbound_relatives(p_project_id, self_person_id) 单一真源内即有权。
DROP FUNCTION IF EXISTS app.can_review_person_binding_request(uuid, uuid);
CREATE OR REPLACE FUNCTION app.can_review_person_binding_request(
  p_project_id uuid,
  p_person_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_role text;
  v_policy text;
  v_self_person_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_role := app.project_role(p_project_id);
  IF v_role IN ('owner', 'admin') THEN
    RETURN true;
  END IF;

  IF v_role IS NULL THEN
    RETURN false;
  END IF;

  SELECT p.member_invite_policy
    INTO v_policy
    FROM public.project p
   WHERE p.id = p_project_id
     AND p.deleted_at IS NULL
   LIMIT 1;

  IF v_policy <> 'delegated_approval' THEN
    RETURN false;
  END IF;

  SELECT ppb.person_id
    INTO v_self_person_id
    FROM public.project_person_binding ppb
   WHERE ppb.project_id = p_project_id
     AND ppb.user_id = v_uid
   LIMIT 1;

  IF v_self_person_id IS NULL THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
      FROM app.list_delegated_unbound_relatives(p_project_id, v_self_person_id) r
     WHERE r.person_id = p_person_id
  );
END;
$$;

ALTER FUNCTION app.can_review_person_binding_request(uuid, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.can_review_person_binding_request(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.can_review_person_binding_request(uuid, uuid) TO genealogy_app;

-- 2. 静默比对目标人物谱内预留手机号（仅返回 boolean，不向非管理员泄露任何手机号原文）：
--    要求目标人物在世、未合并、未绑定，且 p_normalized_phone 在全家族中唯一命中该目标人物。
DROP FUNCTION IF EXISTS app.match_person_binding_phone(uuid, uuid, text);
CREATE OR REPLACE FUNCTION app.match_person_binding_phone(
  p_project_id uuid,
  p_person_id uuid,
  p_normalized_phone text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_clean text := regexp_replace(COALESCE(p_normalized_phone, ''), '[^0-9]', '', 'g');
  v_matched_count int := 0;
  v_target_matched boolean := false;
BEGIN
  IF v_uid IS NULL OR app.project_role(p_project_id) IS NULL THEN
    RETURN false;
  END IF;

  IF length(v_clean) < 7 THEN
    RETURN false;
  END IF;

  WITH matched_persons AS (
    SELECT DISTINCT p.id
      FROM public.person p
      JOIN public.person_attribute pa
        ON pa.project_id = p.project_id
       AND pa.person_id = p.id
       AND pa.kind = 'phone'
     WHERE p.project_id = p_project_id
       AND p.merged_into_id IS NULL
       AND p.is_living = true
       AND NOT EXISTS (
         SELECT 1
           FROM public.project_person_binding ppb
          WHERE ppb.project_id = p.project_id
            AND ppb.person_id = p.id
       )
       AND length(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g')) >= 7
       AND (
         regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g') = v_clean
         OR (
           length(v_clean) >= 11
           AND length(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g')) >= 11
           AND right(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g'), 11) = right(v_clean, 11)
         )
       )
  )
  SELECT
    count(*)::int,
    COALESCE(bool_or(id = p_person_id), false)
    INTO v_matched_count, v_target_matched
    FROM matched_persons;

  RETURN v_matched_count = 1 AND v_target_matched;
END;
$$;

GRANT SELECT ON public.person_attribute TO rls_definer;
ALTER FUNCTION app.match_person_binding_phone(uuid, uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.match_person_binding_phone(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.match_person_binding_phone(uuid, uuid, text) TO genealogy_app;

-- 3. 扩展 person_binding_request RLS：允许符合 delegated_approval 范围的直系近亲查看与审批
DROP POLICY IF EXISTS tenant_select ON public.person_binding_request;
CREATE POLICY tenant_select ON public.person_binding_request
  FOR SELECT TO genealogy_app
  USING (
    user_id = app.current_user_id()
    OR app.can_review_person_binding_request(project_id, person_id)
  );

DROP POLICY IF EXISTS tenant_update ON public.person_binding_request;
CREATE POLICY tenant_update ON public.person_binding_request
  FOR UPDATE TO genealogy_app
  USING (app.can_review_person_binding_request(project_id, person_id))
  WITH CHECK (app.can_review_person_binding_request(project_id, person_id));

-- 4. 扩展 project_person_binding RLS：允许符合 delegated_approval 范围的直系近亲在审批通过时写入绑定
DROP POLICY IF EXISTS tenant_insert ON public.project_person_binding;
CREATE POLICY tenant_insert ON public.project_person_binding
  FOR INSERT TO genealogy_app
  WITH CHECK (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
    OR app.can_review_person_binding_request(project_id, person_id)
  );

DROP POLICY IF EXISTS tenant_update ON public.project_person_binding;
CREATE POLICY tenant_update ON public.project_person_binding
  FOR UPDATE TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
    OR app.can_review_person_binding_request(project_id, person_id)
  )
  WITH CHECK (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
    OR app.can_review_person_binding_request(project_id, person_id)
  );
