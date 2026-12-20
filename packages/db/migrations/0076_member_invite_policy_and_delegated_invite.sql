-- ADR-0136: 成员邀请下放、推荐人背书与直系委托审批（Phase 1 底座）
-- 1. public.project 新增 member_invite_policy 枚举列（disabled / invite_only / delegated_approval，默认 invite_only）
-- 2. public.invite 新增普通已绑定成员 RLS 策略（仅允许插入受限 viewer + require_approval 链接邀请与查询本人发出的邀请）
-- 3. 升级 app.preview_invite / app.submit_invite_profile / app.match_invite_phone_candidate：
--    - 当 member_invite_policy = 'disabled' 时实时拦截非 owner 发出的链接
--    - preview_invite 新增返回 inviter_display_name（优先邀请人已绑定族人姓名，回退账号名）

ALTER TABLE public.project
  ADD COLUMN IF NOT EXISTS member_invite_policy text NOT NULL DEFAULT 'invite_only';

ALTER TABLE public.project
  DROP CONSTRAINT IF EXISTS ck_project_member_invite_policy;
ALTER TABLE public.project
  ADD CONSTRAINT ck_project_member_invite_policy
  CHECK (member_invite_policy IN ('disabled', 'invite_only', 'delegated_approval'));

DROP POLICY IF EXISTS member_invite_select ON public.invite;
CREATE POLICY member_invite_select ON public.invite
  FOR SELECT TO genealogy_app
  USING (
    invited_by = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS member_invite_insert ON public.invite;
CREATE POLICY member_invite_insert ON public.invite
  FOR INSERT TO genealogy_app
  WITH CHECK (
    invited_by = app.current_user_id()
    AND kind = 'link'
    AND role = 'viewer'
    AND require_approval = true
    AND email IS NULL
    AND phone IS NULL
    AND app.project_role(project_id) IN ('editor', 'viewer')
    AND EXISTS (
      SELECT 1
        FROM public.project p
       WHERE p.id = project_id
         AND p.deleted_at IS NULL
         AND p.member_invite_policy <> 'disabled'
    )
    AND EXISTS (
      SELECT 1
        FROM public.project_person_binding ppb
       WHERE ppb.project_id = invite.project_id
         AND ppb.user_id = app.current_user_id()
    )
  );

-- 1. 预览邀请链接（新增 inviter_display_name 与 disabled 策略实时拦截）
DROP FUNCTION IF EXISTS app.preview_invite(text);
CREATE OR REPLACE FUNCTION app.preview_invite(p_token text)
RETURNS TABLE (
  project_id uuid,
  project_name text,
  role text,
  kind text,
  require_approval boolean,
  status text,
  expires_at timestamptz,
  is_expired boolean,
  is_exhausted boolean,
  already_member boolean,
  join_request_id uuid,
  join_request_status text,
  applicant_profile jsonb,
  inviter_display_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_inv record;
  v_proj_name text;
  v_is_member boolean := false;
  v_req record;
  v_inviter_name text := NULL;
BEGIN
  SELECT i.*, p.name AS proj_name, p.member_invite_policy AS member_invite_policy
    INTO v_inv
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请链接无效或不存在' USING ERRCODE = 'GX005';
  END IF;

  IF v_inv.member_invite_policy = 'disabled'
     AND NOT EXISTS (
       SELECT 1
         FROM public.project_member pm
        WHERE pm.project_id = v_inv.project_id
          AND pm.user_id = v_inv.invited_by
          AND pm.role = 'owner'
     ) THEN
    RAISE EXCEPTION '家族已关闭普通成员邀请，请联系家族所有者' USING ERRCODE = 'GX003';
  END IF;

  v_proj_name := v_inv.proj_name;

  IF v_inv.invited_by IS NOT NULL THEN
    SELECT COALESCE(
      (
        SELECT bp.display_name
          FROM public.project_person_binding ppb
          JOIN public.person bp
            ON bp.id = ppb.person_id
           AND bp.project_id = ppb.project_id
           AND bp.merged_into_id IS NULL
         WHERE ppb.project_id = v_inv.project_id
           AND ppb.user_id = v_inv.invited_by
         LIMIT 1
      ),
      (
        SELECT u.name
          FROM auth.user u
         WHERE u.id = v_inv.invited_by
         LIMIT 1
      )
    ) INTO v_inviter_name;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.project_member pm
       WHERE pm.project_id = v_inv.project_id
         AND pm.user_id = v_uid
    ) INTO v_is_member;

    SELECT jr.id, jr.status, jr.applicant_profile
      INTO v_req
      FROM public.project_join_request jr
     WHERE jr.project_id = v_inv.project_id
       AND jr.user_id = v_uid
     ORDER BY jr.created_at DESC
     LIMIT 1;
  END IF;

  RETURN QUERY SELECT
    v_inv.project_id,
    v_proj_name,
    v_inv.role,
    v_inv.kind,
    v_inv.require_approval,
    v_inv.status,
    v_inv.expires_at,
    (v_inv.expires_at <= now()),
    (v_inv.max_uses IS NOT NULL AND v_inv.used_count >= v_inv.max_uses),
    v_is_member,
    v_req.id,
    v_req.status,
    v_req.applicant_profile,
    v_inviter_name;
END;
$$;
ALTER FUNCTION app.preview_invite(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.preview_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.preview_invite(text) TO genealogy_app;

-- 2. 受邀人提交个人资料（新增 disabled 策略实时拦截）
DROP FUNCTION IF EXISTS app.submit_invite_profile(text, jsonb, text);
CREATE OR REPLACE FUNCTION app.submit_invite_profile(
  p_token text,
  p_applicant_profile jsonb,
  p_note text DEFAULT NULL
)
RETURNS TABLE (
  outcome text,
  project_id uuid,
  project_name text,
  role text,
  join_request_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_user record;
  v_inv record;
  v_req_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;

  SELECT email, phone_number INTO v_user
    FROM auth.user
   WHERE id = v_uid;

  SELECT i.*, p.name AS proj_name, p.member_invite_policy AS member_invite_policy
    INTO v_inv
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   FOR UPDATE OF i;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请链接无效或不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_inv.member_invite_policy = 'disabled'
     AND NOT EXISTS (
       SELECT 1
         FROM public.project_member pm
        WHERE pm.project_id = v_inv.project_id
          AND pm.user_id = v_inv.invited_by
          AND pm.role = 'owner'
     ) THEN
    RAISE EXCEPTION '家族已关闭普通成员邀请，请联系家族所有者' USING ERRCODE = 'GX003';
  END IF;
  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION '该邀请已被使用或撤销' USING ERRCODE = 'GX003';
  END IF;
  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION '该邀请已过期' USING ERRCODE = 'GX003';
  END IF;
  IF v_inv.max_uses IS NOT NULL AND v_inv.used_count >= v_inv.max_uses THEN
    RAISE EXCEPTION '该邀请已达到使用次数上限' USING ERRCODE = 'GX003';
  END IF;

  IF v_inv.kind = 'targeted' THEN
    IF v_inv.email IS NOT NULL AND lower(COALESCE(v_user.email, '')) <> lower(v_inv.email) THEN
      RAISE EXCEPTION '该邀请仅限指定邮箱账号使用' USING ERRCODE = 'GX006';
    END IF;
    IF v_inv.phone IS NOT NULL AND COALESCE(v_user.phone_number, '') <> v_inv.phone THEN
      RAISE EXCEPTION '该邀请仅限指定手机号账号使用' USING ERRCODE = 'GX006';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.project_member pm
     WHERE pm.project_id = v_inv.project_id AND pm.user_id = v_uid
  ) THEN
    RETURN QUERY SELECT 'already_member'::text, v_inv.project_id, v_inv.proj_name, v_inv.role, NULL::uuid;
    RETURN;
  END IF;

  SELECT jr.id INTO v_req_id
    FROM public.project_join_request jr
   WHERE jr.project_id = v_inv.project_id
     AND jr.user_id = v_uid
     AND jr.status = 'pending'
   FOR UPDATE
   LIMIT 1;

  IF v_req_id IS NOT NULL THEN
    UPDATE public.project_join_request
       SET invite_id = v_inv.id,
           role = v_inv.role,
           applicant_profile = p_applicant_profile,
           note = COALESCE(p_note, note),
           updated_at = now()
     WHERE id = v_req_id;
  ELSE
    INSERT INTO public.project_join_request (
      project_id, invite_id, user_id, role, status, note, applicant_profile
    )
    VALUES (
      v_inv.project_id, v_inv.id, v_uid, v_inv.role, 'pending', p_note, p_applicant_profile
    )
    RETURNING id INTO v_req_id;
  END IF;

  RETURN QUERY SELECT 'pending_approval'::text, v_inv.project_id, v_inv.proj_name, v_inv.role, v_req_id;
END;
$$;
ALTER FUNCTION app.submit_invite_profile(text, jsonb, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.submit_invite_profile(text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.submit_invite_profile(text, jsonb, text) TO genealogy_app;

-- 3. 自助验证手机号匹配（新增 disabled 策略实时拦截）
DROP FUNCTION IF EXISTS app.match_invite_phone_candidate(text, text);
CREATE OR REPLACE FUNCTION app.match_invite_phone_candidate(
  p_token text,
  p_normalized_phone text
)
RETURNS TABLE (
  match_status text,
  project_id uuid,
  person_id uuid,
  lineage_id uuid,
  display_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_inv record;
  v_total_living int := 0;
  v_unbound_count int := 0;
  v_bound_count int := 0;
  v_match record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;

  SELECT i.*, p.member_invite_policy AS member_invite_policy
    INTO v_inv
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请链接无效或不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_inv.member_invite_policy = 'disabled'
     AND NOT EXISTS (
       SELECT 1
         FROM public.project_member pm
        WHERE pm.project_id = v_inv.project_id
          AND pm.user_id = v_inv.invited_by
          AND pm.role = 'owner'
     ) THEN
    RAISE EXCEPTION '家族已关闭普通成员邀请，请联系家族所有者' USING ERRCODE = 'GX003';
  END IF;
  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION '该邀请已被使用或撤销' USING ERRCODE = 'GX003';
  END IF;
  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION '该邀请已过期' USING ERRCODE = 'GX003';
  END IF;
  IF v_inv.max_uses IS NOT NULL AND v_inv.used_count >= v_inv.max_uses THEN
    RAISE EXCEPTION '该邀请已达到使用次数上限' USING ERRCODE = 'GX003';
  END IF;

  WITH matched_persons AS (
    SELECT DISTINCT p.id, p.lineage_id, p.display_name,
      EXISTS (
        SELECT 1
          FROM public.project_person_binding ppb
         WHERE ppb.project_id = p.project_id
           AND ppb.person_id = p.id
      ) AS is_bound
      FROM public.person p
      JOIN public.person_attribute pa
        ON pa.project_id = p.project_id
       AND pa.person_id = p.id
       AND pa.kind = 'phone'
     WHERE p.project_id = v_inv.project_id
       AND p.merged_into_id IS NULL
       AND p.is_living = true
       AND (
         regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g') = p_normalized_phone
         OR right(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g'), 11) = right(p_normalized_phone, 11)
       )
       AND length(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g')) >= 11
  )
  SELECT
    count(*)::int,
    count(*) FILTER (WHERE NOT is_bound)::int,
    count(*) FILTER (WHERE is_bound)::int
    INTO v_total_living, v_unbound_count, v_bound_count
    FROM matched_persons;

  IF v_total_living = 0 THEN
    RETURN QUERY SELECT 'not_found'::text, v_inv.project_id, NULL::uuid, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_unbound_count = 0 AND v_bound_count > 0 THEN
    RETURN QUERY SELECT 'already_bound'::text, v_inv.project_id, NULL::uuid, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_unbound_count > 1 THEN
    RETURN QUERY SELECT 'multiple'::text, v_inv.project_id, NULL::uuid, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT p.id, p.lineage_id, p.display_name
    INTO v_match
    FROM public.person p
    JOIN public.person_attribute pa
      ON pa.project_id = p.project_id
     AND pa.person_id = p.id
     AND pa.kind = 'phone'
   WHERE p.project_id = v_inv.project_id
     AND p.merged_into_id IS NULL
     AND p.is_living = true
     AND NOT EXISTS (
       SELECT 1
         FROM public.project_person_binding ppb
        WHERE ppb.project_id = p.project_id
          AND ppb.person_id = p.id
     )
     AND (
       regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g') = p_normalized_phone
       OR right(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g'), 11) = right(p_normalized_phone, 11)
     )
     AND length(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g')) >= 11
   LIMIT 1;

  RETURN QUERY SELECT 'matched'::text, v_inv.project_id, v_match.id, v_match.lineage_id, v_match.display_name;
END;
$$;
ALTER FUNCTION app.match_invite_phone_candidate(text, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.match_invite_phone_candidate(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.match_invite_phone_candidate(text, text) TO genealogy_app;
